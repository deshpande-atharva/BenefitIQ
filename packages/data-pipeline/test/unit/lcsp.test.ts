import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cents, type PlanSnapshot, type PlanVariant } from '@benefitiq/rules';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fetchLcspTables, lcspFiles } from '../../src/lcsp-acquire.ts';
import { compareLcsp, renderLcspReport } from '../../src/lcsp-comparison.ts';
import { parseLcspSheets, readLcspWorkbook, storedCents } from '../../src/lcsp-workbook.ts';
import { lcspHeader, lcspRow, lcspSheets, lcspWorkbook } from '../support/lcsp.ts';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'benefitiq-lcsp-'));
});
afterEach(async () => {
  await rm(directory, { recursive: true });
});

describe('stored amounts', () => {
  it.each([
    ['383.76', 38376n],
    ['641.1', 64110n],
    ['300', 30000n],
    ['1065.9100000000001', 106591n],
    ['765.33999999999992', 76534n],
    ['100.125', 'NOT_WHOLE_CENTS'],
    ['100.0001', 'NOT_WHOLE_CENTS'],
    ['0', 'MALFORMED_AMOUNT'],
    ['-5', 'MALFORMED_AMOUNT'],
    ['1e3', 'MALFORMED_AMOUNT'],
    ['', 'MALFORMED_AMOUNT'],
  ])('reads %s as %s', (text, expected) => {
    expect(storedCents(text)).toBe(expected);
  });
});

describe('the look-up workbook', () => {
  it('reads the year, the rating date and every row through the spreadsheet format', async () => {
    const path = join(directory, 'table.xlsm');
    await writeFile(
      path,
      lcspWorkbook(
        lcspSheets([lcspRow('9001', 'All ZIP Codes', 100, { '15': '1065.9100000000001' })]),
      ),
    );
    const table = await readLcspWorkbook(path);
    expect(table).toMatchObject({
      planYear: 2027,
      ratesAsOf: '2026-10-05',
      rowsRead: 1,
      rejected: [],
    });
    expect(table.rows[0]).toMatchObject({
      sourceRow: 2,
      countyFips: '09001',
      zipScope: 'ALL',
      zipCode: null,
      ratingArea: 1,
    });
    expect(table.rows[0]?.monthlyCents.slice(0, 3)).toEqual([10050n, 106591n, 10250n]);
    expect(table.rows[0]?.monthlyCents).toHaveLength(51);
  });

  it('tells every ZIP code, one ZIP code and the remaining ones apart', () => {
    const { rows, rejected } = parseLcspSheets(
      lcspSheets([
        lcspRow('99001', 'All Zip Codes'),
        lcspRow('99003', '1234'),
        lcspRow('99003', 'All Other ZIP Codes'),
      ]),
    );
    expect(rejected).toEqual([]);
    expect(rows.map(({ zipScope, zipCode }) => [zipScope, zipCode])).toEqual([
      ['ALL', null],
      ['ONE', '01234'],
      ['OTHER', null],
    ]);
  });

  it.each([
    ['WRONG_PLAN_YEAR', { 'Business Year': '2026' }],
    ['MALFORMED_STATE', { 'State Code': 'Zz' }],
    ['MALFORMED_RATING_AREA', { 'Rating Area Id': 'Area 1' }],
    ['MALFORMED_COUNTY', { 'FIPS Code': '12' }],
    ['MALFORMED_COUNTY', { 'County Name': ' ' }],
    ['MALFORMED_ZIP_CODE', { 'ZIP Code': 'Some ZIP Codes' }],
    ['MALFORMED_PLAN_ID', { PlanID: '90001YY0010001' }],
    ['MALFORMED_AMOUNT', { '40': 'n/a' }],
    ['NOT_WHOLE_CENTS', { '40': '10.005' }],
    ['ZIP_SCOPE_CONFLICT', { 'ZIP Code': 'All Other ZIP Codes' }],
  ])('quarantines a row as %s with its number and content', (reason, extra) => {
    const { rows, rejected, rowsRead } = parseLcspSheets(
      lcspSheets([
        lcspRow('99001', 'All ZIP Codes'),
        lcspRow('99003', 'All ZIP Codes', 100, extra),
      ]),
    );
    expect(rows.map((row) => row.countyFips)).toEqual(['99001']);
    expect(rejected).toMatchObject([{ sourceRow: 3, reason, raw: extra }]);
    expect(rowsRead).toBe(2);
  });

  it('quarantines both rows of a repeated location and a whole-county row beside a ZIP code', () => {
    const reasons = parseLcspSheets(
      lcspSheets([
        lcspRow('99001', 'All ZIP Codes'),
        lcspRow('99001', 'All ZIP Codes', 200),
        lcspRow('99003', 'All ZIP Codes'),
        lcspRow('99003', '99999'),
      ]),
    ).rejected.map(({ sourceRow, reason }) => [sourceRow, reason]);
    expect(reasons).toEqual([
      [2, 'DUPLICATE_KEY'],
      [3, 'DUPLICATE_KEY'],
      [4, 'ZIP_SCOPE_CONFLICT'],
    ]);
  });

  it('refuses a workbook whose structure changed', () => {
    const row = lcspRow('99001', 'All ZIP Codes');
    const parse = (change: (sheets: ReturnType<typeof lcspSheets>) => void) => () => {
      const sheets = lcspSheets([row]);
      change(sheets);
      return parseLcspSheets(sheets);
    };
    expect(parse((sheets) => sheets.delete('States'))).toThrow('no sheet States');
    expect(parse((sheets) => sheets.set('States', [lcspHeader]))).toThrow('differ');
    expect(parse((sheets) => sheets.set('Look-up', [['Plan Year 2027']]))).toThrow('rating date');
    expect(() => parseLcspSheets(lcspSheets([]))).toThrow('no rows');
    const renamed = [['Year', ...lcspHeader.slice(1)], row];
    expect(parse((sheets) => sheets.set('States', renamed).set('HRA_States', renamed))).toThrow(
      'columns',
    );
  });
});

