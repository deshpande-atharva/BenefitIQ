import { createHash } from 'node:crypto';
import type { ClientBase, Pool } from 'pg';
import { verifyContent } from './acquire.ts';
import {
  benefitRows,
  issuerRow,
  planRow,
  rateRows,
  ratingArea,
  RowRejected,
  variantRows,
} from './convert.ts';
import { readCsv, type Row } from './csv.ts';
import { BatchInserter, type InsertRow } from './insert.ts';
import type { Manifest, ManifestFile } from './manifest.ts';
import type { readRatingAreaFile } from './reference.ts';
import type { Slice } from './slice.ts';
import { validate, type Reconciliation, type Validation } from './validate.ts';

/** Part of the content key. Raise it when a change alters what gets loaded. */
const loaderVersion = 3;
const advisoryLock = 7_202_701;

const tables = [
  'county_rating_area',
  'issuer',
  'plan',
  'plan_variant',
  'plan_variant_limit',
  'plan_variant_modifier',
  'county_service_area',
  'plan_rate',
  'plan_benefit',
  'benefit_cost_sharing',
  'quarantine_row',
  'source_reconciliation',
];

export interface LoadOptions {
  pool: Pool;
  slice: Slice;
  manifest: Manifest;
  rawDirectory: string;
  ratingAreas: Awaited<ReturnType<typeof readRatingAreaFile>>;
  log?: (message: string) => void;
}

export interface LoadResult {
  status: 'PUBLISHED' | 'UNCHANGED' | 'VALIDATION_FAILED';
  runId: string;
  versionId: string;
  reconciliation: Reconciliation[];
  validations: Validation[];
}

interface Source {
  name: string;
  path: string;
  file: Omit<ManifestFile, 'name' | 'csv'>;
}

