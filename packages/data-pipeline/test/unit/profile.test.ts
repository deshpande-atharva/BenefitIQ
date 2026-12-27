import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDataPaths } from '../../src/config.ts';
import { compareColumns, normalizePattern, profileFile } from '../../src/profile.ts';

it('compares columns with the data dictionary', () => {
  expect(compareColumns(['A', 'outOfNet', 'New'], ['A', 'OutofNet', 'Gone'])).toEqual({
    missing: ['Gone'],
    extra: ['New'],
    renamed: [{ documented: 'OutofNet', actual: 'outOfNet' }],
  });
});

it.each([
  ['$1,250.00 Copay per Day', '$N Copay per Day'],
  ['0.00%', '0%'],
  ['50.00% Coinsurance after deductible', 'N% Coinsurance after deductible'],
  ['', '(blank)'],
  ['No Charge', 'No Charge'],
])('normalizes %j to %j', (text, pattern) => {
  expect(normalizePattern(text)).toBe(pattern);
});

it('profiles a file from its rows', async () => {
  const profile = await profileFile(
    'benefits',
    join(import.meta.dirname, '../fixtures/Benefits_Cost_Sharing_PUF.csv'),
    { sourceUrl: '', variables: ['BusinessYear', 'RowNumber'] },
    {
      tiered: new Set(['90002ZZ0010001-01']),
      medicalPlans: new Set(['90001ZZ0010001', '90002ZZ0010001']),
      slicePlans: new Set(['90002ZZ0010001']),
    },
  );
  expect(profile).toMatchObject({
    rows: 16,
    malformedRows: 1,
    columns: { missing: ['RowNumber'] },
  });
  expect(JSON.parse(JSON.stringify(profile.detail))).toMatchObject({
    coverage: { slice: { supported: 5, unsupported: 1 } },
    notCoveredRows: { 'blank cost sharing': 1 },
  });
});

describe('DATA_DIR', () => {
  it.each([
    [undefined, 'is required'],
    ['data', 'absolute path'],
    [join(import.meta.dirname, 'data'), 'outside the repository'],
  ])('rejects %j', (value, message) => {
    expect(() => loadDataPaths({ DATA_DIR: value })).toThrow(message);
  });
});
