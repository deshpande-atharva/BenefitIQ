import { costSharingFromJson } from '@benefitiq/domain';
import {
  cents,
  type BenefitTerms,
  type PlanBenefit,
  type PlanLimit,
  type PlanRate,
  type PlanSnapshot,
  type PlanVariant,
} from '@benefitiq/rules';
import { sql, type Kysely } from 'kysely';
import type { Database } from './pools.ts';

/** The dataset version is a draft, or does not exist. The two are not told apart. */
export class DatasetVersionNotPublishedError extends Error {
  override name = 'DatasetVersionNotPublishedError';

  constructor(datasetVersionId: string) {
    super(`Dataset version ${datasetVersionId} is not published`);
  }
}

export class CountyNotInDatasetError extends Error {
  override name = 'CountyNotInDatasetError';

  constructor(datasetVersionId: string, countyFips: string) {
    super(`Dataset version ${datasetVersionId} does not cover county ${countyFips}`);
  }
}

function groupBy<Row, Value>(
  rows: readonly Row[],
  key: (row: Row) => string,
  value: (row: Row) => Value,
): (id: string) => Value[] {
  const groups = new Map<string, Value[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(value(row));
    else groups.set(key(row), [value(row)]);
  }
  return (id) => groups.get(id) ?? [];
}

/**
 * Reads the plans that one published dataset version offers in a county. A published version never
 * changes, so separate queries see the same data. Rows are ordered to keep results reproducible.
 */
