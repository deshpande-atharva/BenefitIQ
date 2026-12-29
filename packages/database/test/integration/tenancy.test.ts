import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createKysely,
  createOwnerPool,
  createPool,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
  type Database,
} from '../../src/index.ts';
import { openRuntimeDatabase, type Principal, type TenantPrincipal } from '../../src/runtime.ts';
import { seed, seedTenants, unassignedUser, type SeedUser } from '../../src/seed.ts';
import { startDatabase } from '../../testing/container.ts';

const issuer = 'https://idp.example.test/realms/benefitiq';
const [prairie, harbor] = seedTenants;
const denied = { code: '42501' };
const deniedFor = (reason: string): object => ({
  ...denied,
  message: expect.stringContaining(reason) as string,
});

let owner: Kysely<Database>;
let ownerPool: Pool;
let superuser: Pool;
let runtime: Pool;
let runtimeDb: ReturnType<typeof openRuntimeDatabase>;
let webEnv: Awaited<ReturnType<typeof startDatabase>>['env'];
const cleanups: (() => Promise<unknown>)[] = [];

beforeAll(async () => {
  const database = await startDatabase();
  cleanups.push(database.stop);
  webEnv = database.env;
  ownerPool = createOwnerPool(loadMigrationConfig(database.env));
  owner = createKysely(ownerPool);
  await migrateToLatest(owner);
  await seed(owner, issuer);
  const config = loadRuntimeConfig(database.env);
  // One connection, so every test shares it and a leftover setting would show.
  runtime = createPool(config, {
    user: 'benefitiq_app',
    password: config.DB_APP_PASSWORD,
    max: 1,
  });
  superuser = createPool(config, { user: 'postgres', password: 'test-superuser', max: 1 });
  runtimeDb = openRuntimeDatabase(config, {
    onIdleError: () => undefined,
    maximumConnections: 1,
  });
  cleanups.push(
    () => owner.destroy(),
    () => runtime.end(),
    () => superuser.end(),
    () => runtimeDb.close(),
  );
});

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

interface Context {
  readonly user?: string | undefined;
  readonly tenant?: string | undefined;
}

/** Runs statements in one transaction with chosen settings, as an attacker with SQL would. */
async function inContext<T>(
  pool: Pool,
  { user = '', tenant = '' }: Context,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)`,
      [user, tenant],
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const count = async (client: PoolClient, table: string) => {
  const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM app.${table}`);
  return rows[0]?.n;
};

const userOf = (tenant: (typeof seedTenants)[number], place: number): SeedUser => {
  const user = tenant.users[place];
  if (!user) throw new Error('no such user');
  return user;
};
const employers = [0, 1, 2].map((place) => userOf(prairie, place));
const employee = userOf(prairie, 3);
const colleague = userOf(prairie, 4);
const outsider = userOf(harbor, 0);

const policyTables = [
  'worksite',
  'ichra_policy_version',
  'ichra_policy_class',
  'ichra_policy_allowance',
  'ichra_policy_individual_amount',
];
const tables = [
  'tenant',
  'app_user',
  'membership',
  'platform_role',
  'employee',
  'employee_private',
  'audit_event',
  ...policyTables,
];

const audit = `INSERT INTO app.audit_event
  (tenant_id, actor_user_id, action, entity_type, entity_id, request_id)
  VALUES ($1, $2, 'SIGN_IN', 'APP_USER', $2, $3)`;

