import { rational, type Rational } from '@benefitiq/domain';
import { cents, type Cents } from './numeric.ts';

/** Raise this when any entry changes. Results record it. */
export const parameterVersion = '2027.1';

/** How often an input may change once a plan year has started. */
export type Cadence = 'PLAN_YEAR_LOCKED' | 'MONTHLY' | 'EVENT_DRIVEN';

export type ParameterValue =
  | { readonly unit: 'CENTS'; readonly amount: Cents }
  | { readonly unit: 'RATE'; readonly rate: Rational }
  | { readonly unit: 'RATES'; readonly rates: readonly Rational[] }
  | { readonly unit: 'YEARS'; readonly years: number };

export interface Parameter {
  readonly id: string;
  readonly name: string;
  readonly planYear: number | null;
  readonly value: ParameterValue;
  readonly sourceUrl: string;
  readonly source: string;
  readonly retrievedOn: string;
  readonly cadence: Cadence;
  /** The id of the entry that replaced this one. */
  readonly supersededBy: string | null;
}

const guidance2026 = {
  sourceUrl: 'https://www.cms.gov/files/document/2026-papi-parameters-guidance-2024-10-08.pdf',
  source: 'CMS premium adjustment percentage guidance for 2026, October 8, 2024',
  retrievedOn: '2026-12-26',
};
const guidance2027 = {
  sourceUrl: 'https://www.cms.gov/files/document/2027-papi-parameters-guidance-2026-01-29.pdf',
  source: 'CMS premium adjustment percentage guidance for 2027, January 29, 2026',
  retrievedOn: '2026-12-26',
};
const dollars = (amount: bigint): ParameterValue => ({
  unit: 'CENTS',
  amount: cents(amount * 100n),
});
const locked = { cadence: 'PLAN_YEAR_LOCKED', supersededBy: null } as const;

export const parameters: readonly Parameter[] = [
  {
    id: 'moop-self-only-2026-original',
    name: 'Maximum annual limit on cost sharing, self-only',
    planYear: 2026,
    value: dollars(10_150n),
    ...guidance2026,
    ...locked,
    supersededBy: 'moop-self-only-2026',
  },
  {
    id: 'moop-other-2026-original',
    name: 'Maximum annual limit on cost sharing, other than self-only',
    planYear: 2026,
    value: dollars(20_300n),
    ...guidance2026,
    ...locked,
    supersededBy: 'moop-other-2026',
  },
  {
    id: 'moop-self-only-2026',
    name: 'Maximum annual limit on cost sharing, self-only',
    planYear: 2026,
    value: dollars(10_600n),
    ...guidance2027,
    ...locked,
  },
  {
    id: 'moop-other-2026',
    name: 'Maximum annual limit on cost sharing, other than self-only',
    planYear: 2026,
    value: dollars(21_200n),
    ...guidance2027,
    ...locked,
  },
  {
    id: 'moop-self-only-2027',
    name: 'Maximum annual limit on cost sharing, self-only',
    planYear: 2027,
    value: dollars(12_000n),
    ...guidance2027,
    ...locked,
  },
  {
    id: 'moop-other-2027',
    name: 'Maximum annual limit on cost sharing, other than self-only',
    planYear: 2027,
    value: dollars(24_000n),
    ...guidance2027,
    ...locked,
  },
  // Recorded for the affordability tests. No calculation uses these two yet.
  {
    id: 'required-contribution-2026',
    name: 'Required contribution percentage',
    planYear: 2026,
    value: { unit: 'RATE', rate: rational(996n, 10_000n) },
    sourceUrl: 'https://www.irs.gov/pub/irs-drop/rp-25-25.pdf',
    source: 'Rev. Proc. 2025-25',
    retrievedOn: '2026-12-27',
    ...locked,
  },
  {
    id: 'required-contribution-2027',
    name: 'Required contribution percentage',
    planYear: 2027,
    value: { unit: 'RATE', rate: rational(1022n, 10_000n) },
    sourceUrl: 'https://www.irs.gov/pub/irs-drop/rp-26-26.pdf',
    source: 'Rev. Proc. 2026-26',
    retrievedOn: '2026-12-27',
    ...locked,
  },
  {
    id: 'tobacco-minimum-age',
    name: 'Federal minimum age of sale for tobacco products',
    planYear: null,
    value: { unit: 'YEARS', years: 21 },
    sourceUrl: 'https://www.fda.gov/tobacco-products/retail-sales-tobacco-products/tobacco-21',
    source: 'FDA, Tobacco 21; 21 U.S.C. 387f(d)(5)',
    retrievedOn: '2026-12-27',
    cadence: 'EVENT_DRIVEN',
    supersededBy: null,
  },
  {
    id: 'sensitivity-multipliers',
    name: 'Allowed-amount multipliers for the sensitivity check',
    planYear: null,
    value: { unit: 'RATES', rates: [rational(1n, 2n), rational(1n, 1n), rational(3n, 2n)] },
    sourceUrl: '',
    source: 'ASSUMPTION: chosen by BenefitIQ to show how rankings react to prices',
    retrievedOn: '2026-12-27',
    cadence: 'EVENT_DRIVEN',
    supersededBy: null,
  },
];

/** Refuses superseded entries, so a replaced value can be traced but never used. */
export function parameter<U extends ParameterValue['unit']>(
  id: string,
  unit: U,
): Extract<ParameterValue, { unit: U }> {
  const entry = parameters.find((item) => item.id === id);
  if (!entry) throw new Error(`No parameter ${id}`);
  if (entry.supersededBy) throw new Error(`${id} was superseded by ${entry.supersededBy}`);
  if (entry.value.unit !== unit) throw new Error(`${id} is not in ${unit}`);
  return entry.value as Extract<ParameterValue, { unit: U }>;
}
