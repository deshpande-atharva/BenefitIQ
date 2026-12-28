import {
  canonicalize,
  compare,
  evaluate,
  findScenario,
  scenarioLibrary,
  type Evaluation,
  type Household,
  type PlanSnapshot,
} from '@benefitiq/rules';
import type { Kysely } from 'kysely';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CountyNotInDatasetError,
  createImporterPool,
  createKysely,
  createOwnerPool,
  createRuntimePool,
  DatasetVersionNotPublishedError,
  loadImporterConfig,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
  readPlanSnapshot,
  type Database,
} from '../../src/index.ts';
import { startDatabase } from '../../testing/container.ts';

const county = '99001';
const steady = '90001ZZ0010001-01';
const changed = '90002ZZ0010001-01';
const elsewhere = '90003ZZ0010001-01';
const partial = '90004ZZ0010001-01';
const primaryCare = 'Primary Care Visit to Treat an Injury or Illness';

const household: Household = {
  members: [{ id: 'ana', relationship: 'SELF', dateOfBirth: '1986-06-15', usesTobacco: false }],
  coverageEffectiveOn: '2027-01-01',
};

let database: Awaited<ReturnType<typeof startDatabase>>;
let importer: Pool;
let db: Kysely<Database>;
let without: string;
let withModifiers: string;
let draft: string;

interface Contents {
  key: string;
  modifiers: boolean;
  /** The rate of the plan that differs between versions. */
  changedRate: string;
  publish: boolean;
}

/** Writes four invented plans as one dataset version, using the importer's own rights. */
async function insertVersion({ key, modifiers, changedRate, publish }: Contents): Promise<string> {
  const id = async (sql: string, values: unknown[]) => {
    const { rows } = await importer.query<{ id: string }>(sql, values);
    return rows[0]?.id ?? '';
  };
  const file = await id(
    `INSERT INTO plan.data_source_file (name, source_url, final_url, archive_sha256, archive_bytes,
       content_sha256, content_bytes, retrieved_at)
     VALUES ('test', 'https://example.com', 'https://example.com', $1, 1, $1, 1, now())
     RETURNING id`,
    [key.repeat(64)],
  );
  const run = await id('INSERT INTO plan.import_run DEFAULT VALUES RETURNING id', []);
  const version = await id(
    `INSERT INTO plan.dataset_version (import_run_id, plan_year, state_code, scope, content_key)
     VALUES ($1, 2027, 'ZZ', '{}', $2) RETURNING id`,
    [run, key.repeat(64)],
  );
  const insert = (sql: string, ...values: unknown[]) =>
    importer.query(sql, [version, file, ...values]);
  for (const [fips, area] of [
    [county, 1],
    ['99003', 2],
  ])
    await insert(
      `INSERT INTO plan.county_rating_area VALUES ($1, $3, 'Example', $4, $2, 1)`,
      fips,
      area,
    );
  for (const variant of [steady, changed, elsewhere, partial]) {
    const plan = variant.slice(0, 14);
    const issuer = variant.slice(0, 5);
    await insert(`INSERT INTO plan.issuer VALUES ($1, $3, 'Example Issuer', $2, 1)`, issuer);
    await insert(
      `INSERT INTO plan.plan VALUES ($1, $3, $4, 'Example', 'p', 'n', 's', 'f', 'HMO', 'Silver',
         'd', 'both', 'no', NULL, $2, 1)`,
      plan,
      issuer,
    );
    await insert(
      `INSERT INTO plan.plan_variant VALUES ($1, $3, $4, 'Example', 'Standard Silver On Exchange Plan', false, true, true,
         false, NULL, '{}', $2, 1)`,
      variant,
      plan,
    );
    const zip = variant === partial ? '99999' : null;
    await insert(
      `INSERT INTO plan.county_service_area VALUES ($1, $3, 's', $4, 'Area', false, $5, $6, $2, 1)`,
      issuer,
      variant === elsewhere ? '99003' : county,
      zip !== null,
      zip,
    );
    await importer.query(
      `INSERT INTO plan.plan_variant_limit
       SELECT $1, $2, t, 'COMBINED', n, c, 'text', CASE WHEN t = 'MOOP' THEN 500000 ELSE 100000 END
         FROM unnest(ARRAY['DEDUCTIBLE', 'MOOP']) t, unnest(ARRAY['IN_TIER_1', 'OUT_OF_NETWORK']) n,
              unnest(ARRAY['INDIVIDUAL', 'FAMILY_PER_PERSON', 'FAMILY_PER_GROUP']) c`,
      [version, variant],
    );
    for (const area of [1, 2])
      await insert(
        `INSERT INTO plan.plan_rate
         VALUES ($1, $3, $4, '40', false, '2027-01-01', '2027-12-31', $5, $2, 1)`,
        plan,
        area,
        area === 2 ? '99999' : variant === changed ? changedRate : '40000',
      );
    for (const [name, covered] of [
      [primaryCare, true],
      ['Specialist Visit', true],
      ['Acupuncture', false],
    ] as const) {
      await insert(
        `INSERT INTO plan.plan_benefit VALUES ($1, $3, $4, $5, true, NULL, $6, $7, $8, NULL, $9,
           false, NULL, $2, 1)`,
        variant,
        name,
        covered,
        name === 'Specialist Visit',
        name === 'Specialist Visit' ? '20.0' : null,
        name === 'Specialist Visit' ? 'Visit(s) per Year' : null,
        covered ? null : 'Some text',
      );
      if (!covered) continue;
      const parsed =
        name === primaryCare
          ? { kind: 'copay', cents: '3000', unit: 'service', deductible: 'exempt' }
          : null;
      for (const network of ['IN_TIER_1', 'OUT_OF_NETWORK'])
        await insert(
          `INSERT INTO plan.benefit_cost_sharing VALUES ($1, $3, $4, $5, 'a', 'b', $6, $7, $8, $2, 1)`,
          variant,
          name,
          network,
          parsed && network === 'IN_TIER_1' ? 'SUPPORTED' : 'UNSUPPORTED',
          network === 'IN_TIER_1' ? parsed : null,
          network === 'OUT_OF_NETWORK' ? 'MISSING_VALUE' : parsed ? null : 'COMBINATION_UNDEFINED',
        );
    }
    if (modifiers)
      await importer.query(
        'INSERT INTO plan.plan_variant_modifier VALUES ($1, $2, $3, 0, 0, 15000)',
        [version, variant, variant === changed ? 1 : 0],
      );
  }
  if (publish)
    await importer.query(`UPDATE plan.dataset_version SET status = 'PUBLISHED' WHERE id = $1`, [
      version,
    ]);
  return version;
}

