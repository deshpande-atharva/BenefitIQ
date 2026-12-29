import {
  createKysely,
  createOwnerPool,
  createRuntimePool,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { openRuntimeDatabase } from '@benefitiq/database/runtime';
import { startDatabase } from '@benefitiq/database/testing';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createApiSchema } from '../../src/graphql/handler.ts';
import { createLogger } from '../../src/logger.ts';
import { listen } from '../server.ts';

const insufficientPrivilege = { code: '42501' };

let ownerPool: Pool;
let ownerDb: ReturnType<typeof createKysely>;
let runtimePool: Pool;
let env: Awaited<ReturnType<typeof startDatabase>>['env'];
const cleanups: (() => Promise<unknown>)[] = [];
let firstRun: string[];

beforeAll(async () => {
  const database = await startDatabase();
  cleanups.push(database.stop);

  env = database.env;
  ownerPool = createOwnerPool(loadMigrationConfig(env));
  ownerDb = createKysely(ownerPool);
  runtimePool = createRuntimePool(loadRuntimeConfig(env));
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

  it('records every migration in order and is idempotent', async () => {
    const names = [
      '0001_baseline',
      '0002_plan_dataset',
      '0003_plan_modifiers',
      '0004_analyze_dataset',
      '0005_lcsp_tables',
      '0006_identity_and_tenancy',
      '0007_sessions',
      '0008_employer_records',
      '0009_ichra_policies',
    ];
    expect(firstRun).toEqual(names);
    const { rows } = await ownerPool.query('SELECT name FROM app.kysely_migration ORDER BY name');
    expect(rows).toEqual(names.map((name) => ({ name })));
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
    const database = openRuntimeDatabase(loadRuntimeConfig(env), { onIdleError: () => undefined });
    const { url, close } = await listen(
      createApp({
        config: { NODE_ENV: 'test' },
        logger: createLogger('fatal'),
        database,
        verifyToken: () => Promise.reject(new Error('not used')),
        api: createApiSchema({ name: 'benefitiq-api', version: '0.0.0' }),
        operations: { trusted: new Map(), allowOthers: true },
      }),
    );
    try {
      const response = await fetch(`${url}/readyz`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'ready' });
    } finally {
      await close();
      await database.close();
    }
  });
});
