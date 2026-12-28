import { ageBands } from '@benefitiq/rules';
import readWorkbook from 'read-excel-file/node';

/** Raise this when parsing changes. A new value loads the same workbook as a new version. */
export const lcspLoaderVersion = '1';

export type Cell = string | null;
export type SheetRows = readonly (readonly Cell[])[];

export type LcspRejection =
  | 'DUPLICATE_KEY'
  | 'MALFORMED_AMOUNT'
  | 'MALFORMED_COUNTY'
  | 'MALFORMED_PLAN_ID'
  | 'MALFORMED_RATING_AREA'
  | 'MALFORMED_STATE'
  | 'MALFORMED_ZIP_CODE'
  | 'NOT_WHOLE_CENTS'
  | 'WRONG_PLAN_YEAR'
  | 'ZIP_SCOPE_CONFLICT';

/** `OTHER` covers the ZIP codes of a county that have no row of their own. */
export type ZipScope = 'ALL' | 'OTHER' | 'ONE';

export interface LcspRow {
  readonly sourceRow: number;
  readonly stateCode: string;
  readonly countyFips: string;
  readonly countyName: string;
  readonly zipScope: ZipScope;
  /** Only for the scope `ONE`. */
  readonly zipCode: string | null;
  readonly ratingArea: number;
  readonly planId: string;
  /** In the order of `ageBands`. */
  readonly monthlyCents: readonly bigint[];
}

export interface LcspTable {
  readonly planYear: number;
  readonly ratesAsOf: string;
  readonly rowsRead: number;
  readonly rows: readonly LcspRow[];
  readonly rejected: readonly {
    readonly sourceRow: number;
    readonly reason: LcspRejection;
    readonly raw: Readonly<Record<string, Cell>>;
  }[];
}

const keyColumns = [
  'Business Year',
  'State Code',
  'Rating Area Id',
  'County Name',
  'FIPS Code',
  'ZIP Code',
  'PlanID',
];
const header = [...keyColumns, ...ageBands];

/**
 * Reads an amount stored as a binary floating-point number, such as 1065.9100000000001. Text and
 * whole cents may differ by a millionth of a cent. A larger difference is refused, not rounded.
 */
export function storedCents(text: string): bigint | 'MALFORMED_AMOUNT' | 'NOT_WHOLE_CENTS' {
  const match = /^(\d{1,9})(?:\.(\d{1,17}))?$/.exec(text);
  if (!match) return 'MALFORMED_AMOUNT';
  const [, whole = '', fraction = ''] = match;
  const scale = 10n ** 15n;
  const value = BigInt(whole + fraction.padEnd(17, '0'));
  const cents = (value + scale / 2n) / scale;
  const difference = value - cents * scale;
  if ((difference < 0n ? -difference : difference) > scale / 1_000_000n) return 'NOT_WHOLE_CENTS';
  return cents > 0n ? cents : 'MALFORMED_AMOUNT';
}

function readRow(
  cells: readonly Cell[],
  sourceRow: number,
  planYear: number,
): LcspRow | LcspRejection {
  const [year, state, area, county, fips, zip, planId, ...premiums] = cells.map((cell) =>
    (cell ?? '').trim(),
  );
  if (year !== String(planYear)) return 'WRONG_PLAN_YEAR';
  if (!/^[A-Z]{2}$/.test(state ?? '')) return 'MALFORMED_STATE';
  const ratingArea = /^Rating Area ([1-9]\d{0,2})$/.exec(area ?? '')?.[1];
  if (ratingArea === undefined) return 'MALFORMED_RATING_AREA';
  // The sheet stores codes as numbers, so a leading zero is lost.
  if (!county || !/^\d{4,5}$/.test(fips ?? '')) return 'MALFORMED_COUNTY';
  // The workbook writes "All ZIP Codes" and "All Zip Codes" for the same thing.
  const zipScope = /^all zip codes$/i.test(zip ?? '')
    ? 'ALL'
    : /^all other zip codes$/i.test(zip ?? '')
      ? 'OTHER'
      : 'ONE';
  if (zipScope === 'ONE' && !/^\d{3,5}$/.test(zip ?? '')) return 'MALFORMED_ZIP_CODE';
  if (!/^\d{5}[A-Z]{2}\d{7}$/.test(planId ?? '') || planId?.slice(5, 7) !== state)
    return 'MALFORMED_PLAN_ID';
  const monthlyCents: bigint[] = [];
  for (const text of premiums) {
    const amount = storedCents(text);
    if (typeof amount === 'string') return amount;
    monthlyCents.push(amount);
  }
  return {
    sourceRow,
    stateCode: state ?? '',
    countyFips: (fips ?? '').padStart(5, '0'),
    countyName: county,
    zipScope,
    zipCode: zipScope === 'ONE' ? (zip ?? '').padStart(5, '0') : null,
    ratingArea: Number(ratingArea),
    planId: planId ?? '',
    monthlyCents,
  };
}

