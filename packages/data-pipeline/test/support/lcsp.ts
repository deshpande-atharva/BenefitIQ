import { ageBands } from '@benefitiq/rules';
import type { SheetRows } from '../../src/lcsp-workbook.ts';
import { zipFiles } from './zip.ts';

export const lcspHeader = [
  'Business Year',
  'State Code',
  'Rating Area Id',
  'County Name',
  'FIPS Code',
  'ZIP Code',
  'PlanID',
  ...ageBands,
];

/** An invented row. The premium is `base` at the lowest band and rises by one dollar a band. */
export const lcspRow = (
  county: string,
  zip: string,
  base = 100,
  extra: Readonly<Record<string, string>> = {},
): string[] => {
  const values: Record<string, string> = {
    'Business Year': '2027',
    'State Code': 'ZZ',
    'Rating Area Id': 'Rating Area 1',
    'County Name': 'Example',
    'FIPS Code': county,
    'ZIP Code': zip,
    PlanID: '90001ZZ0010001',
    ...Object.fromEntries(ageBands.map((band, index) => [band, `${String(base + index)}.5`])),
    ...extra,
  };
  return lcspHeader.map((name) => values[name] ?? '');
};

export function lcspSheets(
  rows: readonly (readonly string[])[],
  title = 'Plan Year 2027 Rating Dates as of: 10/5/2026',
): Map<string, SheetRows> {
  const data = [lcspHeader, ...rows];
  return new Map<string, SheetRows>([
    ['Look-up', [[null, title]]],
    ['HRA_States', data],
    ['States', data],
  ]);
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Writes the sheets as a minimal workbook, with numbers stored as numbers. */
export function lcspWorkbook(sheets: ReadonlyMap<string, SheetRows>): Buffer {
  const names = [...sheets.keys()];
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packaged = 'http://schemas.openxmlformats.org/package/2006';
  const column = (index: number): string =>
    (index >= 26 ? column(Math.floor(index / 26) - 1) : '') +
    String.fromCharCode(65 + (index % 26));
  const cell = (value: string | null, place: string) =>
    value === null
      ? ''
      : /^\d+(\.\d+)?$/.test(value)
        ? `<c r="${place}"><v>${value}</v></c>`
        : `<c r="${place}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
  return zipFiles({
    '[Content_Types].xml': `<Types xmlns="${packaged}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packaged}/relationships"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${relationships}"><sheets>${names.map((name, index) => `<sheet name="${name}" sheetId="${String(index + 1)}" r:id="rId${String(index + 1)}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packaged}/relationships">${names.map((_, index) => `<Relationship Id="rId${String(index + 1)}" Type="${relationships}/worksheet" Target="worksheets/sheet${String(index + 1)}.xml"/>`).join('')}</Relationships>`,
    ...Object.fromEntries(
      names.map((name, index) => [
        `xl/worksheets/sheet${String(index + 1)}.xml`,
        `<worksheet xmlns="${main}"><sheetData>${(sheets.get(name) ?? []).map((row, place) => `<row r="${String(place + 1)}">${row.map((value, spot) => cell(value, `${column(spot)}${String(place + 1)}`)).join('')}</row>`).join('')}</sheetData></worksheet>`,
      ]),
    ),
  });
}
