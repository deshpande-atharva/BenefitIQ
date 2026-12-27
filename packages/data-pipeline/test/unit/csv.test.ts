import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readCsv } from '../../src/csv.ts';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'benefitiq-csv-'));
});
afterAll(async () => {
  await rm(directory, { recursive: true });
});

async function read(text: string, batchSize?: number) {
  const path = join(directory, 'file.csv');
  await writeFile(path, text);
  const batches = [];
  for await (const batch of readCsv(path, batchSize)) batches.push(batch);
  return {
    batches: batches.length,
    rows: batches.flatMap((batch) => batch.rows.map((row) => [row.line, ...row.values])),
    malformed: batches.flatMap((batch) => batch.malformed.map(({ line, raw }) => [line, raw])),
  };
}

it('reads a byte-order mark, quoted commas and line breaks, and reports physical lines', async () => {
  const { rows } = await read('\uFEFFA,B\r\n"x, y","two\nlines"\r\n1,2\r\n');
  expect(rows).toEqual([
    [3, 'x, y', 'two\nlines'],
    [4, '1', '2'],
  ]);
});

it('separates rows with the wrong number of columns', async () => {
  const { rows, malformed } = await read('A,B\n1\n1,2\n1,2,3\n');
  expect(rows).toEqual([[3, '1', '2']]);
  expect(malformed).toEqual([
    [2, '1'],
    [4, '1,2,3'],
  ]);
});

it('separates rows with stray quotes and keeps the rows after them', async () => {
  const { rows, malformed } = await read('A,B\n1,2\n"x"y,2\n3,4\nx"y,2\n"say ""hi""",6\n');
  expect(rows).toEqual([
    [2, '1', '2'],
    [4, '3', '4'],
    [6, 'say "hi"', '6'],
  ]);
  expect(malformed).toEqual([
    [3, '"x"y,2'],
    [5, 'x"y,2'],
  ]);
});

it('fails the whole file when a quote never closes', async () => {
  await expect(read('A,B\n1,2\n"x,2\n3,4\n')).rejects.toThrow('Quote Not Closed');
  await expect(read(`A,B\n"x,2\n${'3,4\n'.repeat(300_000)}`)).rejects.toThrow('Max Record Size');
});

it('returns rows in batches', async () => {
  const { batches, rows } = await read('A\n1\n2\n3\n', 2);
  expect(batches).toBe(2);
  expect(rows).toHaveLength(3);
});

it('fails on an empty file, duplicate columns and a missing file', async () => {
  await expect(read('')).rejects.toThrow('empty');
  await expect(read('A,A\n1,2\n')).rejects.toThrow('duplicate columns');
  await expect(readCsv(join(directory, 'missing.csv')).next()).rejects.toThrow('ENOENT');
});