/** Checks the sheets against each other and turns the data sheet into rows. */
export function parseLcspSheets(sheets: ReadonlyMap<string, SheetRows>): LcspTable {
  const sheet = (name: string): SheetRows => {
    const rows = sheets.get(name);
    if (!rows) throw new Error(`The workbook has no sheet ${name}`);
    return rows;
  };
  const title = sheet('Look-up')
    .flat()
    .map((cell) =>
      /^Plan Year (\d{4}) Rating Dates as of: (\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell ?? ''),
    )
    .find((match) => match !== null);
  if (!title) throw new Error('The workbook does not state its plan year and rating date');
  const [, year = '', month = '', day = '', ratesYear = ''] = title;
  const planYear = Number(year);

  const data = sheet('HRA_States');
  // The look-up form reads a hidden copy. A difference would make one of the two wrong.
  if (JSON.stringify(data) !== JSON.stringify(sheet('States')))
    throw new Error('The sheets HRA_States and States differ');
  const [found = [], ...body] = data;
  if (found.length !== header.length || header.some((name, index) => found[index] !== name))
    throw new Error('The columns of HRA_States have changed');
  if (body.length === 0) throw new Error('HRA_States has no rows');

  const rows: LcspRow[] = [];
  const rejected: LcspTable['rejected'][number][] = [];
  const parsed = body.map((cells, index) => ({
    cells,
    sourceRow: index + 2,
    row: readRow(cells, index + 2, planYear),
  }));
  const keyOf = (row: LcspRow) => `${row.countyFips} ${row.zipCode ?? ''}`;
  const uses = new Map<string, number>();
  const countiesByZip = new Set<string>();
  for (const { row } of parsed)
    if (typeof row !== 'string') {
      uses.set(keyOf(row), (uses.get(keyOf(row)) ?? 0) + 1);
      if (row.zipScope === 'ONE') countiesByZip.add(row.countyFips);
    }
  const refuse = (row: LcspRow): LcspRejection | null => {
    if ((uses.get(keyOf(row)) ?? 0) > 1) return 'DUPLICATE_KEY';
    const splitByZip = countiesByZip.has(row.countyFips);
    const conflict = row.zipScope === 'ALL' ? splitByZip : row.zipScope === 'OTHER' && !splitByZip;
    return conflict ? 'ZIP_SCOPE_CONFLICT' : null;
  };
  for (const { cells, sourceRow, row } of parsed) {
    const reason = typeof row === 'string' ? row : refuse(row);
    if (reason === null && typeof row !== 'string') rows.push(row);
    else if (reason !== null)
      rejected.push({
        sourceRow,
        reason,
        raw: Object.fromEntries(header.map((name, column) => [name, cells[column] ?? null])),
      });
  }
  return {
    planYear,
    ratesAsOf: `${ratesYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
    rowsRead: body.length,
    rows,
    rejected,
  };
}

/** Reads cell values only. Macros and formulas in the workbook are never evaluated. */
export async function readLcspWorkbook(path: string): Promise<LcspTable> {
  const sheets = await readWorkbook(path, {
    // Keeps the stored digits, so no amount passes through a floating-point number.
    parseNumber: (text) => text,
    worker: false,
  });
  return parseLcspSheets(
    new Map(
      sheets.map(({ sheet, data }) => [
        sheet,
        data.map((row) => row.map((cell) => (cell === null ? null : String(cell)))),
      ]),
    ),
  );
}