describe('fetching the look-up tables', () => {
  const body = (text: string) => Buffer.from(text);
  function server(state: { content: string; etag: string; length?: string }) {
    const calls: string[] = [];
    const respond = ((_url: string, init?: RequestInit) => {
      calls.push(init?.method ?? 'GET');
      const headers: Record<string, string> = {
        etag: state.etag,
        'last-modified': 'Fri, 30 Oct 2026 12:00:00 GMT',
        'content-length': state.length ?? String(body(state.content).length),
      };
      return Promise.resolve(
        new Response(init?.method === 'HEAD' ? null : body(state.content), { headers }),
      );
    }) as typeof fetch;
    return { calls, fetch: respond };
  }

  it('records each file, skips unchanged ones and reports a changed one', async () => {
    const lines: string[] = [];
    const run = (source: ReturnType<typeof server>) =>
      fetchLcspTables({ directory, fetch: source.fetch, log: (line) => lines.push(line) });
    const first = await run(server({ content: 'one', etag: 'a' }));
    expect(first.files.map((file) => file.planYear)).toEqual(
      lcspFiles.map((file) => file.planYear),
    );
    expect(first.files[0]?.sha256).toBe(createHash('sha256').update('one').digest('hex'));
    expect(await readFile(join(directory, lcspFiles[0].fileName), 'utf8')).toBe('one');

    const same = server({ content: 'one', etag: 'a' });
    expect(await run(same)).toEqual(first);
    expect(same.calls).toEqual(['HEAD', 'HEAD']);

    await run(server({ content: 'two', etag: 'b' }));
    expect(lines.filter((line) => line.includes('CHANGED upstream'))).toHaveLength(2);
  });

  it('keeps no file whose length is wrong', async () => {
    const source = server({ content: 'one', etag: 'a', length: '999' });
    await expect(fetchLcspTables({ directory, fetch: source.fetch })).rejects.toThrow('3 of 999');
    await expect(readFile(join(directory, lcspFiles[0].fileName))).rejects.toThrow('ENOENT');
  });
});

describe('comparing derived and official premiums', () => {
  const silver = (planId: string, young: bigint, old: bigint): PlanVariant => ({
    variantId: `${planId}-01`,
    planId,
    issuerId: '90001',
    name: planId,
    metalLevel: 'Silver',
    csrVariation: 'Standard Silver On Exchange Plan',
    partialCounty: false,
    deductiblesIntegrated: true,
    moopIntegrated: true,
    limits: [],
    benefits: {},
    modifiers: null,
    rates: [
      '0-14',
      ...Array.from({ length: 49 }, (_, index) => String(index + 15)),
      '64 and over',
    ].map((ageBand) => ({
      ageBand,
      tobacco: false,
      effectiveOn: '2027-01-01',
      expiresOn: '2027-12-31',
      cents: cents(ageBand === '64 and over' ? old : young),
    })),
  });
  const snapshot: PlanSnapshot = {
    datasetVersionId: '7',
    planYear: 2027,
    stateCode: 'ZZ',
    countyFips: '99001',
    ratingArea: 1,
    variants: [silver('90001ZZ0010001', 100n, 900n), silver('90001ZZ0010002', 200n, 800n)],
  };
  const table = (old: bigint) => ({
    versionId: '1',
    planYear: 2027,
    ratesAsOf: '2026-10-05',
    publishedOn: '2026-10-30',
    contentSha256: 'c'.repeat(64),
    rows: [
      {
        countyFips: '99001',
        zipScope: 'ALL' as const,
        zipCode: null,
        ratingArea: 1,
        planId: '90001ZZ0010001',
        monthly: Array.from({ length: 51 }, (_, index) => cents(index === 50 ? old : 100n)),
      },
    ],
  });

  it('explains a difference only when the named cause gives the official premium', () => {
    const explained = compareLcsp(snapshot, [table(900n)]);
    expect(explained.filter((item) => item.result === 'EQUAL')).toHaveLength(50);
    expect(explained.at(-1)).toMatchObject({
      result: 'DIFFERENT_EXPLAINED',
      cause: 'PLAN_CHOSEN_AT_LOWEST_AGE_BAND',
    });
    expect(compareLcsp(snapshot, [table(850n)]).at(-1)).toMatchObject({
      result: 'DIFFERENT_UNEXPLAINED',
      cause: null,
    });
    expect(compareLcsp(snapshot, [])[0]?.result).toBe('DIFFERENT_UNEXPLAINED');
  });

  it('lists every difference in the report', () => {
    const report = renderLcspReport(compareLcsp(snapshot, [table(900n)]), '7', 2027);
    expect(report).toContain('| 99001 | 50 | 1 | 0 | 50 |');
    expect(report).toContain('| 99001 | 64 and over | $8.00 | $9.00 | DIFFERENT_EXPLAINED');
  });
});
