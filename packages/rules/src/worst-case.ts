import { known, missing, total } from './amount.ts';
import type { Premium } from './premium.ts';
import type { Amount, Household, PlanVariant } from './types.ts';

export type ExclusionId =
  | 'PREMIUMS_NOT_CAPPED'
  | 'NON_COVERED_SERVICES'
  | 'OUT_OF_NETWORK_AND_BALANCE_BILLING'
  | 'COSTS_AFTER_COVERAGE_ENDS'
  | 'EXCEPTED_BENEFITS'
  | 'EXCLUDED_FROM_MOOP'
  | 'UNSUPPORTED_COST_SHARING';

export interface Exclusion {
  readonly id: ExclusionId;
  readonly statement: string;
  /** The plan's benefits that the exclusion concerns, when it names any. */
  readonly benefits: readonly string[];
}

export interface WorstCase {
  /** Annual net premium plus the in-network out-of-pocket maximum. Not a cap on total spending. */
  readonly bound: Amount;
  readonly netPremium: Amount;
  readonly outOfPocketMaximum: Amount;
  readonly limitBasis: 'INDIVIDUAL' | 'FAMILY_PER_GROUP';
  readonly exclusions: readonly Exclusion[];
}

const general: readonly Exclusion[] = [
  {
    id: 'PREMIUMS_NOT_CAPPED',
    statement: 'The out-of-pocket maximum does not limit premiums. They are added in full.',
    benefits: [],
  },
  {
    id: 'NON_COVERED_SERVICES',
    statement: 'Services the plan does not cover, or covers only up to a quantity limit.',
    benefits: [],
  },
  {
    id: 'OUT_OF_NETWORK_AND_BALANCE_BILLING',
    statement: 'Care outside the network, and amounts a provider bills above the allowed amount.',
    benefits: [],
  },
  {
    id: 'COSTS_AFTER_COVERAGE_ENDS',
    statement: 'Care received after coverage lapses or ends.',
    benefits: [],
  },
  {
    id: 'EXCEPTED_BENEFITS',
    statement: 'Separate policies such as standalone dental or vision, and their cost sharing.',
    benefits: [],
  },
];

const named = (id: ExclusionId, statement: string, benefits: readonly string[]): Exclusion[] =>
  benefits.length === 0 ? [] : [{ id, statement, benefits }];

export function worstCase(variant: PlanVariant, household: Household, premium: Premium): WorstCase {
  const limitBasis = household.members.length === 1 ? 'INDIVIDUAL' : 'FAMILY_PER_GROUP';
  const scopes = variant.moopIntegrated ? (['COMBINED'] as const) : (['MEDICAL', 'DRUG'] as const);
  const limits = scopes.map((scope) => {
    const limit = variant.limits.find(
      (item) => item.limitType === 'MOOP' && item.scope === scope && item.coverage === limitBasis,
    );
    return limit && limit.cents !== null ? limit.cents : null;
  });
  const maximum: Amount = limits.includes(null)
    ? missing('UNKNOWN', 'outOfPocketMaximum', 'LIMIT_NOT_FILED')
    : total(limits.flatMap((limit) => (limit === null ? [] : [known(limit)])));
  const netPremium: Amount =
    premium.state === 'KNOWN'
      ? known(premium.netAnnual)
      : { state: 'UNSUPPORTED', gaps: premium.gaps };
  const sum = total([netPremium, maximum]);
  // A partial bound would understate the worst case, so it is reported as unknown.
  const bound: Amount = sum.state === 'PARTIAL' ? { state: 'UNKNOWN', gaps: sum.gaps } : sum;

  const covered = Object.values(variant.benefits)
    .filter((benefit) => benefit.covered)
    .toSorted((a, b) => (a.name < b.name ? -1 : 1));
  const names = (keep: (benefit: (typeof covered)[number]) => boolean) =>
    covered.filter(keep).map((benefit) => benefit.name);
  return {
    bound,
    netPremium,
    outOfPocketMaximum: maximum,
    limitBasis,
    exclusions: [
      ...general,
      ...named(
        'EXCLUDED_FROM_MOOP',
        'Cost sharing that the plan does not count toward its out-of-pocket maximum.',
        names((benefit) => benefit.excludedFromMoop !== false),
      ),
      ...named(
        'UNSUPPORTED_COST_SHARING',
        'In-network cost sharing that BenefitIQ cannot interpret for this plan.',
        names((benefit) => benefit.terms?.status !== 'supported'),
      ),
    ],
  };
}
