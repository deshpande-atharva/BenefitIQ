import {
  createImporterPool,
  createKysely,
  createOwnerPool,
  createPool,
  loadImporterConfig,
  loadMigrationConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { startDatabase } from '@benefitiq/database/testing';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadSlice, type LoadOptions, type LoadResult } from '../../src/load-slice.ts';
import { prepareFixture, type Edits } from '../support/fixture.ts';

let database: Awaited<ReturnType<typeof startDatabase>>;
let owner: Pool;
let importer: Pool;
let app: Pool;
let published: LoadResult;

async function load(edits: Edits = {}, overrides: Partial<LoadOptions> = {}): Promise<LoadResult> {
  const { remove, ...fixture } = await prepareFixture(edits);
  try {
    return await loadSlice({ pool: importer, ...fixture, ...overrides });
  } finally {
    await remove();
  }
}

async function rows(pool: Pool, sql: string, values: unknown[] = []): Promise<unknown[]> {
  return (await pool.query<Record<string, unknown>>(sql, values)).rows;
}

const count = async (sql: string, values: unknown[] = []) =>
  (await owner.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${sql}`, values))
    .rows[0]?.count;

beforeAll(async () => {
  database = await startDatabase();
  const config = loadMigrationConfig(database.env);
  owner = createOwnerPool(config);
  importer = createImporterPool(loadImporterConfig(database.env));
  app = createPool(config, { user: 'benefitiq_app', password: database.env.DB_APP_PASSWORD });
  await migrateToLatest(createKysely(owner));
  published = await load();
});

afterAll(async () => {
  await Promise.all([owner.end(), importer.end(), app.end()]);
  await database.stop();
});

describe('a published load', () => {
  it('publishes and reconciles every source row in scope', () => {
    expect(published.status).toBe('PUBLISHED');
    expect(published.reconciliation).toEqual([
      {
        file: 'benefits',
        rows_read: 17,
        rows_in_scope: 16,
        loaded: 7,
        quarantined: 7,
        filtered: 2,
        difference: 0,
      },
      {
        file: 'planAttributes',
        rows_read: 9,
        rows_in_scope: 8,
        loaded: 3,
        quarantined: 2,
        filtered: 3,
        difference: 0,
      },
      {
        file: 'rates',
        rows_read: 209,
        rows_in_scope: 209,
        loaded: 204,
        quarantined: 3,
        filtered: 2,
        difference: 0,
      },
      {
        file: 'ratingAreas',
        rows_read: 3,
        rows_in_scope: 3,
        loaded: 2,
        quarantined: 0,
        filtered: 1,
        difference: 0,
      },
      {
        file: 'serviceAreas',
        rows_read: 7,
        rows_in_scope: 6,
        loaded: 3,
        quarantined: 1,
        filtered: 2,
        difference: 0,
      },
    ]);
  });

  it('refreshes planner statistics, which only the importer may ask for', async () => {
    const analyzed = await rows(
      owner,
      `SELECT relname FROM pg_stat_user_tables
        WHERE schemaname = 'plan' AND analyze_count > 0 ORDER BY relname`,
    );
    expect(analyzed).toEqual(
      [
        'benefit_cost_sharing',
        'county_rating_area',
        'county_service_area',
        'dataset_version',
        'issuer',
        'plan',
        'plan_benefit',
        'plan_rate',
        'plan_variant',
        'plan_variant_limit',
        'plan_variant_modifier',
      ].map((relname) => ({ relname })),
    );
    await expect(app.query('SELECT plan.analyze_dataset_tables()')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(importer.query('REINDEX TABLE plan.plan')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('quarantines rejected rows with their line number, reason and content', async () => {
    const quarantined = await rows(
      owner,
      `SELECT f.name AS file, q.source_row::int AS line, q.reason
         FROM plan.quarantine_row q JOIN plan.data_source_file f ON f.id = q.source_file_id
        WHERE q.dataset_version_id = $1 ORDER BY f.name, q.source_row`,
      [published.versionId],
    );
    // Lines are physical: the first benefit row spans lines 2 and 3. Benefit rows 3 and 10 share a
    // key and differ, so neither is loaded. The other duplicates repeat a row exactly.
    expect(quarantined).toEqual([
      { file: 'benefits', line: 3, reason: 'DUPLICATE_KEY' },
      { file: 'benefits', line: 8, reason: 'TOO_MANY_DECIMALS' },
      { file: 'benefits', line: 9, reason: 'MALFORMED_AMOUNT' },
      { file: 'benefits', line: 10, reason: 'DUPLICATE_KEY' },
      { file: 'benefits', line: 11, reason: 'MALFORMED_ROW' },
      { file: 'benefits', line: 15, reason: 'PLAN_QUARANTINED' },
      { file: 'benefits', line: 18, reason: 'UNKNOWN_PLAN' },
      { file: 'planAttributes', line: 4, reason: 'DUPLICATE_KEY' },
      { file: 'planAttributes', line: 6, reason: 'MALFORMED_AMOUNT' },
      { file: 'rates', line: 206, reason: 'DUPLICATE_KEY' },
      { file: 'rates', line: 208, reason: 'PLAN_QUARANTINED' },
      { file: 'rates', line: 210, reason: 'UNKNOWN_PLAN' },
      { file: 'serviceAreas', line: 5, reason: 'DUPLICATE_KEY' },
    ]);
    const [malformed] = (
      await owner.query<{ raw_row: Record<string, string> }>(
        `SELECT raw_row FROM plan.quarantine_row WHERE dataset_version_id = $1 AND reason = 'TOO_MANY_DECIMALS'`,
        [published.versionId],
      )
    ).rows;
    expect(malformed?.raw_row).toMatchObject({ StateCode: 'ZZ', CopayInnTier1: '$12.345' });
  });

  it('loads neither of two conflicting rows and one of two identical rows', async () => {
    expect(
      await rows(
        app,
        `SELECT variant_id, copay_text FROM plan.published_benefit_cost_sharing
          WHERE dataset_version_id = $1 AND network = 'IN_TIER_1'
            AND benefit_name = 'Primary Care Visit to Treat an Injury or Illness'
          ORDER BY variant_id`,
        [published.versionId],
      ),
    ).toEqual([
      { variant_id: '90001ZZ0010001-04', copay_text: '$0.00' },
      { variant_id: '90002ZZ0010001-01', copay_text: 'Not Applicable' },
    ]);
    expect(
      await count(
        `plan.plan_rate WHERE dataset_version_id = $1 AND plan_id = '90001ZZ0010001'
           AND rating_area = 1 AND age_band = '21' AND NOT tobacco`,
        [published.versionId],
      ),
    ).toBe(1);
  });

  it('marks unknown and undefined cost sharing as unsupported and keeps its text', async () => {
    expect(
      await rows(
        app,
        `SELECT benefit_name, network, copay_text, reason_code, parsed
           FROM plan.published_benefit_cost_sharing
          WHERE dataset_version_id = $1 AND parse_status = 'UNSUPPORTED'
          ORDER BY benefit_name, network`,
        [published.versionId],
      ),
    ).toEqual([
      {
        benefit_name: 'Emergency Room Services',
        network: 'IN_TIER_1',
        copay_text: '$250.00 Copay with deductible',
        reason_code: 'COMBINATION_UNDEFINED',
        parsed: null,
      },
      {
        benefit_name: 'Inpatient Hospital Services (e.g., Hospital Stay)',
        network: 'IN_TIER_1',
        copay_text: 'See plan documents',
        reason_code: 'UNRECOGNIZED_FORM',
        parsed: null,
      },
      {
        benefit_name: 'Specialist Visit',
        network: 'IN_TIER_2',
        copay_text: '',
        reason_code: 'MISSING_VALUE',
        parsed: null,
      },
    ]);
  });

  it('stores exact cents and separate tobacco rates', async () => {
    expect(
      await rows(
        app,
        `SELECT plan_id, tobacco, cents FROM plan.published_plan_rate
          WHERE dataset_version_id = $1 AND rating_area = 1 AND age_band = '15'
          ORDER BY plan_id, tobacco`,
        [published.versionId],
      ),
    ).toEqual([
      { plan_id: '90001ZZ0010001', tobacco: false, cents: '21011' },
      { plan_id: '90001ZZ0010001', tobacco: true, cents: '42022' },
      { plan_id: '90002ZZ0010001', tobacco: false, cents: '16011' },
    ]);
    expect(
      await rows(
        app,
        `SELECT parsed FROM plan.published_benefit_cost_sharing
          WHERE dataset_version_id = $1 AND copay_text = '$60.00 Copay after deductible'`,
        [published.versionId],
      ),
    ).toEqual([{ parsed: { kind: 'copay', cents: '6000', unit: 'service', deductible: 'after' } }]);
  });

  it('stores plan-level cost-sharing fields, with no specialty maximum when none is filed', async () => {
    expect(
      await rows(
        app,
        `SELECT variant_id, free_primary_care_visits AS free, primary_care_copay_visits AS copays,
                inpatient_copay_maximum_days AS days, specialty_drug_maximum_cents AS specialty
           FROM plan.published_plan_variant_modifier ORDER BY variant_id`,
      ),
    ).toEqual([
      { variant_id: '90001ZZ0010001-01', free: 3, copays: 0, days: 0, specialty: null },
      { variant_id: '90001ZZ0010001-04', free: 0, copays: 0, days: 0, specialty: null },
      { variant_id: '90002ZZ0010001-01', free: 0, copays: 0, days: 2, specialty: '15000' },
    ]);
  });

  it('expands statewide areas to the slice counties and keeps partial-county ZIP codes', async () => {
    expect(
      await rows(
        app,
        `SELECT issuer_id, county_fips, covers_entire_state, zip_codes
           FROM plan.published_county_service_area WHERE dataset_version_id = $1
          ORDER BY issuer_id, county_fips`,
        [published.versionId],
      ),
    ).toEqual([
      { issuer_id: '90001', county_fips: '99001', covers_entire_state: true, zip_codes: null },
      { issuer_id: '90001', county_fips: '99003', covers_entire_state: true, zip_codes: null },
      { issuer_id: '90002', county_fips: '99001', covers_entire_state: false, zip_codes: null },
      {
        issuer_id: '90002',
        county_fips: '99003',
        covers_entire_state: false,
        zip_codes: '00001, 00002',
      },
    ]);
  });

  it('flags a filed limit above the statutory limit without rejecting it', () => {
    expect(published.validations).toContainEqual({
      name: 'moop_within_statutory_limit',
      severity: 'warning',
      checked: 9,
      failures: 2,
    });
  });

  it('traces every loaded row to a source file and an import run', async () => {
    expect(
      await rows(
        owner,
        `SELECT DISTINCT f.name, v.import_run_id FROM plan.plan_rate r
           JOIN plan.data_source_file f ON f.id = r.source_file_id
           JOIN plan.dataset_version v ON v.id = r.dataset_version_id
          WHERE v.id = $1`,
        [published.versionId],
      ),
    ).toEqual([{ name: 'rates', import_run_id: published.runId }]);
  });

  it('reports the same files and scope as unchanged', async () => {
    const versions = await count('plan.dataset_version');
    const again = await load();
    expect(again).toMatchObject({ status: 'UNCHANGED', versionId: published.versionId });
    expect(await count('plan.dataset_version')).toBe(versions);
    expect(
      await rows(owner, 'SELECT status FROM plan.import_run WHERE id = $1', [again.runId]),
    ).toEqual([{ status: 'UNCHANGED' }]);
  });
});

describe('a load that must not publish', () => {
  const cases: [string, Edits, string][] = [
    [
      'a missing rate',
      {
        rates: (text) => text.replace(/^.*90002ZZ0010001,Rating Area 2,No Preference,40,.*\n/m, ''),
      },
      'rates_complete',
    ],
    [
      'a malformed rate',
      {
        rates: (text) =>
          text.replace(/(90002ZZ0010001,Rating Area 2,No Preference,40,)[\d.]+/, '$1185.4567'),
      },
      'rates_complete',
    ],
    [
      'two different rates for one age',
      {
        rates: (text) =>
          text.replace(
            /^(.*90002ZZ0010001,Rating Area 2,No Preference,40,)([\d.]+)(.*)\n/m,
            '$&$1999.99$3\n',
          ),
      },
      'rates_complete',
    ],
    [
      'a variant without benefits',
      { benefits: (text) => text.replace(/^.*90001ZZ0010001-04.*\n/m, '') },
      'variants_have_benefits',
    ],
    [
      'an individual limit above the family limit',
      { planAttributes: (text) => text.replaceAll('$5000 per group', '$2000 per group') },
      'individual_limit_within_family_limit',
    ],
  ];

  it.each(cases)(
    'keeps a draft that only the import roles can see: %s',
    async (_name, edits, check) => {
      const result = await load(edits);
      expect(result.status).toBe('VALIDATION_FAILED');
      expect(
        result.validations
          .filter((v) => v.severity === 'error' && v.failures > 0)
          .map((v) => v.name),
      ).toEqual([check]);
      expect(
        await rows(owner, 'SELECT status FROM plan.dataset_version WHERE id = $1', [
          result.versionId,
        ]),
      ).toEqual([{ status: 'DRAFT' }]);
      expect(await count('plan.plan WHERE dataset_version_id = $1', [result.versionId])).toBe(2);
      for (const view of [
        'dataset_version',
        'plan',
        'plan_rate',
        'benefit_cost_sharing',
        'plan_variant_modifier',
      ]) {
        expect(
          await rows(app, `SELECT 1 FROM plan.published_${view} WHERE dataset_version_id = $1`, [
            result.versionId,
          ]),
        ).toEqual([]);
      }
    },
  );

  it('quarantines a variant whose plan-level fields cannot be read', async () => {
    const result = await load({
      planAttributes: (text) => text.replace(',$150,2,0,0,', ',$150,,0,0,'),
    });
    expect(
      await rows(
        owner,
        `SELECT reason, detail FROM plan.quarantine_row
          WHERE dataset_version_id = $1 AND reason = 'INVALID_VALUE'`,
        [result.versionId],
      ),
    ).toEqual([{ reason: 'INVALID_VALUE', detail: 'InpatientCopaymentMaximumDays: ""' }]);
  });

  it('leaves nothing behind when the connection is lost, and recovers on the next run', async () => {
    const edits: Edits = { benefits: (text) => text.replace('$30.00', '$31.00') };
    const versions = await count('plan.dataset_version');
    const connect = importer.connect.bind(importer);
    const interrupted = {
      connect: async () => {
        const client: PoolClient = await connect();
        const query = client.query.bind(client) as (...args: unknown[]) => Promise<unknown>;
        client.query = (async (...args: unknown[]) => {
          if (String(args[0]).startsWith('INSERT INTO plan.plan_benefit')) {
            await importer.query(
              `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                WHERE usename = current_user AND pid <> pg_backend_pid()`,
            );
          }
          return query(...args);
        }) as typeof client.query;
        return client;
      },
    } as unknown as Pool;

    await expect(load(edits, { pool: interrupted })).rejects.toThrow();
    expect(await count('plan.dataset_version')).toBe(versions);
    expect(await count(`plan.import_run WHERE status = 'RUNNING'`)).toBe(1);

    const recovered = await load(edits);
    expect(recovered.status).toBe('PUBLISHED');
    expect(await count(`plan.import_run WHERE status = 'RUNNING'`)).toBe(0);
  });

  it('refuses a source file that differs from its manifest', async () => {
    const { remove, ...fixture } = await prepareFixture();
    const files = fixture.manifest.files.map((file) => ({
      ...file,
      contentSha256: '0'.repeat(64),
    }));
    await expect(
      loadSlice({ pool: importer, ...fixture, manifest: { ...fixture.manifest, files } }),
    ).rejects.toThrow('does not match its manifest checksum');
    await remove();
  });

  it('refuses to run beside another import', async () => {
    const other = await importer.connect();
    await other.query('SELECT pg_advisory_lock(7202701)');
    await expect(load()).rejects.toThrow('Another import is running');
    other.release(true);
  });
});

describe('immutability', () => {
  const changes = [
    `UPDATE plan.dataset_version SET status = 'DRAFT' WHERE id = $1`,
    `UPDATE plan.dataset_version SET plan_year = 2028 WHERE id = $1`,
    `DELETE FROM plan.dataset_version WHERE id = $1`,
    `UPDATE plan.plan SET name = 'changed' WHERE dataset_version_id = $1`,
    `UPDATE plan.plan_rate SET cents = cents + 1 WHERE dataset_version_id = $1`,
    `DELETE FROM plan.plan_rate WHERE dataset_version_id = $1`,
    `DELETE FROM plan.quarantine_row WHERE dataset_version_id = $1`,
    `UPDATE plan.plan_variant_modifier SET free_primary_care_visits = 9 WHERE dataset_version_id = $1`,
    `INSERT INTO plan.issuer SELECT dataset_version_id, '99999', name, source_file_id, source_row
       FROM plan.issuer WHERE dataset_version_id = $1 LIMIT 1`,
  ];

  it.each(changes)('rejects a change by the table owner: %s', async (sql) => {
    await expect(owner.query(sql, [published.versionId])).rejects.toMatchObject({ code: 'BQ001' });
  });

  it('rejects truncation, changes to source files and a version that starts as published', async () => {
    for (const sql of [
      'TRUNCATE plan.plan_rate',
      'DELETE FROM plan.data_source_file',
      `INSERT INTO plan.dataset_version (import_run_id, plan_year, state_code, scope, content_key, status, published_at)
       SELECT id, 2027, 'ZZ', '{}', repeat('a', 64), 'PUBLISHED', now() FROM plan.import_run LIMIT 1`,
    ]) {
      await expect(owner.query(sql)).rejects.toMatchObject({ code: 'BQ001' });
    }
  });
});

describe('role privileges', () => {
  const denied = { code: '42501' };

  it('gives the importer a login without elevated rights', async () => {
    expect(
      await rows(
        importer,
        `SELECT current_user::text AS name, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
           FROM pg_roles WHERE rolname = current_user`,
      ),
    ).toEqual([
      {
        name: 'benefitiq_importer',
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
      },
    ]);
  });

  it.each([
    'CREATE TABLE plan.extra (id int)',
    'CREATE TABLE public.extra (id int)',
    'ALTER TABLE plan.plan ADD COLUMN extra int',
    'DROP TABLE plan.plan',
    'TRUNCATE plan.plan',
    'ALTER TABLE plan.plan DISABLE TRIGGER ALL',
    'UPDATE plan.dataset_version SET plan_year = 2028',
    'UPDATE plan.dataset_version SET content_key = content_key',
    'UPDATE plan.dataset_version SET published_at = now()',
    'UPDATE plan.import_run SET started_at = now()',
    'UPDATE plan.plan SET name = name',
    'UPDATE plan.plan_rate SET cents = cents',
    'DELETE FROM plan.plan_rate',
    'DELETE FROM plan.quarantine_row',
    'SELECT * FROM app.schema_info',
  ])('denies the importer: %s', async (sql) => {
    await expect(importer.query(sql)).rejects.toMatchObject(denied);
  });

  it.each([
    'data_source_file',
    'import_run',
    'dataset_version',
    'source_reconciliation',
    'issuer',
    'plan',
    'plan_variant',
    'plan_variant_limit',
    'plan_variant_modifier',
    'plan_rate',
    'plan_benefit',
    'benefit_cost_sharing',
    'county_rating_area',
    'county_service_area',
    'quarantine_row',
  ])('denies the runtime role direct access to plan.%s', async (table) => {
    await expect(app.query(`SELECT * FROM plan.${table}`)).rejects.toMatchObject(denied);
  });

  it('gives the runtime role read-only views', async () => {
    expect(await rows(app, 'SELECT plan_id FROM plan.published_plan LIMIT 1')).toHaveLength(1);
    await expect(app.query('DELETE FROM plan.published_plan')).rejects.toMatchObject(denied);
    await expect(app.query(`UPDATE plan.published_plan SET name = 'x'`)).rejects.toMatchObject(
      denied,
    );
  });
});
