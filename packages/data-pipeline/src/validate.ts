import type { ClientBase } from 'pg';
import { ageBands } from '@benefitiq/rules';
import { statutoryMoopCents } from './sources.ts';

export interface Validation {
  name: string;
  /** Only a failed `error` check stops publication. A `warning` is reported. */
  severity: 'error' | 'warning';
  checked: number;
  failures: number;
}

export interface Reconciliation {
  file: string;
  rows_read: number;
  rows_in_scope: number;
  loaded: number;
  quarantined: number;
  filtered: number;
  difference: number;
}

export const reconciliationQuery = `
WITH loaded AS (
  SELECT source_file_id, source_row FROM plan.plan_variant WHERE dataset_version_id = $1
  UNION SELECT source_file_id, source_row FROM plan.plan_rate WHERE dataset_version_id = $1
  UNION SELECT source_file_id, source_row FROM plan.plan_benefit WHERE dataset_version_id = $1
  UNION SELECT source_file_id, source_row FROM plan.county_service_area WHERE dataset_version_id = $1
  UNION SELECT source_file_id, source_row FROM plan.county_rating_area WHERE dataset_version_id = $1
), totals AS (
  SELECT f.name AS file, r.rows_read, r.rows_in_scope,
         (SELECT count(*) FROM loaded l WHERE l.source_file_id = r.source_file_id) AS loaded,
         (SELECT count(*) FROM plan.quarantine_row q
           WHERE q.dataset_version_id = $1 AND q.source_file_id = r.source_file_id) AS quarantined,
         (SELECT coalesce(sum(value::bigint), 0) FROM jsonb_each_text(r.rows_filtered)) AS filtered
    FROM plan.source_reconciliation r
    JOIN plan.data_source_file f ON f.id = r.source_file_id
   WHERE r.dataset_version_id = $1
)
SELECT file, rows_read::int, rows_in_scope::int, loaded::int, quarantined::int, filtered::int,
       (rows_in_scope - loaded - quarantined - filtered)::int AS difference
  FROM totals ORDER BY file`;

const checks: {
  name: string;
  severity: Validation['severity'];
  sql: string;
  values?: unknown[];
}[] = [
  {
    name: 'has_plans',
    severity: 'error',
    sql: `SELECT 1 AS checked, (count(*) = 0)::int AS failures FROM plan.plan WHERE dataset_version_id = $1`,
  },
  {
    // One expected row for each plan, rating area it serves and age band.
    name: 'rates_complete',
    severity: 'error',
    sql: `WITH expected AS (
            SELECT DISTINCT p.plan_id, r.rating_area, b.age_band
              FROM plan.plan p
              JOIN plan.county_service_area s USING (dataset_version_id, issuer_id, service_area_id)
              JOIN plan.county_rating_area r USING (dataset_version_id, county_fips)
             CROSS JOIN unnest($2::text[]) AS b(age_band)
             WHERE p.dataset_version_id = $1)
          SELECT count(*)::int AS checked,
                 count(*) FILTER (WHERE NOT EXISTS (
                   SELECT FROM plan.plan_rate t
                    WHERE t.dataset_version_id = $1 AND t.plan_id = e.plan_id
                      AND t.rating_area = e.rating_area AND t.age_band = e.age_band
                      AND NOT t.tobacco))::int AS failures
            FROM expected e`,
    values: [ageBands],
  },
  {
    name: 'plans_have_service_area',
    severity: 'error',
    sql: `SELECT count(*)::int AS checked,
                 count(*) FILTER (WHERE NOT EXISTS (
                   SELECT FROM plan.county_service_area s
                    WHERE s.dataset_version_id = $1 AND s.issuer_id = p.issuer_id
                      AND s.service_area_id = p.service_area_id))::int AS failures
            FROM plan.plan p WHERE p.dataset_version_id = $1`,
  },
  {
    name: 'variants_have_benefits',
    severity: 'error',
    sql: `SELECT count(*)::int AS checked,
                 count(*) FILTER (WHERE NOT EXISTS (
                   SELECT FROM plan.plan_benefit b
                    WHERE b.dataset_version_id = $1 AND b.variant_id = v.variant_id))::int AS failures
            FROM plan.plan_variant v WHERE v.dataset_version_id = $1`,
  },
  {
    name: 'individual_limit_within_family_limit',
    severity: 'error',
    sql: `SELECT count(*)::int AS checked,
                 count(*) FILTER (WHERE i.cents > f.cents)::int AS failures
            FROM plan.plan_variant_limit i
            JOIN plan.plan_variant_limit f
           USING (dataset_version_id, variant_id, limit_type, benefit_scope, network)
           WHERE i.dataset_version_id = $1 AND i.coverage = 'INDIVIDUAL'
             AND f.coverage = 'FAMILY_PER_GROUP' AND i.cents IS NOT NULL AND f.cents IS NOT NULL`,
  },
  {
    name: 'moop_within_statutory_limit',
    severity: 'warning',
    sql: `SELECT count(*)::int AS checked,
                 count(*) FILTER (WHERE cents > CASE coverage
                   WHEN 'FAMILY_PER_GROUP' THEN $3::bigint ELSE $2::bigint END)::int AS failures
            FROM plan.plan_variant_limit
           WHERE dataset_version_id = $1 AND limit_type = 'MOOP'
             AND network IN ('IN_TIER_1', 'IN_TIER_2') AND cents IS NOT NULL`,
    values: [String(statutoryMoopCents.individual), String(statutoryMoopCents.family)],
  },
  {
    name: 'duplicate_natural_keys',
    severity: 'warning',
    sql: `SELECT (SELECT sum(rows_in_scope) FROM plan.source_reconciliation
                   WHERE dataset_version_id = $1)::int AS checked,
                 (SELECT count(*) FROM plan.quarantine_row
                   WHERE dataset_version_id = $1 AND reason = 'DUPLICATE_KEY')::int AS failures`,
  },
];

export async function reconcile(client: ClientBase, versionId: string): Promise<Reconciliation[]> {
  return (await client.query<Reconciliation>(reconciliationQuery, [versionId])).rows;
}

export async function validate(
  client: ClientBase,
  versionId: string,
): Promise<{ reconciliation: Reconciliation[]; validations: Validation[] }> {
  const reconciliation = await reconcile(client, versionId);
  const validations: Validation[] = [
    {
      name: 'source_rows_reconcile',
      severity: 'error',
      checked: reconciliation.length,
      failures: reconciliation.filter((row) => row.difference !== 0).length,
    },
  ];
  for (const { name, severity, sql, values = [] } of checks) {
    const { rows } = await client.query<{ checked: number; failures: number }>(sql, [
      versionId,
      ...values,
    ]);
    const [row] = rows;
    if (!row) throw new Error(`${name} returned no result`);
    validations.push({ name, severity, checked: row.checked, failures: row.failures });
  }
  return { reconciliation, validations };
}