describe('row security', () => {
  it('is enabled and forced on every table that holds people or tenants', async () => {
    const { rows } = await ownerPool.query(
      `SELECT c.relname::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'app' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity
        ORDER BY 1`,
    );
    expect(rows.map((row: { name: string }) => row.name)).toEqual([...tables].sort());
  });

  it('leaves no table with a tenant column out', async () => {
    const { rows } = await ownerPool.query(
      `SELECT DISTINCT c.relname::text AS name
         FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE a.attname = 'tenant_id' AND c.relkind = 'r' AND NOT a.attisdropped
          AND NOT (c.relrowsecurity AND c.relforcerowsecurity AND n.nspname = 'app')`,
    );
    expect(rows).toEqual([]);
  });

  it('grants exactly what the grant matrix says', async () => {
    const { rows } = await ownerPool.query(
      `SELECT grantee::text || ' ' || privilege_type || ' ' || table_schema || '.' || table_name AS grant
         FROM information_schema.role_table_grants
        WHERE table_schema IN ('app', 'auth') AND grantee <> 'benefitiq_owner' ORDER BY 1`,
    );
    expect(rows.map((row: { grant: string }) => row.grant)).toEqual(
      [
        ...[...tables, 'schema_info'].map((name) => `benefitiq_app SELECT app.${name}`),
        'benefitiq_web DELETE auth.session',
        'benefitiq_web INSERT auth.session',
        'benefitiq_web SELECT auth.session',
      ].sort(),
    );
    const columns = await ownerPool.query(
      `SELECT DISTINCT grantee::text || ' ' || privilege_type || ' ' || table_name || '.' || column_name AS grant
         FROM information_schema.column_privileges
        WHERE table_schema IN ('app', 'auth') AND grantee <> 'benefitiq_owner'
          AND privilege_type NOT IN ('SELECT') AND grantee || table_name <> 'benefitiq_websession'
        ORDER BY 1`,
    );
    expect(columns.rows.map((row: { grant: string }) => row.grant)).toEqual([
      ...['action', 'actor_user_id', 'entity_id', 'entity_type', 'request_id', 'tenant_id'].map(
        (column) => `benefitiq_app INSERT audit_event.${column}`,
      ),
      'benefitiq_app UPDATE employee_private.household_income',
      'benefitiq_app UPDATE employee_private.household_members',
    ]);
  });
});

