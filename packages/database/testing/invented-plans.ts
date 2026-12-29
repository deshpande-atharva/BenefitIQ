import { parseCostSharing, toJson } from '@benefitiq/domain';
import { ageBands, serviceMappings } from '@benefitiq/rules';
import type { Pool } from 'pg';
import { createImporterPool, loadImporterConfig, type Environment } from '../src/index.ts';

/** Counties in which the seeded employees live or work, with their real rating areas. */
export const inventedCounties = [
  { fips: '55025', name: 'Dane', area: 2 },
  { fips: '55027', name: 'Dodge', area: 11 },
  { fips: '55047', name: 'Green Lake', area: 11 },
  { fips: '55105', name: 'Rock', area: 14 },
] as const;

interface InventedPlan {
  readonly id: string;
  readonly name: string;
  readonly metal: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  /** In cents at age 40. Other ages differ by a fixed step per year. */
  readonly rateAt40: number;
  readonly deductible: number;
  readonly maximum: number;
  /** Copay and coinsurance as a plan file writes them, for office visits and for everything else. */
  readonly visit: readonly [string, string];
  readonly other: readonly [string, string];
  readonly counties?: readonly string[];
}

const plans: readonly InventedPlan[] = [
  {
    id: '90001WI0010001',
    name: 'Example Lean Bronze',
    metal: 'Bronze',
    rateAt40: 38_000,
    deductible: 900_000,
    maximum: 1_060_000,
    visit: ['Not Applicable', '50.00% Coinsurance after deductible'],
    other: ['Not Applicable', '50.00% Coinsurance after deductible'],
  },
  {
    id: '90001WI0010002',
    name: 'Example Plain Silver',
    metal: 'Silver',
    rateAt40: 51_120,
    deductible: 500_000,
    maximum: 900_000,
    visit: ['$40.00', 'Not Applicable'],
    other: ['Not Applicable', '30.00% Coinsurance after deductible'],
  },
  {
    id: '90002WI0020001',
    name: 'Example Steady Silver',
    metal: 'Silver',
    rateAt40: 56_000,
    deductible: 300_000,
    maximum: 850_000,
    visit: ['$30.00', 'Not Applicable'],
    other: ['Not Applicable', '25.00% Coinsurance after deductible'],
  },
  {
    id: '90002WI0020002',
    name: 'Example Broad Gold',
    metal: 'Gold',
    rateAt40: 68_000,
    deductible: 150_000,
    maximum: 700_000,
    visit: ['$20.00', 'Not Applicable'],
    other: ['Not Applicable', '20.00% Coinsurance after deductible'],
  },
  {
    id: '90002WI0020003',
    name: 'Example Full Platinum',
    metal: 'Platinum',
    rateAt40: 90_000,
    deductible: 0,
    maximum: 300_000,
    visit: ['$10.00', 'Not Applicable'],
    other: ['Not Applicable', '10.00%'],
    counties: ['55025', '55105'],
  },
  {
    // A copay and a coinsurance on one benefit have no defined order, so totals stay partial.
    id: '90003WI0030001',
    name: 'Example Unclear Gold',
    metal: 'Gold',
    rateAt40: 64_000,
    deductible: 200_000,
    maximum: 800_000,
    visit: ['$25.00', '20.00%'],
    other: ['Not Applicable', '20.00% Coinsurance after deductible'],
  },
];

const silverVariations = [
  ['04', '73% AV Level Silver Plan', 0.8],
  ['05', '87% AV Level Silver Plan', 0.35],
  ['06', '94% AV Level Silver Plan', 0.15],
] as const;

const variantsOf = (plan: InventedPlan): (readonly [string, string, number])[] => [
  ['01', `Standard ${plan.metal} On Exchange Plan`, 1],
  ...(plan.metal === 'Silver' ? silverVariations : []),
  ['02', 'Zero Cost Sharing Plan Variation', 0],
  ['03', 'Limited Cost Sharing Plan Variation', 1],
];

const visits: readonly (string | null)[] = [
  serviceMappings.PRIMARY_CARE_VISIT.benefit,
  serviceMappings.SPECIALIST_VISIT.benefit,
  serviceMappings.GENERIC_DRUG.benefit,
];
const benefitNames = [
  ...new Set(Object.values(serviceMappings).flatMap(({ benefit }) => benefit ?? [])),
];

