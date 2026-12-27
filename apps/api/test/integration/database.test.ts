import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { Kysely } from 'kysely';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { loadMigrationConfig, loadRuntimeConfig } from '../../src/config.ts';
import {
  createKysely,
  createOwnerPool,
  createRuntimePool,
  type Database,
} from '../../src/database.ts';
import { createLogger } from '../../src/logger.ts';
import { migrateToLatest } from '../../src/migrator.ts';

const dockerDir = new URL('../../../../docker/', import.meta.url);
const insufficientPrivilege = { code: '42501' };

let ownerPool: Pool;
let ownerDb: Kysely<Database>;
let runtimePool: Pool;
const cleanups: (() => Promise<unknown>)[] = [];
let firstRun: string[];

beforeAll(async () => {
  const compose = await readFile(new URL('compose.yaml', dockerDir), 'utf8');
  const image = /^\s*image: (postgres:\S+)$/m.exec(compose)?.[1];
  if (!image) throw new Error('No postgres image found in docker/compose.yaml');

  const started = await new PostgreSqlContainer(image)
    .withDatabase('benefitiq')
    .withUsername('postgres')
    .withPassword('test-superuser')
    .withEnvironment({ DB_OWNER_PASSWORD: 'test-owner', DB_APP_PASSWORD: 'test-app' })
    .withCopyFilesToContainer([
      {
        source: fileURLToPath(new URL('postgres/init/01-roles.sh', dockerDir)),
        target: '/docker-entrypoint-initdb.d/01-roles.sh',
        mode: 0o755,
      },
    ])
    .start();

  cleanups.push(() => started.stop());

  const env = {
    NODE_ENV: 'test',
    API_PORT: '4000',
    DB_HOST: started.getHost(),
    DB_PORT: String(started.getPort()),
    DB_NAME: started.getDatabase(),
    DB_OWNER_PASSWORD: 'test-owner',
    DB_APP_PASSWORD: 'test-app',
  };
  ownerPool = createOwnerPool(loadMigrationConfig(env));
  ownerDb = createKysely(ownerPool);
  runtimePool = createRuntimePool(loadRuntimeConfig(env), createLogger('fatal'));
  cleanups.push(
    () => ownerDb.destroy(),
    () => runtimePool.end(),
  );
  firstRun = await migrateToLatest(ownerDb);
});

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

describe('PostgreSQL environment', () => {
  it('runs PostgreSQL 18.7', async () => {
    const { rows } = await runtimePool.query<{ server_version: string }>('SHOW server_version');
    expect(rows[0]?.server_version).toMatch(/^18\.7(\s|$)/);
  });

  it('records the baseline migration and is idempotent', async () => {
    expect(firstRun).toEqual(['0001_baseline']);
    const { rows } = await ownerPool.query('SELECT name FROM app.kysely_migration ORDER BY name');
    expect(rows).toEqual([{ name: '0001_baseline' }]);
    expect(await migrateToLatest(ownerDb)).toEqual([]);
  });
});

describe('runtime role', () => {
  it('connects as benefitiq_app', async () => {
    const { rows } = await runtimePool.query('SELECT current_user::text, session_user::text');
    expect(rows).toEqual([{ current_user: 'benefitiq_app', session_user: 'benefitiq_app' }]);
  });

  it('has no elevated attributes or role memberships', async () => {
    const { rows } = await runtimePool.query(
      `SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication,
              (SELECT count(*)::int FROM pg_auth_members m WHERE m.member = r.oid) AS memberships
         FROM pg_roles r WHERE rolname = current_user`,
    );
    expect(rows).toEqual([
      {
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
        memberships: 0,
      },
    ]);
  });

  it('owns neither schema app nor app.schema_info', async () => {
    const { rows } = await runtimePool.query(
      `SELECT pg_get_userbyid(n.nspowner)::text AS schema_owner,
              pg_get_userbyid(c.relowner)::text AS table_owner
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'app' AND c.relname = 'schema_info'`,
    );
    expect(rows).toEqual([{ schema_owner: 'benefitiq_owner', table_owner: 'benefitiq_owner' }]);
  });

  it('can read app.schema_info', async () => {
    const { rows } = await runtimePool.query('SELECT key, value FROM app.schema_info');
    expect(rows).toEqual([{ key: 'schema_family', value: 'benefitiq' }]);
  });

  it.each(['app', 'public'])('cannot create a table in schema %s', async (schema) => {
    await expect(
      runtimePool.query(`CREATE TABLE ${schema}.forbidden (id int)`),
    ).rejects.toMatchObject(insufficientPrivilege);
  });

  it('cannot create temporary tables', async () => {
    await expect(runtimePool.query('CREATE TEMP TABLE forbidden (id int)')).rejects.toMatchObject(
      insufficientPrivilege,
    );
  });

  it.each([
    ['INSERT', `INSERT INTO app.schema_info (key, value) VALUES ('x', 'y')`],
    ['UPDATE', `UPDATE app.schema_info SET value = 'y'`],
    ['DELETE', 'DELETE FROM app.schema_info'],
    ['TRUNCATE', 'TRUNCATE app.schema_info'],
  ])('cannot %s on app.schema_info', async (_operation, statement) => {
    await expect(runtimePool.query(statement)).rejects.toMatchObject(insufficientPrivilege);
  });

  it('cannot read migration bookkeeping', async () => {
    await expect(runtimePool.query('SELECT * FROM app.kysely_migration')).rejects.toMatchObject(
      insufficientPrivilege,
    );
  });

  it('gets no access to new owner tables without an explicit grant', async () => {
    await ownerPool.query('CREATE TABLE app.ungranted (id int)');
    try {
      await expect(runtimePool.query('SELECT * FROM app.ungranted')).rejects.toMatchObject(
        insufficientPrivilege,
      );
      await ownerPool.query('GRANT SELECT ON app.ungranted TO benefitiq_app');
      await expect(runtimePool.query('SELECT * FROM app.ungranted')).resolves.toMatchObject({
        rows: [],
      });
    } finally {
      await ownerPool.query('DROP TABLE app.ungranted');
    }
    const { rows } = await ownerPool.query('SELECT * FROM pg_default_acl');
    expect(rows).toEqual([]);
  });
});

describe('readiness', () => {
  it('reports ready against the running database', async () => {
    const server = createApp({
      config: { NODE_ENV: 'test' },
      logger: createLogger('fatal'),
      pool: runtimePool,
      service: { name: 'benefitiq-api', version: '0.0.0' },
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const { port } = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${String(port)}/readyz`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'ready' });
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
