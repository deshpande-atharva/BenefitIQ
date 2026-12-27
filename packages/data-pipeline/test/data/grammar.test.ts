import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCoinsurance, parseCopay, parseCostSharing } from '@benefitiq/domain';
import { beforeAll, expect, it } from 'vitest';
import { loadDataPaths } from '../../src/config.ts';
import { networks } from '../../src/cost-sharing-rows.ts';

interface BenefitsProfile {
  detail: {
    values: Record<string, Record<string, number>>;
    pairs: Record<string, number>;
    coverage: { all: { supported: number; unsupported: number } };
  };
}

let detail: BenefitsProfile['detail'];

beforeAll(async () => {
  const path = join(loadDataPaths(process.env).profile, 'benefits.json');
  ({ detail } = JSON.parse(await readFile(path, 'utf8')) as BenefitsProfile);
});

it('classifies every distinct value in every cost-sharing column', () => {
  let distinct = 0;
  const totals = { supported: 0, unsupported: 0 };
  for (const [column, values] of Object.entries(detail.values)) {
    const parse = column.startsWith('Copay') ? parseCopay : parseCoinsurance;
    for (const value of Object.keys(values)) {
      distinct += 1;
      const result = parse(value);
      totals[result.status] += 1;
      // The only value outside the grammar is a blank, filed for benefits that are not covered.
      expect(result, `${column}: ${value}`).toMatchObject(
        value === '' ? { reason: 'MISSING_VALUE' } : { status: 'supported' },
      );
    }
  }
  expect(distinct).toBeGreaterThan(500);
  expect(totals.supported + totals.unsupported).toBe(distinct);
  console.log({ distinct, ...totals });
});

it('classifies every distinct copay and coinsurance pair and reproduces the profiled coverage', () => {
  const rows = { supported: 0, unsupported: 0 };
  for (const [key, count] of Object.entries(detail.pairs)) {
    const [code, copay, coinsurance] = JSON.parse(key) as [string, string, string];
    const network = networks.find((entry) => entry.code === code);
    if (!network) throw new Error(`Unknown network ${code}`);
    rows[parseCostSharing(copay, coinsurance, network.parser).status] += count;
  }
  expect(rows).toEqual(detail.coverage.all);
  console.log({ pairs: Object.keys(detail.pairs).length, ...rows });
});