describe('without tenant context', () => {
  it.each(tables)('app.%s shows no row', async (table) => {
    expect(await inContext(runtime, {}, (client) => count(client, table))).toBe(0);
    const { rows } = await runtime.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.${table}`,
    );
    expect(rows[0]?.n).toBe(0);
  });

  it('writes fail the row check', async () => {
    const actor = employers[0]?.id;
    await expect(
      inContext(runtime, { user: actor }, (client) =>
        client.query(audit, [prairie.id, actor, randomUUID()]),
      ),
    ).rejects.toMatchObject(deniedFor('row-level security'));
  });

  it('writes fail the row check for the owner too', async () => {
    await expect(
      inContext(ownerPool, {}, (client) =>
        client.query(`INSERT INTO app.tenant (name) VALUES ('Intruder (Synthetic)')`),
      ),
    ).rejects.toMatchObject(deniedFor('row-level security'));
    for (const table of tables)
      expect([table, await inContext(ownerPool, {}, (client) => count(client, table))]).toEqual([
        table,
        0,
      ]);
  });
});

describe('across tenants', () => {
  it('a context sees only its own tenant', async () => {
    const admin = employers[0]?.id;
    await inContext(runtime, { user: admin, tenant: prairie.id }, async (client) => {
      for (const table of ['tenant', 'membership', 'employee']) {
        const key = table === 'tenant' ? 'id' : 'tenant_id';
        const { rows } = await client.query<{ key: string }>(
          `SELECT DISTINCT ${key}::text AS key FROM app.${table}`,
        );
        expect([table, rows]).toEqual([table, [{ key: prairie.id }]]);
      }
      const { rows } = await client.query('SELECT 1 FROM app.employee WHERE tenant_id = $1', [
        harbor.id,
      ]);
      expect(rows).toEqual([]);
    });
  });

  it('a member of one tenant reads no employee under the context of another', async () => {
    const result = await inContext(
      runtime,
      { user: outsider.id, tenant: prairie.id },
      async (client) => [await count(client, 'employee'), await count(client, 'employee_private')],
    );
    expect(result).toEqual([0, 0]);
  });

  it('an audit event cannot name another tenant or another actor', async () => {
    const admin = employers[0]?.id;
    const context = { user: admin, tenant: prairie.id };
    for (const values of [
      [harbor.id, admin],
      [prairie.id, outsider.id],
      [prairie.id, colleague.id],
    ])
      await expect(
        inContext(runtime, context, (client) => client.query(audit, [...values, randomUUID()])),
      ).rejects.toMatchObject(denied);
  });

  it('the runtime role cannot write people, tenants or roles at all', async () => {
    const context = { user: employers[0]?.id, tenant: prairie.id };
    for (const statement of [
      `UPDATE app.employee SET name = 'x (Synthetic)'`,
      'DELETE FROM app.employee_private',
      `UPDATE app.membership SET role = 'EMPLOYER_ADMIN'`,
      `INSERT INTO app.platform_role VALUES ('${employee.id}', 'PLATFORM_ADMIN')`,
      `UPDATE app.app_user SET subject = 'x'`,
      `UPDATE app.tenant SET name = 'x (Synthetic)'`,
    ])
      await expect(
        inContext(runtime, context, (client) => client.query(statement)),
      ).rejects.toMatchObject(deniedFor('permission denied'));
  });

  it('a row cannot refer to a parent in another tenant', async () => {
    const foreign = harbor.employees[0]?.recordId;
    await expect(
      superuser.query(`INSERT INTO app.employee_private VALUES ($1, $2, '[]', '[]', '[]')`, [
        prairie.id,
        foreign,
      ]),
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      superuser.query(`UPDATE app.employee SET user_id = $1 WHERE id = $2`, [
        outsider.id,
        prairie.employees[0]?.recordId,
      ]),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('a user has at most one employer', async () => {
    await expect(
      superuser.query(`INSERT INTO app.membership VALUES ($1, $2, 'EMPLOYER_VIEWER')`, [
        harbor.id,
        employee.id,
      ]),
    ).rejects.toMatchObject({ code: '23505' });
  });
});

describe('employee privacy', () => {
  it.each(employers.map((user) => [user.role, user] as const))(
    '%s reads every employee of the tenant and no private row',
    async (_role, user) => {
      const seen = await inContext(
        runtime,
        { user: user.id, tenant: prairie.id },
        async (client) => [
          await count(client, 'employee'),
          await count(client, 'employee_private'),
          (
            await client.query('SELECT 1 FROM app.employee_private WHERE employee_id = $1', [
              employee.employeeId,
            ])
          ).rowCount,
        ],
      );
      expect(seen).toEqual([prairie.employees.length, 0, 0]);
    },
  );

  it('an employee reads only their own record and private row', async () => {
    const seen = await inContext(
      runtime,
      { user: employee.id, tenant: prairie.id },
      async (client) => ({
        records: (await client.query('SELECT id::text FROM app.employee')).rows,
        own: (await client.query('SELECT employee_id::text AS id FROM app.employee_private')).rows,
        colleague: (
          await client.query('SELECT 1 FROM app.employee_private WHERE employee_id = $1', [
            colleague.employeeId,
          ])
        ).rowCount,
      }),
    );
    const own = [{ id: employee.employeeId }];
    expect(seen).toEqual({ records: own, own, colleague: 0 });
  });

  it('the owner cannot write a private row outside the employee context', async () => {
    const unlinked = prairie.employees.find(
      ({ recordId }) => !prairie.users.some(({ employeeId }) => employeeId === recordId),
    );
    await expect(
      inContext(ownerPool, { user: employers[0]?.id, tenant: prairie.id }, (client) =>
        client.query(`INSERT INTO app.employee_private VALUES ($1, $2, '[]', '[]', '[]')`, [
          prairie.id,
          unlinked?.recordId,
        ]),
      ),
    ).rejects.toMatchObject(deniedFor('row-level security'));
  });
});

describe('audit events', () => {
  it('are stamped by the database and never changed, by any role', async () => {
    const actor = employers[0]?.id ?? '';
    const context = { user: actor, tenant: prairie.id };
    await inContext(runtime, context, (client) =>
      client.query(audit, [prairie.id, actor, randomUUID()]),
    );
    expect(await inContext(runtime, context, (client) => count(client, 'audit_event'))).toBe(1);
    await expect(
      inContext(runtime, context, (client) =>
        client.query(
          `INSERT INTO app.audit_event
             (tenant_id, actor_user_id, action, entity_type, entity_id, request_id, occurred_at)
           VALUES ($1, $2, 'SIGN_IN', 'APP_USER', $2, $3, '2020-01-01')`,
          [prairie.id, actor, randomUUID()],
        ),
      ),
    ).rejects.toMatchObject(denied);

    const changes = [
      `UPDATE app.audit_event SET action = 'X'`,
      'DELETE FROM app.audit_event',
      'TRUNCATE app.audit_event',
    ];
    for (const statement of changes) {
      await expect(
        inContext(runtime, context, (client) => client.query(statement)),
      ).rejects.toMatchObject(denied);
      for (const pool of [ownerPool, superuser])
        await expect(
          inContext(pool, context, (client) => client.query(statement)),
        ).rejects.toMatchObject({ code: '23001', message: 'app.audit_event is append-only' });
    }
    expect(await inContext(runtime, context, (client) => count(client, 'audit_event'))).toBe(1);
  });
});

describe('the context wrappers', () => {
  const resolve = async (user: SeedUser): Promise<Principal> => {
    const principal = await runtimeDb.resolvePrincipal({ issuer, subject: user.subject });
    if (!principal) throw new Error(`${user.username} was not found`);
    return principal;
  };
  const settings = () =>
    sql<{ user: string | null; tenant: string | null }>`
      SELECT nullif(current_setting('app.user_id', true), '') AS user,
             nullif(current_setting('app.tenant_id', true), '') AS tenant`;

  it('find the principal from the token identity alone', async () => {
    expect(await resolve(employee)).toEqual({
      userId: employee.id,
      membership: { tenantId: prairie.id, role: 'EMPLOYEE' },
      employeeId: employee.employeeId,
      platformRoles: [],
    });
    expect(await resolve(outsider)).toMatchObject({
      membership: { tenantId: harbor.id, role: 'EMPLOYER_ADMIN' },
      employeeId: null,
    });
    expect(await resolve(unassignedUser)).toEqual({
      userId: unassignedUser.id,
      membership: null,
      employeeId: null,
      platformRoles: [],
    });
    expect(await runtimeDb.resolvePrincipal({ issuer, subject: 'nobody' })).toBeNull();
    expect(
      await runtimeDb.resolvePrincipal({ issuer: 'https://other', subject: employee.subject }),
    ).toBeNull();
  });

  it('leave nothing on a shared connection, after commit or rollback', async () => {
    const first = (await resolve(employee)) as TenantPrincipal;
    const second = (await resolve(outsider)) as TenantPrincipal;
    const nobody = await resolve(unassignedUser);
    const tenantsSeen = (principal: TenantPrincipal) =>
      runtimeDb.withTenant(principal, (trx) => trx.selectFrom('app.tenant').select('id').execute());
    const after = async () => {
      // No tenant, and no user beyond the one this wrapper sets.
      const { rows } = await runtimeDb.withPrincipal(nobody, (trx) => settings().execute(trx));
      return rows;
    };
    const clean = [{ user: unassignedUser.id, tenant: null }];

    expect(await tenantsSeen(first)).toEqual([{ id: prairie.id }]);
    expect(await tenantsSeen(second)).toEqual([{ id: harbor.id }]);
    expect(await after()).toEqual(clean);
    await expect(
      runtimeDb.withTenant(first, () => Promise.reject(new Error('stop'))),
    ).rejects.toThrow('stop');
    expect(await after()).toEqual(clean);
    expect(await tenantsSeen(second)).toEqual([{ id: harbor.id }]);
  });

  it('leave both settings empty on the same connection outside a transaction', async () => {
    const client = await runtime.connect();
    try {
      const read = async () =>
        (
          await client.query(
            `SELECT pg_backend_pid() AS pid, coalesce(current_setting('app.user_id', true), '') AS user,
                    coalesce(current_setting('app.tenant_id', true), '') AS tenant`,
          )
        ).rows[0] as { pid: number; user: string; tenant: string };
      const { pid } = await read();
      for (const end of ['COMMIT', 'ROLLBACK']) {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)`,
          [employee.id, prairie.id],
        );
        expect(await read()).toEqual({ pid, user: employee.id, tenant: prairie.id });
        await client.query(end);
        expect(await read()).toEqual({ pid, user: '', tenant: '' });
      }
    } finally {
      client.release();
    }
  });

  it('refuse a principal that was not resolved from the database', async () => {
    const real = (await resolve(employee)) as TenantPrincipal;
    const forged = {
      ...real,
      membership: { tenantId: harbor.id, role: 'EMPLOYER_ADMIN' },
    } as const;
    await expect(runtimeDb.withTenant(forged, () => Promise.resolve())).rejects.toThrow(
      'was not resolved',
    );
    await expect(runtimeDb.withPrincipal({ ...real }, () => Promise.resolve())).rejects.toThrow(
      'was not resolved',
    );
  });
});

