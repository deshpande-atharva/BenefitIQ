import { join } from 'node:path';
import type { Pool } from 'pg';
import { matches } from './acquire.ts';
import type { LcspFile } from './lcsp-acquire.ts';
import { lcspLoaderVersion, readLcspWorkbook } from './lcsp-workbook.ts';

export interface LcspLoadOptions {
  readonly pool: Pool;
  readonly directory: string;
  readonly file: LcspFile;
}

export interface LcspLoadResult {
  readonly status: 'PUBLISHED' | 'UNCHANGED';
  readonly versionId: string;
  readonly planYear: number;
  readonly reconciliation: {
    readonly rows_read: number;
    readonly loaded: number;
    readonly quarantined: number;
    readonly difference: number;
  };
}

/** Loads every row of a workbook as one version. The version is published only if rows reconcile. */
export async function loadLcspTable(options: LcspLoadOptions): Promise<LcspLoadResult> {
  const { pool, directory, file } = options;
  const path = join(directory, file.fileName);
  if (!(await matches(path, file.bytes, file.sha256)))
    throw new Error(`${file.fileName} does not match its manifest; run data:fetch-lcsp again`);
  const table = await readLcspWorkbook(path);
  if (table.planYear !== file.planYear)
    throw new Error(`${file.fileName} is for plan year ${String(table.planYear)}`);
  const publishedOn = new Date(file.lastModified);
  if (Number.isNaN(publishedOn.getTime()))
    throw new Error(`${file.fileName}: "${file.lastModified}" is not a date`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('plan.lcsp_table_version'))`);
    const reconcile = async (versionId: string) => {
      const { rows } = await client.query<LcspLoadResult['reconciliation']>(
        `SELECT rows_read::int, loaded::int, quarantined::int,
                (rows_read - loaded - quarantined)::int AS difference
           FROM (SELECT v.rows_read,
                        (SELECT count(*) FROM plan.lcsp_premium p
                          WHERE p.lcsp_table_version_id = v.id) AS loaded,
                        (SELECT count(*) FROM plan.lcsp_quarantine_row q
                          WHERE q.lcsp_table_version_id = v.id) AS quarantined
                   FROM plan.lcsp_table_version v WHERE v.id = $1) counts`,
        [versionId],
      );
      if (!rows[0]) throw new Error('The look-up table version was not stored');
      return rows[0];
    };

    await client.query(
      `INSERT INTO plan.data_source_file (name, source_url, final_url, archive_sha256,
         archive_bytes, content_sha256, content_bytes, etag, last_modified, source_updated_on,
         retrieved_at)
       VALUES ('lcspTable', $1, $2, $3, $4, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (content_sha256) DO NOTHING`,
      [
        file.sourceUrl,
        file.finalUrl,
        file.sha256,
        file.bytes,
        file.etag,
        file.lastModified,
        publishedOn.toISOString().slice(0, 10),
        file.retrievedAt,
      ],
    );
    const existing = await client.query<{ id: string }>(
      `SELECT v.id FROM plan.lcsp_table_version v
         JOIN plan.data_source_file f ON f.id = v.source_file_id
        WHERE f.content_sha256 = $1 AND v.loader_version = $2 AND v.status = 'PUBLISHED'`,
      [file.sha256, lcspLoaderVersion],
    );
    const { planYear } = table;
    if (existing.rows[0]) {
      const versionId = existing.rows[0].id;
      const reconciliation = await reconcile(versionId);
      await client.query('COMMIT');
      return { status: 'UNCHANGED', versionId, planYear, reconciliation };
    }

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO plan.lcsp_table_version
         (source_file_id, loader_version, plan_year, rates_as_of, source_published_on, rows_read)
       SELECT id, $2, $3, $4, source_updated_on, $5
         FROM plan.data_source_file WHERE content_sha256 = $1 RETURNING id`,
      [file.sha256, lcspLoaderVersion, planYear, table.ratesAsOf, table.rowsRead],
    );
    const versionId = inserted.rows[0]?.id;
    if (versionId === undefined) throw new Error('The look-up table version was not stored');
    await client.query(
      `INSERT INTO plan.lcsp_premium (lcsp_table_version_id, state_code, county_fips, county_name,
         zip_scope, zip_code, rating_area, plan_id, monthly_cents, source_row)
       SELECT $1, state_code, county_fips, county_name, zip_scope, zip_code, rating_area, plan_id,
              monthly_cents, source_row
         FROM jsonb_populate_recordset(NULL::plan.lcsp_premium, $2::jsonb)`,
      [
        versionId,
        JSON.stringify(
          table.rows.map((row) => ({
            state_code: row.stateCode,
            county_fips: row.countyFips,
            county_name: row.countyName,
            zip_scope: row.zipScope,
            zip_code: row.zipCode,
            rating_area: row.ratingArea,
            plan_id: row.planId,
            monthly_cents: row.monthlyCents.map(String),
            source_row: row.sourceRow,
          })),
        ),
      ],
    );
    await client.query(
      `INSERT INTO plan.lcsp_quarantine_row (lcsp_table_version_id, source_row, reason, raw_row)
       SELECT $1, source_row, reason, raw_row
         FROM jsonb_populate_recordset(NULL::plan.lcsp_quarantine_row, $2::jsonb)`,
      [
        versionId,
        JSON.stringify(
          table.rejected.map((row) => ({
            source_row: row.sourceRow,
            reason: row.reason,
            raw_row: row.raw,
          })),
        ),
      ],
    );
    const reconciliation = await reconcile(versionId);
    if (reconciliation.difference !== 0 || reconciliation.loaded === 0)
      throw new Error(`${file.fileName} does not reconcile: ${JSON.stringify(reconciliation)}`);
    await client.query(`UPDATE plan.lcsp_table_version SET status = 'PUBLISHED' WHERE id = $1`, [
      versionId,
    ]);
    await client.query('COMMIT');
    return { status: 'PUBLISHED', versionId, planYear, reconciliation };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
