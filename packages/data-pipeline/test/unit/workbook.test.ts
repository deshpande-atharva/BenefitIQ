import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readSheets } from '../../src/workbook.ts';
import { zipFiles } from '../support/zip.ts';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'benefitiq-workbook-'));
});
afterEach(async () => {
  await rm(directory, { recursive: true });
});

async function read(sheet: string, strings?: string, names = ['Data']) {
  const path = join(directory, 'book.xlsx');
  await writeFile(
    path,
    zipFiles({
      'xl/workbook.xml':
        '<workbook xmlns:r="r"><sheets><sheet name="Data" sheetId="1" r:id="rId7"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="rId7" Target="worksheets/one.xml"/><Relationship Id="rId8" Target="/xl/worksheets/gone.xml"/></Relationships>',
      'xl/worksheets/one.xml': sheet,
      ...(strings === undefined ? {} : { 'xl/sharedStrings.xml': strings }),
    }),
  );
  return readSheets(path, names);
}

const data = (rows: string) =>
  `<x:worksheet><x:sheetData>${rows}</x:sheetData><x:drawing><x:row>0</x:row></x:drawing></x:worksheet>`;

it('reads each kind of cell as the text that is stored', async () => {
  const sheets = await read(
    data(
      '<x:row r="1"><x:c r="A1" t="s"><x:v>1</x:v></x:c><x:c r="C1"><x:v>1065.9100000000001</x:v></x:c></x:row>' +
        '<x:row r="3"><x:c r="B3" t="str"><x:f>1+1</x:f><x:v>two</x:v></x:c><x:c r="AA3" t="b"><x:v>1</x:v></x:c></x:row>' +
        '<x:row r="4"><x:c r="A4" s="2"/><x:c r="B4" t="inlineStr"><x:is><x:t></x:t></x:is></x:c></x:row>',
    ),
    '<sst><si><t>first</t></si><si><r><t>R &amp; </t></r><r><t>D</t></r><rPh><t>guide</t></rPh></si></sst>',
  );
  const rows = sheets.get('Data') ?? [];
  expect(rows).toHaveLength(3);
  expect(rows.every((row) => row.length === 27)).toBe(true);
  expect(rows[0]?.slice(0, 3)).toEqual(['R & D', null, '1065.9100000000001']);
  expect(rows[1]?.every((cell) => cell === null)).toBe(true);
  expect([rows[2]?.[1], rows[2]?.[26]]).toEqual(['two', '1']);
});

it('drops empty rows at the end and leaves out sheets that do not exist', async () => {
  const sheets = await read(
    data('<x:row r="1"><x:c r="A1"><x:v>1</x:v></x:c></x:row><x:row r="9"/>'),
    undefined,
    ['Data', 'Missing'],
  );
  expect([...sheets]).toEqual([['Data', [['1']]]]);
});

it.each([
  [
    'a string that is not there',
    data('<x:row r="1"><x:c r="A1" t="s"><x:v>5</x:v></x:c></x:row>'),
    'missing string',
  ],
  ['a cell without a place', data('<x:row r="1"><x:c><x:v>5</x:v></x:c></x:row>'), 'a cell at ""'],
  ['rows out of order', data('<x:row r="2"/><x:row r="2"/>'), 'row out of order'],
  ['broken markup', '<worksheet><sheetData></worksheet>', 'Unexpected close tag'],
  ['an entity of its own', '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>', 'Invalid character entity'],
])('refuses %s', async (_name, sheet, message) => {
  await expect(read(sheet)).rejects.toThrow(message);
});

it('refuses a workbook that lacks a sheet it lists, and a part that is too large', async () => {
  await expect(read(data(''), undefined, ['Other'])).rejects.toThrow(
    'no part xl/worksheets/gone.xml',
  );
  await expect(read(' '.repeat(65 * 1024 * 1024))).rejects.toThrow('too large');
});