describe('employer records', () => {
  it.each(employers.map((user) => [user.role, user] as const))(
    '%s sees birth dates, dependent counts and homes of record, and no household data',
    async (_role, user) => {
      const context = { user: user.id, tenant: prairie.id };
      const { rows } = await inContext(runtime, context, (client) =>
        client.query(
          `SELECT id::text, date_of_birth AS born, dependent_count AS dependents, home_of_record AS home
             FROM app.employee ORDER BY id`,
        ),
      );
      expect(rows).toEqual(
        prairie.employees
          .toSorted((a, b) => (a.recordId < b.recordId ? -1 : 1))
          .map(({ recordId, dateOfBirth, dependents, residence }) => ({
            id: recordId,
            born: dateOfBirth,
            dependents: dependents.map(({ from, value }) => ({ from, value: value.length })),
            home: residence,
          })),
      );
      const hidden = await inContext(runtime, context, (client) =>
        client.query(
          'SELECT household_income, household_members, residence FROM app.employee_private',
        ),
      );
      expect(hidden.rows).toEqual([]);
    },
  );

  it('keep the own date of birth out of the private record', async () => {
    const context = { user: employee.id, tenant: prairie.id };
    const { rows } = await inContext(runtime, context, (client) =>
      client.query<{ own: unknown }>(
        `SELECT jsonb_path_query(household_members, '$[0].value[*] ? (@.relationship == "SELF")') AS own
           FROM app.employee_private`,
      ),
    );
    expect(rows).toEqual([
      { own: { relationship: 'SELF', usesTobacco: expect.any(Boolean) as boolean } },
    ]);
    await expect(
      inContext(ownerPool, context, (client) =>
        client.query(`UPDATE app.employee_private SET household_members =
          '[{"from": "2027-01-01", "value": [{"relationship": "SELF", "dateOfBirth": "1980-01-01"}]}]'`),
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'own_birth_date_not_private' });
  });
});