export async function loadSlice(options: LoadOptions): Promise<LoadResult> {
  const { pool, slice, log = () => undefined } = options;
  const sources = await openSources(options);
  const contentKey = createHash('sha256')
    .update(
      JSON.stringify({
        loaderVersion,
        planYear: slice.planYear,
        state: slice.state,
        counties: [...slice.counties].sort(),
        files: sources.map(({ name, file }) => [name, file.contentSha256]),
      }),
    )
    .digest('hex');

  const client = await pool.connect();
  const connection = { lost: false };
  // A lost connection is reported by the query that was running.
  client.on('error', () => {
    connection.lost = true;
  });
  try {
    const lock = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS locked',
      [advisoryLock],
    );
    if (!lock.rows[0]?.locked) throw new Error('Another import is running');
    // The lock is held, so a run still marked RUNNING was interrupted.
    await client.query(
      `UPDATE plan.import_run SET status = 'FAILED', finished_at = now() WHERE status = 'RUNNING'`,
    );
    const runId = await insertReturningId(
      client,
      'INSERT INTO plan.import_run DEFAULT VALUES RETURNING id',
      [],
    );
    try {
      const result = await run(client, runId);
      if (result.status === 'PUBLISHED') await refreshStatistics(client, log);
      return result;
    } catch (error) {
      if (!connection.lost) {
        await client.query('ROLLBACK');
        await finish(client, runId, 'FAILED', { error: (error as Error).message });
      }
      throw error;
    }
  } finally {
    // Ending the session also releases the advisory lock.
    client.release(true);
  }

  async function run(client: ClientBase, runId: string): Promise<LoadResult> {
    const published = await client.query<{ id: string }>(
      `SELECT id FROM plan.dataset_version WHERE content_key = $1 AND status = 'PUBLISHED'`,
      [contentKey],
    );
    if (published.rows[0]) {
      const versionId = published.rows[0].id;
      await finish(client, runId, 'UNCHANGED', { datasetVersionId: versionId });
      return { status: 'UNCHANGED', runId, versionId, reconciliation: [], validations: [] };
    }

    await client.query('BEGIN');
    const fileIds = await registerSources(client, sources);
    const versionId = await insertReturningId(
      client,
      `INSERT INTO plan.dataset_version (import_run_id, plan_year, state_code, scope, content_key)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        runId,
        slice.planYear,
        slice.state,
        JSON.stringify({ counties: slice.counties, market: 'Individual', dentalOnly: false }),
        contentKey,
      ],
    );
    await loadRows(client, versionId, slice, sources, fileIds, log);
    await client.query('COMMIT');

    await client.query('BEGIN');
    const outcome = await validate(client, versionId);
    const valid = outcome.validations.every(
      (check) => check.severity === 'warning' || check.failures === 0,
    );
    const status = valid ? 'PUBLISHED' : 'VALIDATION_FAILED';
    if (valid) {
      await client.query(`UPDATE plan.dataset_version SET status = 'PUBLISHED' WHERE id = $1`, [
        versionId,
      ]);
    }
    await finish(client, runId, status, { datasetVersionId: versionId, ...outcome });
    await client.query('COMMIT');
    return { status, runId, versionId, ...outcome };
  }
}

/** Without statistics the first reads of a new version can take many times longer. */
async function refreshStatistics(client: ClientBase, log: (line: string) => void): Promise<void> {
  try {
    await client.query('SELECT plan.analyze_dataset_tables()');
  } catch (error) {
    // The version is already published, so this must not report the load as failed.
    log(`statistics were not refreshed: ${(error as Error).message}`);
  }
}

async function openSources({
  slice,
  manifest,
  rawDirectory,
  ratingAreas,
}: LoadOptions): Promise<Source[]> {
  if (manifest.planYear !== slice.planYear)
    throw new Error('The manifest is for another plan year');
  const sources: Source[] = [
    {
      name: 'ratingAreas',
      path: ratingAreas.path,
      file: {
        sourceUrl: ratingAreas.source.sourceUrl,
        finalUrl: ratingAreas.source.sourceUrl,
        archiveBytes: ratingAreas.source.bytes,
        archiveSha256: ratingAreas.source.sha256,
        contentBytes: ratingAreas.csvBytes,
        contentSha256: ratingAreas.csvSha256,
        etag: null,
        lastModified: null,
        sourceUpdatedOn: ratingAreas.source.pageLastModified,
        retrievedAt: ratingAreas.source.retrievedAt,
      },
    },
  ];
  for (const name of ['serviceAreas', 'planAttributes', 'rates', 'benefits']) {
    const file = manifest.files.find((entry) => entry.name === name);
    if (!file) throw new Error(`${name} is not in the manifest; run data:fetch`);
    sources.push({ name, path: await verifyContent(rawDirectory, file), file });
  }
  return sources;
}

async function insertReturningId(
  client: ClientBase,
  sql: string,
  values: unknown[],
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(sql, values);
  if (!rows[0]) throw new Error('The insert returned no row');
  return rows[0].id;
}

async function finish(
  client: ClientBase,
  runId: string,
  status: string,
  counts: unknown,
): Promise<void> {
  await client.query(
    'UPDATE plan.import_run SET status = $2, finished_at = now(), counts = $3 WHERE id = $1',
    [runId, status, JSON.stringify(counts)],
  );
}

async function registerSources(
  client: ClientBase,
  sources: readonly Source[],
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const { name, file } of sources) {
    await client.query(
      `INSERT INTO plan.data_source_file (name, source_url, final_url, archive_sha256, archive_bytes,
         content_sha256, content_bytes, etag, last_modified, source_updated_on, retrieved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (content_sha256) DO NOTHING`,
      [
        name,
        file.sourceUrl,
        file.finalUrl,
        file.archiveSha256,
        file.archiveBytes,
        file.contentSha256,
        file.contentBytes,
        file.etag,
        file.lastModified,
        file.sourceUpdatedOn,
        file.retrievedAt,
      ],
    );
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM plan.data_source_file WHERE content_sha256 = $1',
      [file.contentSha256],
    );
    if (rows[0]) ids.set(name, rows[0].id);
  }
  return ids;
}

type Outcome = { filtered: string } | undefined;

async function loadRows(
  client: ClientBase,
  versionId: string,
  slice: Slice,
  sources: readonly Source[],
  fileIds: ReadonlyMap<string, string>,
  log: (message: string) => void,
): Promise<void> {
  const inserter = new BatchInserter(client, versionId, tables);
  const counties = new Set(slice.counties);
  const keys = new Set<string>();
  const sliceAreas = new Set<number>();
  /** What happened to each plan: loaded, or why its dependent rows are not. */
  const plans = new Map<string, 'loaded' | { filtered: string } | 'quarantined'>();
  const planFields = new Map<string, string>();
  const variants = new Map<string, { tiered: boolean } | 'quarantined'>();
  const issuers = new Set<string>();
  const serviceAreas = new Map<string, { row: Row; statewide: boolean }[]>();

  const conflicts = new Set<string>();

  /** Rows that share a key but differ are all rejected. Of identical rows, one is kept. */
  const claim = (claimed: readonly string[]) => {
    for (const key of claimed) {
      const label = key.replaceAll('\n', ' / ');
      if (conflicts.has(key))
        throw new RowRejected('DUPLICATE_KEY', `${label}: rows with this key differ`);
      if (keys.has(key)) throw new RowRejected('DUPLICATE_KEY', `${label}: repeats an earlier row`);
    }
    for (const key of claimed) keys.add(key);
  };

  /** Reads a file ahead of loading, because a later row can conflict with an earlier one. */
  async function findConflicts(
    name: string,
    inScope: (row: Row) => boolean,
    keysOf: (row: Row) => string[],
  ) {
    const contents = new Map<string, string>();
    const path = sources.find((entry) => entry.name === name)?.path ?? '';
    for await (const { rows } of readCsv(path)) {
      for (const row of rows) {
        if (!inScope(row)) continue;
        const content = createHash('sha256').update(JSON.stringify(row.values)).digest('base64');
        for (const key of keysOf(row)) {
          const known = contents.get(key);
          if (known === undefined) contents.set(key, content);
          else if (known !== content) conflicts.add(key);
        }
      }
    }
  }

  async function each(
    name: string,
    inScope: (row: Row) => boolean,
    handle: (row: Row, lineage: InsertRow) => Outcome,
  ) {
    const source = sources.find((entry) => entry.name === name);
    const fileId = fileIds.get(name);
    if (!source || !fileId) throw new Error(`${name} is not registered`);
    const filtered: Record<string, number> = {};
    let read = 0;
    let scoped = 0;
    const quarantine = (line: number, reason: string, detail: string, raw: unknown) => {
      inserter.add('quarantine_row', {
        source_file_id: fileId,
        source_row: line,
        reason,
        detail,
        raw_row: raw,
      });
    };
    for await (const { rows, malformed } of readCsv(source.path)) {
      read += rows.length + malformed.length;
      // The state of an unreadable row is unknown, so it always counts as in scope.
      scoped += malformed.length;
      for (const { line, raw, message } of malformed)
        quarantine(line, 'MALFORMED_ROW', message, { raw });
      for (const row of rows) {
        if (!inScope(row)) continue;
        scoped += 1;
        try {
          const outcome = handle(row, { source_file_id: fileId, source_row: row.line });
          if (outcome) filtered[outcome.filtered] = (filtered[outcome.filtered] ?? 0) + 1;
        } catch (error) {
          if (!(error instanceof RowRejected)) throw error;
          quarantine(row.line, error.reason, error.message, row.toObject());
        }
      }
      await inserter.flushIfLarge();
    }
    inserter.add('source_reconciliation', {
      source_file_id: fileId,
      rows_read: read,
      rows_in_scope: scoped,
      rows_filtered: filtered,
    });
    log(`${name}: ${String(read)} rows read, ${String(scoped)} in scope`);
  }

  const inState = (row: Row) => row.get('StateCode') === slice.state;
  const marketFilter = (row: Row): Outcome => {
    if (row.get('MarketCoverage') !== 'Individual') return { filtered: 'NOT_INDIVIDUAL_MARKET' };
    if (row.get('DentalOnlyPlan') !== 'No') return { filtered: 'DENTAL_ONLY' };
    return undefined;
  };

  const countyKey = (row: Row) => [`county\n${row.get('CountyFips')}`];
  const variantKey = (row: Row) => [`variant\n${row.get('PlanId')}`];
  const rateKey = (row: Row) => [
    ['rate', ...['PlanId', 'RatingAreaId', 'Age', 'RateEffectiveDate'].map((c) => row.get(c))].join(
      '\n',
    ),
  ];
  const benefitKey = (row: Row) => [
    ['benefit', row.get('PlanId'), row.get('BenefitName')].join('\n'),
  ];
  const coveredCounties = (row: Row) =>
    row.get('CoverEntireState') === 'Yes' ? slice.counties : [row.get('County')];
  const serviceKeys = (row: Row) =>
    coveredCounties(row).map((fips) =>
      ['service', row.get('IssuerId'), row.get('ServiceAreaId'), fips].join('\n'),
    );
  const inMarket = (row: Row) => inState(row) && !marketFilter(row);

  await findConflicts('ratingAreas', () => true, countyKey);
  await findConflicts('planAttributes', inMarket, variantKey);
  await findConflicts('serviceAreas', inMarket, serviceKeys);
  await findConflicts('rates', inState, rateKey);
  await findConflicts('benefits', inState, benefitKey);

  await each(
    'ratingAreas',
    () => true,
    (row, lineage) => {
      const fips = row.get('CountyFips');
      if (!counties.has(fips)) return { filtered: 'OUTSIDE_SLICE_COUNTIES' };
      claim(countyKey(row));
      const area = Number(row.get('RatingArea'));
      sliceAreas.add(area);
      inserter.add('county_rating_area', {
        county_fips: fips,
        county_name: row.get('CountyName'),
        rating_area: area,
        ...lineage,
      });
      return undefined;
    },
  );
  const mapped = slice.counties.filter((fips) => keys.has(`county\n${fips}`));
  if (mapped.length !== counties.size) throw new Error('A slice county has no rating area');

  // Service areas are read first to decide which plans serve the slice, and written after the issuers.
  const source = sources.find((entry) => entry.name === 'serviceAreas');
  for await (const { rows } of readCsv(source?.path ?? '')) {
    for (const row of rows) {
      if (!inState(row) || marketFilter(row)) continue;
      const statewide = row.get('CoverEntireState') === 'Yes';
      if (!statewide && !counties.has(row.get('County'))) continue;
      const key = `${row.get('IssuerId')}/${row.get('ServiceAreaId')}`;
      serviceAreas.set(key, [...(serviceAreas.get(key) ?? []), { row, statewide }]);
    }
  }

  await each('planAttributes', inState, (row, lineage) => {
    const planId = row.get('StandardComponentId');
    const outsideMarket = marketFilter(row);
    const filter =
      outsideMarket ??
      (serviceAreas.has(`${row.get('IssuerId')}/${row.get('ServiceAreaId')}`)
        ? undefined
        : { filtered: 'OUTSIDE_SLICE_COUNTIES' });
    if (filter) {
      if (!plans.has(planId)) plans.set(planId, filter);
      return filter;
    }
    const variantId = row.get('PlanId');
    try {
      const issuer = issuerRow(row);
      const plan = planRow(row);
      const { variant, limits, modifier } = variantRows(row);
      claim(variantKey(row));
      const fields = JSON.stringify(plan);
      const known = planFields.get(planId);
      if (known !== undefined && known !== fields) {
        throw new RowRejected(
          'PLAN_FIELDS_CONFLICT',
          `${variantId} differs from an earlier row of the plan`,
        );
      }
      if (!issuers.has(row.get('IssuerId'))) {
        issuers.add(row.get('IssuerId'));
        inserter.add('issuer', { ...issuer, ...lineage });
      }
      if (known === undefined) {
        planFields.set(planId, fields);
        inserter.add('plan', { ...plan, ...lineage });
      }
      plans.set(planId, 'loaded');
      variants.set(variantId, { tiered: variant.multiple_in_network_tiers === true });
      inserter.add('plan_variant', { ...variant, ...lineage });
      for (const limit of limits) inserter.add('plan_variant_limit', limit);
      inserter.add('plan_variant_modifier', modifier);
    } catch (error) {
      if (error instanceof RowRejected) {
        if (!plans.has(planId)) plans.set(planId, 'quarantined');
        if (!variants.has(variantId)) variants.set(variantId, 'quarantined');
      }
      throw error;
    }
    return undefined;
  });
  await inserter.flush();

  await each('serviceAreas', inState, (row, lineage) => {
    const filter = marketFilter(row);
    if (filter) return filter;
    const statewide = row.get('CoverEntireState') === 'Yes';
    const county = row.get('County');
    if (!statewide && !/^\d{5}$/.test(county))
      throw new RowRejected('INVALID_VALUE', `County: "${county}"`);
    if (!statewide && !counties.has(county)) return { filtered: 'OUTSIDE_SLICE_COUNTIES' };
    if (!issuers.has(row.get('IssuerId'))) return { filtered: 'NO_PLAN_IN_SLICE' };
    const partial = row.get('PartialCounty') === 'Yes';
    if (partial !== (row.get('ZipCodes') !== '')) {
      throw new RowRejected('INVALID_VALUE', 'PartialCounty and ZipCodes disagree');
    }
    const area = [row.get('IssuerId'), row.get('ServiceAreaId')];
    claim(serviceKeys(row));
    for (const fips of coveredCounties(row)) {
      inserter.add('county_service_area', {
        issuer_id: area[0],
        service_area_id: area[1],
        county_fips: fips,
        service_area_name: row.get('ServiceAreaName'),
        covers_entire_state: statewide,
        is_partial_county: partial,
        zip_codes: partial ? row.get('ZipCodes') : null,
        ...lineage,
      });
    }
    return undefined;
  });

  const planOutcome = (planId: string): Outcome => {
    const plan = plans.get(planId);
    if (plan === undefined) throw new RowRejected('UNKNOWN_PLAN', planId);
    if (plan === 'quarantined') throw new RowRejected('PLAN_QUARANTINED', planId);
    return plan === 'loaded' ? undefined : plan;
  };

  await each('rates', inState, (row, lineage) => {
    const filter = planOutcome(row.get('PlanId'));
    if (filter) return filter;
    if (!sliceAreas.has(ratingArea(row))) return { filtered: 'OUTSIDE_SLICE_RATING_AREAS' };
    const rates = rateRows(row);
    claim(rateKey(row));
    for (const rate of rates) inserter.add('plan_rate', { ...rate, ...lineage });
    return undefined;
  });

  await each('benefits', inState, (row, lineage) => {
    const filter = planOutcome(row.get('StandardComponentId'));
    if (filter) return filter;
    const variant = variants.get(row.get('PlanId'));
    if (variant === undefined) throw new RowRejected('UNKNOWN_PLAN', row.get('PlanId'));
    if (variant === 'quarantined') throw new RowRejected('PLAN_QUARANTINED', row.get('PlanId'));
    const { benefit, costSharing } = benefitRows(row, variant.tiered);
    claim(benefitKey(row));
    inserter.add('plan_benefit', { ...benefit, ...lineage });
    for (const entry of costSharing) inserter.add('benefit_cost_sharing', { ...entry, ...lineage });
    return undefined;
  });
  await inserter.flush();
}