beforeAll(async () => {
  database = await startDatabase();
  const owner = createKysely(createOwnerPool(loadMigrationConfig(database.env)));
  await migrateToLatest(owner);
  await owner.destroy();
  importer = createImporterPool(loadImporterConfig(database.env));
  db = createKysely(createRuntimePool(loadRuntimeConfig(database.env)));
  const base = { changedRate: '50000', publish: true };
  without = await insertVersion({ ...base, key: 'a', modifiers: false });
  withModifiers = await insertVersion({
    ...base,
    key: 'b',
    modifiers: true,
    changedRate: '51000',
  });
  draft = await insertVersion({ ...base, key: 'c', modifiers: true, publish: false });
});

afterAll(async () => {
  await Promise.all([db.destroy(), importer.end()]);
  await database.stop();
});

describe('a plan snapshot', () => {
  it('holds the plans offered in the county, with exact in-network values', async () => {
    const snapshot = await readPlanSnapshot(db, withModifiers, county);
    expect(snapshot).toMatchObject({
      datasetVersionId: withModifiers,
      planYear: 2027,
      stateCode: 'ZZ',
      countyFips: county,
      ratingArea: 1,
    });
    expect(snapshot.variants.map((item) => [item.variantId, item.partialCounty])).toEqual([
      [steady, false],
      [changed, false],
      [partial, true],
    ]);
    const variant = snapshot.variants[1];
    expect(variant?.rates).toEqual([
      {
        ageBand: '40',
        tobacco: false,
        effectiveOn: '2027-01-01',
        expiresOn: '2027-12-31',
        cents: 51_000n,
      },
    ]);
    expect(variant?.limits).toHaveLength(6);
    expect(variant?.modifiers).toEqual({
      freePrimaryCareVisits: 1,
      primaryCareCopayVisits: 0,
      inpatientCopayMaximumDays: 0,
      specialtyDrugMaximum: 15_000n,
    });
    expect(variant?.benefits).toEqual({
      Acupuncture: {
        name: 'Acupuncture',
        covered: false,
        excludedFromMoop: false,
        quantityLimit: null,
        hasExplanation: true,
        terms: null,
      },
      [primaryCare]: {
        name: primaryCare,
        covered: true,
        excludedFromMoop: false,
        quantityLimit: null,
        hasExplanation: false,
        terms: {
          status: 'supported',
          value: { kind: 'copay', cents: 3_000n, unit: 'service', deductible: 'exempt' },
        },
      },
      'Specialist Visit': {
        name: 'Specialist Visit',
        covered: true,
        excludedFromMoop: false,
        quantityLimit: { quantity: '20.0', unit: 'Visit(s) per Year' },
        hasExplanation: false,
        terms: { status: 'unsupported', reason: 'COMBINATION_UNDEFINED' },
      },
    });
  });

  it('is identical each time it is read', async () => {
    const [first, second] = await Promise.all([
      readPlanSnapshot(db, without, county),
      readPlanSnapshot(db, without, county),
    ]);
    expect(canonicalize(second)).toBe(canonicalize(first));
  });

  it('is refused for a draft, a missing version and a malformed id', async () => {
    for (const id of [draft, '999999', '1; DROP TABLE plan.plan', ''])
      await expect(readPlanSnapshot(db, id, county)).rejects.toThrow(
        DatasetVersionNotPublishedError,
      );
  });

  it('is refused for a county the version does not cover', async () => {
    await expect(readPlanSnapshot(db, without, '99005')).rejects.toThrow(CountyNotInDatasetError);
  });
});