it('seeds each tenant once', async () => {
  expect(await seed(owner, issuer)).toEqual([]);
});

it('moves birth dates out of older private records and completes them from the seed', async () => {
  const admin = createPool(loadRuntimeConfig(webEnv), {
    user: 'postgres',
    password: 'test-superuser',
    max: 1,
  });
  await admin.query('CREATE DATABASE older TEMPLATE template0 OWNER benefitiq_owner');
  await admin.end();
  const older = createKysely(createOwnerPool(loadMigrationConfig({ ...webEnv, DB_NAME: 'older' })));
  const setContext = (user: string) =>
    sql`SELECT set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${prairie.id}, true)`;
  try {
    await sql`CREATE SCHEMA app`.execute(older);
    await sql`CREATE SCHEMA plan`.execute(older);
    await sql`CREATE SCHEMA auth`.execute(older);
    await migrateToLatest(older, '0007_sessions');
    const own = prairie.employees.find(({ recordId }) => recordId === employee.employeeId);
    const unlinked = prairie.employees[0];
    const sites = (record: typeof own) =>
      record?.worksite.map(({ from, value }) => {
        const site = prairie.worksites.find(({ id }) => id === value);
        return { from, value: site ? { name: site.name, countyFips: site.countyFips } : null };
      });
    await older.transaction().execute(async (trx) => {
      await setContext(employee.id).execute(trx);
      await sql`INSERT INTO app.tenant (id, name) VALUES (${prairie.id}, ${prairie.name})`.execute(
        trx,
      );
      for (const user of prairie.users) {
        await setContext(user.id).execute(trx);
        await sql`INSERT INTO app.app_user VALUES
          (${user.id}, ${issuer}, ${user.subject}, ${user.displayName}, ${user.username})`.execute(
          trx,
        );
        await sql`INSERT INTO app.membership VALUES (${prairie.id}, ${user.id}, ${user.role})`.execute(
          trx,
        );
      }
      await setContext(employee.id).execute(trx);
      for (const [record, user] of [
        [own, employee.id],
        [unlinked, null],
      ] as const)
        await sql`INSERT INTO app.employee VALUES (${prairie.id}, ${record?.recordId}, ${user},
          'Old (Synthetic)', '{part-time}', ${JSON.stringify(record?.employment)}, ${JSON.stringify(sites(record))}, 'HOURLY',
          '[]', '{"cents": "100", "monthsEmployed": 12, "status": "PROJECTED"}')`.execute(trx);
      const member = { relationship: 'SELF', dateOfBirth: own?.dateOfBirth, usesTobacco: true };
      const child = { relationship: 'CHILD', dateOfBirth: '2015-01-01', usesTobacco: false };
      await sql`INSERT INTO app.employee_private VALUES (${prairie.id}, ${own?.recordId}, '[]',
        ${JSON.stringify([{ from: '2027-01-01', value: [member, child] }])}, '[]')`.execute(trx);
    });

    expect((await migrateToLatest(older))[0]).toBe('0008_employer_records');
    const read = () =>
      older.transaction().execute(async (trx) => {
        await setContext(employee.id).execute(trx);
        const { rows } = await sql<{ born: string; name: string; members: unknown }>`
          SELECT e.date_of_birth AS born, e.name, p.household_members AS members
            FROM app.employee e JOIN app.employee_private p ON p.employee_id = e.id`.execute(trx);
        return rows;
      });
    const moved = {
      born: own?.dateOfBirth,
      name: 'Old (Synthetic)',
      members: [
        {
          from: '2027-01-01',
          value: [
            { relationship: 'SELF', usesTobacco: true },
            { relationship: 'CHILD', dateOfBirth: '2015-01-01', usesTobacco: false },
          ],
        },
      ],
    };
    expect(await read()).toEqual([moved]);

    expect(await seed(older, issuer)).toEqual([prairie.name, harbor.name]);
    expect(await seed(older, issuer)).toEqual([]);
    expect(await read()).toEqual([moved]);
    const records = await older.transaction().execute(async (trx) => {
      await setContext(prairie.users[0]?.id ?? '').execute(trx);
      return trx.selectFrom('app.employee').select(['id', 'date_of_birth', 'hired_on']).execute();
    });
    expect(records).toHaveLength(prairie.employees.length);
    expect(records.find(({ id }) => id === unlinked?.recordId)).toMatchObject({
      date_of_birth: unlinked?.dateOfBirth,
      hired_on: unlinked?.hiredOn,
    });
  } finally {
    await older.destroy();
  }
});

it('keeps the web role out of every other schema', async () => {
  const web = createPool(loadRuntimeConfig(webEnv), {
    user: 'benefitiq_web',
    password: webEnv.DB_WEB_PASSWORD,
    max: 1,
  });
  try {
    expect((await web.query('SELECT 1 FROM auth.session')).rows).toEqual([]);
    for (const statement of [
      'SELECT 1 FROM app.app_user',
      'SELECT 1 FROM app.employee_private',
      'SELECT 1 FROM plan.dataset_version',
      'CREATE TABLE auth.forbidden (id int)',
      `UPDATE auth.session SET expires_at = now()`,
    ])
      await expect(web.query(statement)).rejects.toMatchObject(denied);
    const { rows } = await web.query(
      'SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user',
    );
    expect(rows).toEqual([
      { rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false },
    ]);
    await expect(runtime.query('SELECT 1 FROM auth.session')).rejects.toMatchObject(denied);
  } finally {
    await web.end();
  }
});
