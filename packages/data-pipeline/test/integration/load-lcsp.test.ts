import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createImporterPool,
  createKysely,
  createOwnerPool,
  createPool,
  loadImporterConfig,
  loadMigrationConfig,
  migrateToLatest,
  readLcspTables,
} from '@benefitiq/database';
import { startDatabase } from '@benefitiq/database/testing';
import { officialLcsp } from '@benefitiq/rules';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LcspFile } from '../../src/lcsp-acquire.ts';
import { loadLcspTable, type LcspLoadResult } from '../../src/lcsp-load.ts';
import { lcspRow, lcspSheets, lcspWorkbook } from '../support/lcsp.ts';

let database: Awaited<ReturnType<typeof startDatabase>>;
let owner: Pool;
let importer: Pool;
let app: Pool;
let directory: string;
let published: LcspLoadResult;

const original = [
  lcspRow('99001', 'All ZIP Codes', 300),
  lcspRow('99003', '99999', 200),
  lcspRow('99003', 'All Other ZIP Codes', 250),
  lcspRow('99005', 'All ZIP Codes', 100, { '40': 'n/a' }),
];

async function write(rows: readonly string[][], extra: Partial<LcspFile> = {}): Promise<LcspFile> {
  const content = lcspWorkbook(lcspSheets(rows));
  const sha256 = createHash('sha256').update(content).digest('hex');
  const fileName = `${sha256}.xlsm`;
  await writeFile(join(directory, fileName), content);
  return {
    planYear: 2027,
    fileName,
    sourceUrl: 'https://example.com/table.xlsm',
    finalUrl: 'https://example.com/table.xlsm',
    bytes: content.length,
    sha256,
    etag: null,
    lastModified: 'Fri, 30 Oct 2026 12:00:00 GMT',
    retrievedAt: '2026-12-28T00:00:00.000Z',
    ...extra,
  };
}

const load = async (rows: readonly string[][], extra: Partial<LcspFile> = {}) =>
  loadLcspTable({ pool: importer, directory, file: await write(rows, extra) });

const versions = async () =>
  (
    await owner.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM plan.lcsp_table_version',
    )
  ).rows[0]?.count;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'benefitiq-lcsp-'));
  database = await startDatabase();
  const config = loadMigrationConfig(database.env);
  owner = createOwnerPool(config);
  importer = createImporterPool(loadImporterConfig(database.env));
  app = createPool(config, { user: 'benefitiq_app', password: database.env.DB_APP_PASSWORD });
  await migrateToLatest(createKysely(owner));
  published = await load(original);
});

afterAll(async () => {
  await Promise.all([owner.end(), importer.end(), app.end()]);
  await database.stop();
  await rm(directory, { recursive: true });
});

