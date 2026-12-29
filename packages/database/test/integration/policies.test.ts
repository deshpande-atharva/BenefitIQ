import { examplePolicies } from '@benefitiq/rules/fixtures';
import { sql, type Kysely, type Transaction } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  insertPolicyDraft,
  PolicyNotPublishableError,
  publishPolicy,
  readPublishedPolicy,
} from '../../src/ichra-policies.ts';
import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
  type Database,
} from '../../src/index.ts';
import { hasTenant, openRuntimeDatabase, type RuntimeDatabase } from '../../src/runtime.ts';
import { seed, seedTenants } from '../../src/seed.ts';
import { loadInventedPlans, startDatabase } from '../../testing/container.ts';

const issuer = 'https://idp.example.test/realms/benefitiq';
const [prairie, harbor] = seedTenants;
const admin = prairie.users[0]?.id ?? '';
const approver = prairie.users[1]?.id ?? '';
const employee = prairie.users[3];
const immutable = { code: 'BQ001' };
const draftId = 'aaaaaaaa-0000-8000-9000-000000000001';

let owner: Kysely<Database>;
let runtime: RuntimeDatabase;
let datasetVersion: string;
const cleanups: (() => Promise<unknown>)[] = [];

beforeAll(async () => {
  const database = await startDatabase();
  cleanups.push(database.stop);
  owner = createKysely(createOwnerPool(loadMigrationConfig(database.env)));
  cleanups.push(() => owner.destroy());
  await migrateToLatest(owner);
  await seed(owner, issuer);
  datasetVersion = await loadInventedPlans(database.env);
  runtime = openRuntimeDatabase(loadRuntimeConfig(database.env), { onIdleError: () => undefined });
  cleanups.push(() => runtime.close());
});

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

class Undo extends Error {}

/** Runs as the owner in a tenant's context and rolls back, so tests do not affect each other. */
async function asOwner<T>(
  fn: (trx: Transaction<Database>) => Promise<T>,
  user = admin,
  tenant = prairie.id,
): Promise<T> {
  let result: { value: T } | undefined;
  await owner
    .transaction()
    .execute(async (trx) => {
      await sql`SELECT set_config('app.user_id', ${user}, true),
                       set_config('app.tenant_id', ${tenant}, true)`.execute(trx);
      result = { value: await fn(trx) };
      throw new Undo();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error;
    });
  if (!result) throw new Error('No result');
  return result.value;
}

const recordOf = (id: string) =>
  prairie.employees.find((item) => item.id === id)?.recordId ?? 'missing';

/** An example policy for the plan year after the seeded one, so both can exist. */
const draftOf = (id: string) => {
  const policy = examplePolicies.find((item) => item.id === id);
  if (!policy) throw new Error(`no policy ${id}`);
  const { terms, lookBack } = prairie.policy;
  return {
    policy: {
      ...policy,
      classes: policy.classes.map((item) => ({
        ...item,
        individualAmounts: item.individualAmounts.map((entry) => ({
          ...entry,
          employeeId: recordOf(entry.employeeId),
        })),
      })),
    },
    terms: { ...terms, planYearStartsOn: '2027-07-01' },
    lookBack,
  };
};

const signIn = async (user: { readonly subject: string } | undefined) => {
  const principal = await runtime.resolvePrincipal({ issuer, subject: user?.subject ?? '' });
  if (!principal || !hasTenant(principal)) throw new Error('no member');
  return principal;
};