const ageOf = (band: string) => Number.parseInt(band, 10) || 14;
const rateFor = (at40: number, band: string) => at40 + (ageOf(band) - 40) * 900;
/** Premiums at 40 that place some seeded employees next to a limit of the safe harbors. */
const lookBackAt40: Readonly<Record<string, number>> = { '55025': 54_269, '55105': 54_307 };

async function loadPlans(importer: Pool): Promise<string> {
  const id = async (sql: string, values: unknown[]) => {
    const { rows } = await importer.query<{ id: string }>(sql, values);
    return rows[0]?.id ?? '';
  };
  const file = await id(
    `INSERT INTO plan.data_source_file (name, source_url, final_url, archive_sha256, archive_bytes,
       content_sha256, content_bytes, retrieved_at)
     VALUES ('invented', 'https://example.com', 'https://example.com', $1, 1, $1, 1, now())
     RETURNING id`,
    ['d'.repeat(64)],
  );
  const run = await id('INSERT INTO plan.import_run DEFAULT VALUES RETURNING id', []);
  const version = await id(
    `INSERT INTO plan.dataset_version (import_run_id, plan_year, state_code, scope, content_key)
     VALUES ($1, 2027, 'WI', '{}', $2) RETURNING id`,
    [run, 'd'.repeat(64)],
  );
  const insert = (sql: string, ...values: unknown[]) =>
    importer.query(sql, [version, file, ...values]);

  for (const { fips, name, area } of inventedCounties)
    await insert(
      `INSERT INTO plan.county_rating_area VALUES ($1, $3, $4, $5, $2, 1)`,
      fips,
      name,
      area,
    );
  for (const issuer of new Set(plans.map((plan) => plan.id.slice(0, 5))))
    await insert(`INSERT INTO plan.issuer VALUES ($1, $3, 'Example Issuer ' || $3, $2, 1)`, issuer);
  for (const plan of plans) {
    const issuer = plan.id.slice(0, 5);
    await insert(
      `INSERT INTO plan.plan VALUES ($1, $3, $4, $5, 'p', 'n', $3, 'f', 'HMO', $6, 'd', 'both',
         'no', NULL, $2, 1)`,
      plan.id,
      issuer,
      plan.name,
      plan.metal,
    );
    for (const { fips } of inventedCounties)
      if (plan.counties?.includes(fips) ?? true)
        await insert(
          `INSERT INTO plan.county_service_area VALUES ($1, $3, $4, $5, 'Area', false, false, NULL, $2, 1)`,
          issuer,
          plan.id,
          fips,
        );
    const rates = [...new Set(inventedCounties.map(({ area }) => area))].flatMap((area) =>
      ageBands.flatMap((band) =>
        [false, ...(ageOf(band) >= 21 ? [true] : [])].map((tobacco) => ({
          area,
          band,
          tobacco,
          cents: Math.floor(rateFor(plan.rateAt40, band) * (tobacco ? 1.2 : 1)),
        })),
      ),
    );
    await insert(
      `INSERT INTO plan.plan_rate
       SELECT $1, $3, r.area, r.band, r.tobacco, '2027-01-01', '2027-12-31', r.cents, $2, 1
         FROM jsonb_to_recordset($4) AS r(area int, band text, tobacco bool, cents bigint)`,
      plan.id,
      JSON.stringify(rates),
    );
    for (const [suffix, variation, share] of variantsOf(plan)) {
      const variant = `${plan.id}-${suffix}`;
      await insert(
        `INSERT INTO plan.plan_variant VALUES ($1, $3, $4, $5, $6, false, true, true, false, NULL,
           '{}', $2, 1)`,
        variant,
        plan.id,
        plan.name,
        variation,
      );
      await importer.query(
        `INSERT INTO plan.plan_variant_limit
         SELECT $1, $2, t, 'COMBINED', 'IN_TIER_1', c, 'text',
                CASE t WHEN 'MOOP' THEN $3::bigint ELSE $4::bigint END
                  * CASE c WHEN 'FAMILY_PER_GROUP' THEN 2 ELSE 1 END
           FROM unnest(ARRAY['DEDUCTIBLE', 'MOOP']) t,
                unnest(ARRAY['INDIVIDUAL', 'FAMILY_PER_PERSON', 'FAMILY_PER_GROUP']) c`,
        [version, variant, Math.floor(plan.maximum * share), Math.floor(plan.deductible * share)],
      );
      await importer.query(
        'INSERT INTO plan.plan_variant_modifier VALUES ($1, $2, 0, 0, 0, NULL)',
        [version, variant],
      );
      const benefits = benefitNames.map((name) => {
        const [copay, coinsurance] =
          name === serviceMappings.PREVENTIVE_CARE.benefit || share === 0
            ? (['No Charge', 'Not Applicable'] as const)
            : visits.includes(name)
              ? plan.visit
              : plan.other;
        const result = parseCostSharing(copay, coinsurance, 'inNetworkTier1');
        return {
          name,
          copay,
          coinsurance,
          parsed: result.status === 'supported' ? toJson(result.value) : null,
          reason: result.status === 'supported' ? null : result.reason,
        };
      });
      const rows = JSON.stringify(benefits);
      await insert(
        `INSERT INTO plan.plan_benefit
         SELECT $1, $3, b.name, true, true, NULL, false, NULL, NULL, NULL, NULL, false, NULL, $2, 1
           FROM jsonb_to_recordset($4) AS b(name text)`,
        variant,
        rows,
      );
      await insert(
        `INSERT INTO plan.benefit_cost_sharing
         SELECT $1, $3, b.name, 'IN_TIER_1', b.copay, b.coinsurance,
                CASE WHEN b.reason IS NULL THEN 'SUPPORTED' ELSE 'UNSUPPORTED' END,
                nullif(b.parsed, 'null'), b.reason, $2, 1
           FROM jsonb_to_recordset($4)
             AS b(name text, copay text, coinsurance text, parsed jsonb, reason text)`,
        variant,
        rows,
      );
    }
  }
  await importer.query(`UPDATE plan.dataset_version SET status = 'PUBLISHED' WHERE id = $1`, [
    version,
  ]);
  return version;
}

