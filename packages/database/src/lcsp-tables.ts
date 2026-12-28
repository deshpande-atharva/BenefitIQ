import { cents, type OfficialLcspTable } from '@benefitiq/rules';
import { sql, type Kysely } from 'kysely';
import type { Database } from './pools.ts';

/**
 * Reads every published look-up table with its rows for the given counties, oldest first. The
 * engine chooses the version, because the choice depends on when the plan year starts.
 */
export async function readLcspTables(
  db: Kysely<Database>,
  countyFips: readonly string[],
): Promise<OfficialLcspTable[]> {
  const versions = await db
    .selectFrom('plan.published_lcsp_table_version')
    .select([
      'lcsp_table_version_id',
      'plan_year',
      'content_sha256',
      sql<string>`rates_as_of::text`.as('rates_as_of'),
      sql<string>`source_published_on::text`.as('published_on'),
    ])
    .orderBy(sql.ref('source_published_on'))
    .orderBy('lcsp_table_version_id')
    .execute();
  const rows = await db
    .selectFrom('plan.published_lcsp_premium')
    .selectAll()
    .where('county_fips', '=', sql<string>`ANY(${[...countyFips]}::text[])`)
    .orderBy('source_row')
    .execute();
  return versions.map((version) => ({
    versionId: version.lcsp_table_version_id,
    planYear: version.plan_year,
    ratesAsOf: version.rates_as_of,
    publishedOn: version.published_on,
    contentSha256: version.content_sha256,
    rows: rows
      .filter((row) => row.lcsp_table_version_id === version.lcsp_table_version_id)
      .map((row) => ({
        countyFips: row.county_fips,
        zipScope: row.zip_scope,
        zipCode: row.zip_code,
        ratingArea: row.rating_area,
        planId: row.plan_id,
        monthly: row.monthly_cents.map((amount) => cents(BigInt(amount))),
      })),
  }));
}