describe('loading a look-up table', () => {
  it('publishes the rows that can be read and quarantines the rest', async () => {
    expect(published).toMatchObject({
      status: 'PUBLISHED',
      planYear: 2027,
      reconciliation: { rows_read: 4, loaded: 3, quarantined: 1, difference: 0 },
    });
    const { rows } = await owner.query(
      `SELECT source_row, reason, raw_row->>'40' AS amount FROM plan.lcsp_quarantine_row`,
    );
    expect(rows).toEqual([{ source_row: '5', reason: 'MALFORMED_AMOUNT', amount: 'n/a' }]);
  });

  it('gives the runtime role the premium for a year, a location and an age', async () => {
    const tables = await readLcspTables(createKysely(app), ['99001', '99003']);
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({
      versionId: published.versionId,
      planYear: 2027,
      ratesAsOf: '2026-10-05',
      publishedOn: '2026-10-30',
    });
    const look = (countyFips: string, zipCode: string | null, age: number) =>
      officialLcsp(tables, 2027, '2027-01-01', { countyFips, zipCode }, age);
    // The invented premium rises by one dollar for each of the 26 bands up to age 40.
    expect(look('99001', null, 40)).toMatchObject({ monthly: 32650n, ratingArea: 1 });
    expect(look('99003', '99999', 0)).toMatchObject({ monthly: 20050n });
    expect(look('99003', '99998', 0)).toMatchObject({ monthly: 25050n });
    expect(look('99003', null, 0)).toEqual({ state: 'UNKNOWN', reason: 'LCSP_ZIP_CODE_NEEDED' });
    expect(look('99005', null, 40)).toEqual({
      state: 'UNKNOWN',
      reason: 'LCSP_LOCATION_NOT_IN_TABLE',
    });
  });

  it('reports the same workbook as unchanged and a corrected one as a new version', async () => {
    const before = await versions();
    expect(await load(original)).toMatchObject({
      status: 'UNCHANGED',
      versionId: published.versionId,
    });
    expect(await versions()).toBe(before);
    const corrected = await load([lcspRow('99001', 'All ZIP Codes', 310)], {
      lastModified: 'Tue, 02 Feb 2027 12:00:00 GMT',
    });
    expect(corrected.status).toBe('PUBLISHED');
    const tables = await readLcspTables(createKysely(app), ['99001']);
    expect(tables.map((table) => [table.publishedOn, table.rows[0]?.monthly[0]])).toEqual([
      ['2026-10-30', 30050n],
      ['2027-02-02', 31050n],
    ]);
  });

  it('leaves nothing behind when a load fails', async () => {
    const before = await versions();
    await expect(load([lcspRow('99001', 'nowhere')])).rejects.toThrow('does not reconcile');
    await expect(load([lcspRow('99001', 'All ZIP Codes', 5)], { planYear: 2026 })).rejects.toThrow(
      'plan year 2027',
    );
    await expect(load([lcspRow('99001', 'All ZIP Codes', 6)], { bytes: 1 })).rejects.toThrow(
      'manifest',
    );
    expect(await versions()).toBe(before);
  });
});

describe('a published look-up table', () => {
  it.each([
    'UPDATE plan.lcsp_premium SET county_name = county_name',
    'DELETE FROM plan.lcsp_premium',
    'DELETE FROM plan.lcsp_quarantine_row',
    'TRUNCATE plan.lcsp_premium',
    'TRUNCATE plan.lcsp_table_version CASCADE',
    `UPDATE plan.lcsp_table_version SET status = 'DRAFT'`,
    'UPDATE plan.lcsp_table_version SET plan_year = 2028',
    'DELETE FROM plan.lcsp_table_version',
    `INSERT INTO plan.lcsp_quarantine_row (lcsp_table_version_id, source_row, reason, raw_row)
     SELECT id, 99, 'X', '{}' FROM plan.lcsp_table_version`,
  ])('cannot be changed by its owner: %s', async (sql) => {
    await expect(owner.query(sql)).rejects.toMatchObject({ code: 'BQ001' });
  });

  it('is hidden from the runtime role while it is a draft', async () => {
    await owner.query(
      `INSERT INTO plan.lcsp_table_version
         (source_file_id, loader_version, plan_year, rates_as_of, source_published_on, rows_read)
       SELECT id, 'draft', 2030, '2029-10-05', '2029-10-30', 1 FROM plan.data_source_file LIMIT 1`,
    );
    const { rows } = await app.query(
      'SELECT plan_year FROM plan.published_lcsp_table_version WHERE plan_year = 2030',
    );
    expect(rows).toEqual([]);
  });

  it.each([
    'UPDATE plan.lcsp_premium SET county_name = county_name',
    'DELETE FROM plan.lcsp_premium',
    'UPDATE plan.lcsp_table_version SET plan_year = plan_year',
    'ALTER TABLE plan.lcsp_premium DISABLE TRIGGER ALL',
    'TRUNCATE plan.lcsp_premium',
  ])('denies the importer: %s', async (sql) => {
    await expect(importer.query(sql)).rejects.toMatchObject({ code: '42501' });
  });

  it.each([
    'SELECT * FROM plan.lcsp_table_version',
    'SELECT * FROM plan.lcsp_premium',
    'SELECT * FROM plan.lcsp_quarantine_row',
    'DELETE FROM plan.published_lcsp_premium',
    `UPDATE plan.published_lcsp_premium SET county_name = 'x'`,
  ])('denies the runtime role: %s', async (sql) => {
    await expect(app.query(sql)).rejects.toMatchObject({ code: '42501' });
  });
});