async function loadLookUpTable(importer: Pool, planYear: number): Promise<void> {
  const { rows } = await importer.query<{ id: string }>(
    `INSERT INTO plan.data_source_file (name, source_url, final_url, archive_sha256, archive_bytes,
       content_sha256, content_bytes, retrieved_at)
     VALUES ($2, 'https://example.com', 'https://example.com', $1, 1, $1, 1, now())
     RETURNING id`,
    [String(planYear % 10).repeat(64), `invented look-up table ${String(planYear)}`],
  );
  const version = await importer.query<{ id: string }>(
    `INSERT INTO plan.lcsp_table_version
       (source_file_id, loader_version, plan_year, rates_as_of, source_published_on, rows_read)
     VALUES ($1, 'test', $2, make_date($2 - 1, 10, 1), make_date($2 - 1, 11, 1), 4) RETURNING id`,
    [rows[0]?.id, planYear],
  );
  const id = version.rows[0]?.id;
  for (const [index, { fips, name, area }] of inventedCounties.entries()) {
    const at40 = planYear === 2027 ? 51_120 : (lookBackAt40[fips] ?? 53_000);
    await importer.query(
      `INSERT INTO plan.lcsp_premium VALUES ($1, 'WI', $2, $3, 'ALL', NULL, $4, '90001WI0010002', $5, $6)`,
      [id, fips, name, area, ageBands.map((band) => rateFor(at40, band)), index + 2],
    );
  }
  await importer.query(`UPDATE plan.lcsp_table_version SET status = 'PUBLISHED' WHERE id = $1`, [
    id,
  ]);
}

/**
 * Publishes a small invented dataset and the look-up tables for 2026 and 2027 with the importer's
 * own rights, so that suites need no CMS files. Returns the dataset version.
 */
export async function loadInventedPlans(env: Environment): Promise<string> {
  const importer = createImporterPool(loadImporterConfig(env));
  try {
    await loadLookUpTable(importer, 2026);
    await loadLookUpTable(importer, 2027);
    return await loadPlans(importer);
  } finally {
    await importer.end();
  }
}
