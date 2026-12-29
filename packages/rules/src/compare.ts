import type { Rational } from '@benefitiq/domain';
import {
  exclusionReason,
  variantExclusions,
  type ExcludedVariant,
  type VariantEligibility,
} from './eligibility.ts';
import type { AssumptionId } from './assumptions.ts';
import type { Cents } from './numeric.ts';
import { evaluateVariant, stampFor, validateInput, type Invalid } from './evaluate.ts';
import { parameter } from './parameters.ts';
import { computePremium } from './premium.ts';
import type { Gap, Household, PlanSnapshot, PlanVariant, Scenario, Stamp } from './types.ts';
import { worstCase, type WorstCase } from './worst-case.ts';

export interface RankedPlan {
  readonly variantId: string;
  /** Plans with equal totals share a rank. */
  readonly rank: number;
  readonly totalCents: Cents;
}

export interface UnrankedPlan {
  readonly variantId: string;
  readonly state: 'PARTIAL' | 'UNKNOWN' | 'UNSUPPORTED';
  readonly gaps: readonly Gap[];
}

/** The order holds for this scenario only. */
export interface ScenarioRanking {
  readonly stamp: Stamp;
  readonly ranked: readonly RankedPlan[];
  readonly unranked: readonly UnrankedPlan[];
  /** Those that any plan's result in this scenario relies on. */
  readonly assumptions: readonly AssumptionId[];
}

/** Two plans whose order depends on the scenario. */
export interface RankingReversal {
  readonly variants: readonly [string, string];
  readonly firstCostsLessIn: readonly string[];
  readonly secondCostsLessIn: readonly string[];
}

export interface RankChange {
  readonly variantId: string;
  /** Null when the plan is not ranked. */
  readonly baseRank: number | null;
  readonly rank: number | null;
}

export interface SensitivityResult {
  readonly stamp: Stamp;
  readonly changes: readonly RankChange[];
}

export interface Comparison {
  readonly status: 'COMPARED';
  /** As declared by the caller. */
  readonly eligibility: VariantEligibility;
  /** Requested plans the household may not be shown. They appear nowhere else in the result. */
  readonly excluded: readonly ExcludedVariant[];
  readonly scenarios: readonly ScenarioRanking[];
  readonly reversals: readonly RankingReversal[];
  readonly sensitivity: readonly SensitivityResult[];
  readonly worstCases: readonly { readonly variantId: string; readonly worstCase: WorstCase }[];
}

export interface ComparisonInput {
  readonly snapshot: PlanSnapshot;
  readonly household: Household;
  /** Decides which cost-sharing variations of a plan are compared. */
  readonly eligibility: VariantEligibility;
  readonly scenarios: readonly Scenario[];
  /** All plans in the snapshot when omitted. */
  readonly variantIds?: readonly string[];
  /** Scales every allowed amount in the rankings. One when omitted. */
  readonly allowedAmountMultiplier?: Rational;
  /** Those of the parameter registry when omitted. */
  readonly sensitivityMultipliers?: readonly Rational[];
}

function rank(
  snapshot: PlanSnapshot,
  variants: readonly PlanVariant[],
  household: Household,
  scenario: Scenario,
  multiplier?: Rational,
): ScenarioRanking {
  const totals: Omit<RankedPlan, 'rank'>[] = [];
  const unranked: UnrankedPlan[] = [];
  const used = new Set<AssumptionId>();
  for (const variant of variants) {
    const { variantId } = variant;
    const evaluation = evaluateVariant(snapshot, variant, household, scenario, multiplier);
    const amount = evaluation.totalHouseholdExpenditure;
    for (const id of evaluation.assumptions) used.add(id);
    if (amount.state === 'KNOWN') totals.push({ variantId, totalCents: amount.cents });
    else unranked.push({ variantId, state: amount.state, gaps: amount.gaps });
  }
  totals.sort((a, b) =>
    a.totalCents === b.totalCents
      ? a.variantId < b.variantId
        ? -1
        : 1
      : a.totalCents < b.totalCents
        ? -1
        : 1,
  );
  const ranked: RankedPlan[] = [];
  totals.forEach((entry, index) => {
    const previous = ranked[index - 1];
    ranked.push({
      ...entry,
      rank: previous?.totalCents === entry.totalCents ? previous.rank : index + 1,
    });
  });
  return {
    stamp: stampFor(snapshot, scenario, multiplier),
    ranked,
    unranked,
    assumptions: [...used].toSorted(),
  };
}