export async function readPlanSnapshot(
  db: Kysely<Database>,
  datasetVersionId: string,
  countyFips: string,
): Promise<PlanSnapshot> {
  const version = /^\d{1,18}$/.test(datasetVersionId)
    ? await db
        .selectFrom('plan.published_dataset_version')
        .select(['plan_year', 'state_code'])
        .where('dataset_version_id', '=', datasetVersionId)
        .executeTakeFirst()
    : undefined;
  if (!version) throw new DatasetVersionNotPublishedError(datasetVersionId);
  const county = await db
    .selectFrom('plan.published_county_rating_area')
    .select('rating_area')
    .where('dataset_version_id', '=', datasetVersionId)
    .where('county_fips', '=', countyFips)
    .executeTakeFirst();
  if (!county) throw new CountyNotInDatasetError(datasetVersionId, countyFips);

  const variants = await db
    .selectFrom('plan.published_plan_variant as v')
    .innerJoin('plan.published_plan as p', (join) =>
      join
        .onRef('p.dataset_version_id', '=', 'v.dataset_version_id')
        .onRef('p.plan_id', '=', 'v.plan_id'),
    )
    .innerJoin('plan.published_county_service_area as s', (join) =>
      join
        .onRef('s.dataset_version_id', '=', 'p.dataset_version_id')
        .onRef('s.issuer_id', '=', 'p.issuer_id')
        .onRef('s.service_area_id', '=', 'p.service_area_id'),
    )
    .leftJoin('plan.published_plan_variant_modifier as m', (join) =>
      join
        .onRef('m.dataset_version_id', '=', 'v.dataset_version_id')
        .onRef('m.variant_id', '=', 'v.variant_id'),
    )
    .select([
      'v.variant_id',
      'v.plan_id',
      'p.issuer_id',
      'v.name',
      'p.metal_level',
      'v.csr_variation',
      's.is_partial_county',
      'v.medical_drug_deductibles_integrated',
      'v.medical_drug_moop_integrated',
      'm.free_primary_care_visits',
      'm.primary_care_copay_visits',
      'm.inpatient_copay_maximum_days',
      'm.specialty_drug_maximum_cents',
    ])
    .where('v.dataset_version_id', '=', datasetVersionId)
    .where('s.county_fips', '=', countyFips)
    .orderBy('v.variant_id')
    .execute();
  const variantIds = variants.map((row) => row.variant_id);
  const planIds = [...new Set(variants.map((row) => row.plan_id))];

  const limits = groupBy(
    await db
      .selectFrom('plan.published_plan_variant_limit')
      .select(['variant_id', 'limit_type', 'benefit_scope', 'coverage', 'cents'])
      .where('dataset_version_id', '=', datasetVersionId)
      .where('network', '=', 'IN_TIER_1')
      .where('variant_id', '=', sql<string>`ANY(${variantIds}::text[])`)
      .orderBy('variant_id')
      .orderBy('limit_type')
      .orderBy('benefit_scope')
      .orderBy('coverage')
      .execute(),
    (row) => row.variant_id,
    (row): PlanLimit => ({
      limitType: row.limit_type,
      scope: row.benefit_scope,
      coverage: row.coverage,
      cents: row.cents === null ? null : cents(BigInt(row.cents)),
    }),
  );
  const rates = groupBy(
    await db
      .selectFrom('plan.published_plan_rate')
      .select([
        'plan_id',
        'age_band',
        'tobacco',
        // As text, because the driver would turn a date into a local midnight.
        sql<string>`effective_on::text`.as('effective_on'),
        sql<string>`expires_on::text`.as('expires_on'),
        'cents',
      ])
      .where('dataset_version_id', '=', datasetVersionId)
      .where('rating_area', '=', county.rating_area)
      .where('plan_id', '=', sql<string>`ANY(${planIds}::text[])`)
      .orderBy('plan_id')
      .orderBy('age_band')
      .orderBy('tobacco')
      .orderBy(sql.ref('effective_on'))
      .execute(),
    (row) => row.plan_id,
    (row): PlanRate => ({
      ageBand: row.age_band,
      tobacco: row.tobacco,
      effectiveOn: row.effective_on,
      expiresOn: row.expires_on,
      cents: cents(BigInt(row.cents)),
    }),
  );
  // Read apart and matched here. Joined in SQL, the two large tables can take minutes when a version
  // was just loaded and the planner's statistics do not cover it yet.
  const termKey = (row: { variant_id: string; benefit_name: string }) =>
    `${row.variant_id}\n${row.benefit_name}`;
  const terms = new Map(
    (
      await db
        .selectFrom('plan.published_benefit_cost_sharing')
        .select(['variant_id', 'benefit_name', 'parsed', 'reason_code'])
        .where('dataset_version_id', '=', datasetVersionId)
        .where('variant_id', '=', sql<string>`ANY(${variantIds}::text[])`)
        .where('network', '=', 'IN_TIER_1')
        .execute()
    ).map((row): [string, BenefitTerms] => [
      termKey(row),
      row.reason_code === null
        ? { status: 'supported', value: costSharingFromJson(row.parsed) }
        : { status: 'unsupported', reason: row.reason_code },
    ]),
  );
  const benefits = groupBy(
    await db
      .selectFrom('plan.published_plan_benefit')
      .select([
        'variant_id',
        'benefit_name',
        'is_covered',
        'excluded_from_in_network_moop',
        'has_quantity_limit',
        'limit_quantity',
        'limit_unit',
        sql<boolean>`explanation IS NOT NULL`.as('has_explanation'),
      ])
      .where('dataset_version_id', '=', datasetVersionId)
      .where('variant_id', '=', sql<string>`ANY(${variantIds}::text[])`)
      .orderBy('variant_id')
      .orderBy('benefit_name')
      .execute(),
    (row) => row.variant_id,
    (row): PlanBenefit => ({
      name: row.benefit_name,
      covered: row.is_covered,
      excludedFromMoop: row.excluded_from_in_network_moop,
      quantityLimit: row.has_quantity_limit
        ? { quantity: row.limit_quantity ?? '', unit: row.limit_unit ?? '' }
        : null,
      hasExplanation: row.has_explanation,
      terms: terms.get(termKey(row)) ?? null,
    }),
  );

  return {
    datasetVersionId,
    planYear: version.plan_year,
    stateCode: version.state_code,
    countyFips,
    ratingArea: county.rating_area,
    variants: variants.map((row): PlanVariant => ({
      variantId: row.variant_id,
      planId: row.plan_id,
      issuerId: row.issuer_id,
      name: row.name,
      metalLevel: row.metal_level,
      csrVariation: row.csr_variation,
      partialCounty: row.is_partial_county,
      deductiblesIntegrated: row.medical_drug_deductibles_integrated,
      moopIntegrated: row.medical_drug_moop_integrated,
      limits: limits(row.variant_id),
      rates: rates(row.plan_id),
      benefits: Object.fromEntries(benefits(row.variant_id).map((item) => [item.name, item])),
      modifiers:
        row.free_primary_care_visits === null ||
        row.primary_care_copay_visits === null ||
        row.inpatient_copay_maximum_days === null
          ? null
          : {
              freePrimaryCareVisits: row.free_primary_care_visits,
              primaryCareCopayVisits: row.primary_care_copay_visits,
              inpatientCopayMaximumDays: row.inpatient_copay_maximum_days,
              specialtyDrugMaximum:
                row.specialty_drug_maximum_cents === null
                  ? null
                  : cents(BigInt(row.specialty_drug_maximum_cents)),
            },
    })),
  };
}