describe('two published versions', () => {
  const run = (snapshot: PlanSnapshot, variantId: string, id: string): Evaluation => {
    const scenario = findScenario(id);
    if (!scenario) throw new Error(`No scenario ${id}`);
    const result = evaluate({ snapshot, countyFips: county, variantId, household, scenario });
    if (result.status !== 'EVALUATED') throw new Error('Expected an evaluation');
    return result;
  };
  const unstamped = ({ stamp, ...rest }: Evaluation) => {
    expect(stamp.datasetVersionId).not.toBe('');
    return canonicalize(rest);
  };

  it('give the same evaluation except where their data differs', async () => {
    const [before, after] = await Promise.all([
      readPlanSnapshot(db, without, county),
      readPlanSnapshot(db, withModifiers, county),
    ]);

    // Nothing this evaluation reads differs for the first plan.
    expect(unstamped(run(after, steady, 'no-use'))).toBe(unstamped(run(before, steady, 'no-use')));
    expect(run(after, steady, 'no-use').stamp).toEqual({
      ...run(before, steady, 'no-use').stamp,
      datasetVersionId: withModifiers,
    });

    // The second plan's rate rose by $10 a month, and nothing else in the evaluation moved.
    const [old, current] = [run(before, changed, 'no-use'), run(after, changed, 'no-use')];
    expect(current.care).toEqual(old.care);
    expect(old.totalHouseholdExpenditure).toEqual({ state: 'KNOWN', cents: 600_000n });
    expect(current.totalHouseholdExpenditure).toEqual({ state: 'KNOWN', cents: 612_000n });

    // The first version does not hold the number of free visits, so it cannot price primary care.
    const visits = (snapshot: PlanSnapshot, variantId: string) =>
      run(snapshot, variantId, 'low-use')
        .care?.lines.filter((line) => line.benefit === primaryCare)
        .map(({ result }) => (result.state === 'KNOWN' ? result.copay : result.reason));
    expect(new Set(visits(before, changed))).toEqual(new Set(['MODIFIERS_NOT_LOADED']));
    expect(visits(after, changed)?.[0]).toBe(0n);
    expect(visits(after, steady)?.[0]).toBe(3_000n);
  });

  it('cannot gain plan-level fields after publication', async () => {
    await expect(
      importer.query('INSERT INTO plan.plan_variant_modifier VALUES ($1, $2, 0, 0, 0, NULL)', [
        without,
        steady,
      ]),
    ).rejects.toMatchObject({ code: 'BQ001' });
  });

  it('can each be compared across every scenario', async () => {
    for (const version of [without, withModifiers]) {
      const result = compare({
        snapshot: await readPlanSnapshot(db, version, county),
        household,
        eligibility: { ichra: 'NOT_OFFERED', variation: null },
        scenarios: scenarioLibrary,
      });
      if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
      expect(result.scenarios).toHaveLength(scenarioLibrary.length);
      const idle = result.scenarios.find((item) => item.stamp.scenarioId === 'no-use');
      expect(idle?.ranked.map((plan) => plan.variantId)).toEqual([steady, changed]);
      expect(idle?.unranked).toMatchObject([
        { variantId: partial, gaps: [{ reason: 'PARTIAL_COUNTY' }] },
      ]);
    }
  });
});
