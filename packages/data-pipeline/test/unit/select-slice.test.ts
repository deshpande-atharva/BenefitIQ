import { expect, it } from 'vitest';
import { bestCandidate } from '../../src/select-slice.ts';
import type { PlanSummary } from '../../src/slice.ts';

const metals = ['Expanded Bronze', 'Silver', 'Gold', 'Platinum', 'Catastrophic'];

const plan = (index: number, overrides: Partial<PlanSummary> = {}): PlanSummary => ({
  planId: `plan-${String(index)}`,
  state: 'ZZ',
  issuerId: `issuer-${String(index % 3)}`,
  serviceAreaId: 'all',
  metalLevel: metals[index % metals.length] ?? '',
  variants: new Set(['01', '04', '05', '06']),
  hsaEligible: index === 0,
  rows: 4,
  rowsWithSbc: 4,
  ...overrides,
});

const input = (plans: PlanSummary[]) => ({
  state: 'ZZ',
  plans,
  areas: new Map(
    [0, 1, 2].map((issuer) => [
      `issuer-${String(issuer)}/all`,
      { coversEntireState: true, counties: new Set<string>() },
    ]),
  ),
  unsupportedPlans: new Set(['plan-1']),
  ratingAreaByCounty: new Map([
    ['1', 1],
    ['2', 1],
    ['3', 2],
    ['9', 3],
  ]),
  // A chain 1-2-3; county 9 touches none of them.
  neighbours: new Map([
    ['1', new Set(['2'])],
    ['2', new Set(['1', '3'])],
    ['3', new Set(['2'])],
  ]),
});

const thirty = Array.from({ length: 30 }, (_, index) => plan(index));

it('prefers the smallest connected group that meets every criterion', () => {
  const best = bestCandidate(input(thirty));
  expect(best).toMatchObject({ counties: ['2', '3'], ratingAreas: [1, 2], plans: 30, missed: [] });
});

it.each([
  ['size', thirty.slice(0, 29)],
  ['hsa', thirty.map((p) => ({ ...p, hsaEligible: false }))],
  ['sbc', thirty.map((p) => ({ ...p, rowsWithSbc: 2 }))],
  ['metals', thirty.map((p) => ({ ...p, variants: new Set(['01', '04', '05']) }))],
  ['issuers', thirty.map((p) => ({ ...p, issuerId: 'issuer-0' }))],
])('reports a missed criterion: %s', (criterion, plans) => {
  expect(bestCandidate(input(plans))?.missed).toEqual([criterion]);
});

it('finds nothing in a state without adjacent counties', () => {
  expect(bestCandidate({ ...input(thirty), neighbours: new Map() })).toBeUndefined();
});