describe('policy versions', () => {
  it('read back as the engine type, exactly as they were written', async () => {
    const { id, ...written } = prairie.policy;
    const read = await asOwner((trx) => readPublishedPolicy(trx, 2027));
    expect(read).toMatchObject({
      id,
      version: 1,
      planYearType: 'CALENDAR',
      status: 'PUBLISHED',
      terms: written.terms,
      lookBack: written.lookBack,
      policy: { ...written.policy, id },
    });
    expect(await asOwner((trx) => readPublishedPolicy(trx, 2026))).toBeNull();
  });

  it.each(examplePolicies.slice(1).map(({ id }) => id))(
    'cannot be published when it breaks a rule: %s',
    async (id) => {
      await asOwner(async (trx) => {
        await insertPolicyDraft(trx, prairie.id, draftId, draftOf(id));
        const failure: unknown = await publishPolicy(trx, draftId, approver).catch(
          (error: unknown) => error,
        );
        expect(failure).toBeInstanceOf(PolicyNotPublishableError);
        const { violations } = failure as PolicyNotPublishableError;
        expect(violations.some(({ severity }) => severity === 'BLOCKING')).toBe(true);
        const stored = await trx
          .selectFrom('app.ichra_policy_version')
          .select('status')
          .where('id', '=', draftId)
          .executeTakeFirst();
        expect(stored?.status).toBe('DRAFT');
      });
    },
  );

  it('can be published when it follows every rule', async () => {
    const read = await asOwner(async (trx) => {
      await insertPolicyDraft(trx, prairie.id, draftId, draftOf('valid'));
      await publishPolicy(trx, draftId, approver);
      return trx
        .selectFrom('app.ichra_policy_version')
        .select(['status', 'published_by', 'plan_year_type'])
        .where('id', '=', draftId)
        .executeTakeFirst();
    });
    expect(read).toEqual({
      status: 'PUBLISHED',
      published_by: approver,
      plan_year_type: 'NON_CALENDAR',
    });
  });

  it('allow one published version for a plan year', async () => {
    await expect(
      asOwner(async (trx) => {
        await insertPolicyDraft(trx, prairie.id, draftId, prairie.policy, 2);
        await publishPolicy(trx, draftId, approver);
      }),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it.each([
    `UPDATE app.ichra_policy_version SET employees_expected = 1`,
    `UPDATE app.ichra_policy_version SET status = 'DRAFT', published_at = NULL, published_by = NULL`,
    `DELETE FROM app.ichra_policy_version`,
    `UPDATE app.ichra_policy_class SET name = 'Other'`,
    `DELETE FROM app.ichra_policy_class`,
    `UPDATE app.ichra_policy_allowance SET monthly_cents = 1`,
    `DELETE FROM app.ichra_policy_allowance`,
    `INSERT INTO app.ichra_policy_allowance
       SELECT tenant_id, policy_id, class_key, 99, 0, 1 FROM app.ichra_policy_class LIMIT 1`,
    `INSERT INTO app.ichra_policy_individual_amount
       SELECT c.tenant_id, c.policy_id, c.class_key, e.id, 1
         FROM app.ichra_policy_class c, app.employee e LIMIT 1`,
    `TRUNCATE app.ichra_policy_version CASCADE`,
    `TRUNCATE app.ichra_policy_allowance`,
  ])('are immutable once published, for the owner too: %s', async (statement) => {
    await expect(asOwner((trx) => sql.raw(statement).execute(trx))).rejects.toMatchObject(
      immutable,
    );
  });

  it('start as drafts, and their parts cannot move into a published version', async () => {
    await expect(
      asOwner((trx) =>
        sql`INSERT INTO app.ichra_policy_version
              SELECT (jsonb_populate_record(v, jsonb_build_object('id', ${draftId}::text, 'version', 2))).*
                FROM app.ichra_policy_version v`.execute(trx),
      ),
    ).rejects.toMatchObject(immutable);
    await expect(
      asOwner(async (trx) => {
        await insertPolicyDraft(trx, prairie.id, draftId, draftOf('valid'));
        await sql`UPDATE app.ichra_policy_allowance SET policy_id = ${prairie.policy.id}
                   WHERE policy_id = ${draftId}`.execute(trx);
      }),
    ).rejects.toMatchObject(immutable);
  });

  it('cannot refer to another tenant', async () => {
    await expect(
      asOwner((trx) => publishAsForeigner(trx)),
      'a publisher from another tenant',
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      asOwner(async (trx) => {
        await insertPolicyDraft(trx, prairie.id, draftId, draftOf('valid'));
        await sql`INSERT INTO app.ichra_policy_individual_amount
          VALUES (${prairie.id}, ${draftId}, 'part-time', ${harbor.employees[0]?.recordId ?? ''}, 1)`.execute(
          trx,
        );
      }),
    ).rejects.toMatchObject({ code: '23503' });
  });

  async function publishAsForeigner(trx: Transaction<Database>) {
    await insertPolicyDraft(trx, prairie.id, draftId, draftOf('valid'));
    await publishPolicy(trx, draftId, harbor.users[1]?.id ?? '');
  }
});

describe('who sees a policy', () => {
  it('members see the published version of their own tenant only', async () => {
    for (const tenant of seedTenants)
      for (const user of [tenant.users[2], tenant.users[3]]) {
        const read = await runtime.withTenant(await signIn(user), (trx) =>
          trx.selectFrom('app.ichra_policy_version').select('id').execute(),
        );
        expect(read).toEqual([{ id: tenant.policy.id }]);
      }
  });

  it('employees see no draft and no amount promised to a colleague', async () => {
    const seen = await asOwner(async (trx) => {
      const draft = draftOf('individual-amount');
      await insertPolicyDraft(trx, prairie.id, draftId, draft);
      const visible = async (user: string) => {
        await sql`SELECT set_config('app.user_id', ${user}, true)`.execute(trx);
        const versions = await trx.selectFrom('app.ichra_policy_version').select('id').execute();
        const amounts = await trx
          .selectFrom('app.ichra_policy_individual_amount')
          .select('employee_id')
          .execute();
        return [versions.length, amounts.length];
      };
      return { admin: await visible(admin), employee: await visible(employee?.id ?? '') };
    });
    expect(seen).toEqual({ admin: [2, 1], employee: [1, 0] });
  });

  it('the runtime role cannot write one', async () => {
    const principal = await signIn(prairie.users[0]);
    for (const statement of [
      `UPDATE app.ichra_policy_version SET version = 9`,
      `DELETE FROM app.ichra_policy_allowance`,
      `INSERT INTO app.worksite VALUES ('${prairie.id}', 'x (Synthetic)', '55025', '53703', 'WI-2')`,
    ])
      await expect(
        runtime.withTenant(principal, (trx) => sql.raw(statement).execute(trx)),
      ).rejects.toMatchObject({ code: '42501' });
  });

  it('an employee changes only their own household, and an employer role changes none', async () => {
    const change = async (user: (typeof prairie.users)[number] | undefined) =>
      runtime.withTenant(await signIn(user), async (trx) => {
        const { rows } = await sql<{ employee_id: string }>`UPDATE app.employee_private
          SET household_income = household_income RETURNING employee_id`.execute(trx);
        return rows.map((row) => row.employee_id);
      });
    expect(await change(employee)).toEqual([employee?.employeeId]);
    for (const user of prairie.users.slice(0, 3)) expect(await change(user)).toEqual([]);
  });
});

describe('public plan data', () => {
  it('comes from the newest dataset for the year and is read once', async () => {
    const first = await runtime.counted(() => runtime.plans.snapshot(2027, '55025'));
    expect(first.result).toMatchObject({ datasetVersionId: datasetVersion, countyFips: '55025' });
    const again = await runtime.counted(() => runtime.plans.snapshot(2027, '55025'));
    expect(again.result).toBe(first.result);
    expect(first.queries).toBeGreaterThan(again.queries);
    expect(again.queries).toBe(1);
  });

  it('is absent for a year or county that no dataset covers', async () => {
    expect(await runtime.plans.snapshot(2026, '55025')).toBeNull();
    expect(await runtime.plans.snapshot(2027, '99999')).toBeNull();
  });

  it('counts queries for each caller apart', async () => {
    const counts = await Promise.all(
      [1, 2, 3].map((times) =>
        runtime.counted(async () => {
          for (let index = 0; index < times; index += 1) await runtime.ping();
        }),
      ),
    );
    expect(counts.map(({ queries }) => queries)).toEqual([1, 2, 3]);
  });
});