export function findReversals(scenarios: readonly ScenarioRanking[]): RankingReversal[] {
  const totals = scenarios.map(({ stamp, ranked }) => ({
    id: stamp.scenarioId ?? '',
    byVariant: new Map(ranked.map((plan) => [plan.variantId, plan.totalCents])),
  }));
  const variants = [...new Set(totals.flatMap(({ byVariant }) => [...byVariant.keys()]))].sort();
  const reversals: RankingReversal[] = [];
  variants.forEach((first, index) => {
    for (const second of variants.slice(index + 1)) {
      const firstCostsLessIn: string[] = [];
      const secondCostsLessIn: string[] = [];
      for (const { id, byVariant } of totals) {
        const a = byVariant.get(first);
        const b = byVariant.get(second);
        if (a === undefined || b === undefined || a === b) continue;
        (a < b ? firstCostsLessIn : secondCostsLessIn).push(id);
      }
      if (firstCostsLessIn.length > 0 && secondCostsLessIn.length > 0)
        reversals.push({ variants: [first, second], firstCostsLessIn, secondCostsLessIn });
    }
  });
  return reversals;
}

function rankChanges(base: ScenarioRanking, scaled: ScenarioRanking): RankChange[] {
  const ranks = (ranking: ScenarioRanking) =>
    new Map(ranking.ranked.map((plan) => [plan.variantId, plan.rank]));
  const before = ranks(base);
  const after = ranks(scaled);
  return [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .map((variantId) => ({
      variantId,
      baseRank: before.get(variantId) ?? null,
      rank: after.get(variantId) ?? null,
    }))
    .filter((change) => change.baseRank !== change.rank);
}

/**
 * Orders plans within each scenario and reports where the order depends on the scenario or on
 * prices. It never combines scenarios, because choosing how to weigh them would be a recommendation.
 */
export function compare(input: ComparisonInput): Comparison | Invalid {
  const { snapshot, household, eligibility, scenarios, variantIds } = input;
  const problems = validateInput(snapshot, household, scenarios);
  const offered = new Map(snapshot.variants.map((variant) => [variant.variantId, variant]));
  const requested = [...new Set(variantIds ?? offered.keys())];
  for (const id of requested)
    if (!offered.has(id))
      problems.push({ path: 'variantIds', message: `${id} is not offered here` });
  if (problems.length > 0) return { status: 'INVALID', problems };
  const excluded: ExcludedVariant[] = [];
  const variants = requested.flatMap((variantId) => {
    const variant = offered.get(variantId);
    if (!variant) return [];
    const reason = exclusionReason(variant, offered.values(), eligibility);
    if (reason === null) return [variant];
    excluded.push({ variantId, reason, source: variantExclusions[reason].source });
    return [];
  });

  const base = input.allowedAmountMultiplier;
  const rankings = scenarios.map((scenario) => rank(snapshot, variants, household, scenario, base));
  const multipliers =
    input.sensitivityMultipliers ?? parameter('sensitivity-multipliers', 'RATES').rates;
  const isBase = ({ numerator, denominator }: Rational) =>
    numerator * (base?.denominator ?? 1n) === denominator * (base?.numerator ?? 1n);
  return {
    status: 'COMPARED',
    eligibility,
    excluded,
    scenarios: rankings,
    reversals: findReversals(rankings),
    sensitivity: scenarios.flatMap((scenario, index) =>
      multipliers.flatMap((multiplier) => {
        const ranking = rankings[index];
        if (!ranking || isBase(multiplier)) return [];
        const scaled = rank(snapshot, variants, household, scenario, multiplier);
        return [{ stamp: scaled.stamp, changes: rankChanges(ranking, scaled) }];
      }),
    ),
    worstCases: variants.map((variant) => ({
      variantId: variant.variantId,
      worstCase: worstCase(
        variant,
        household,
        computePremium(variant, household, () => undefined),
      ),
    })),
  };
}
