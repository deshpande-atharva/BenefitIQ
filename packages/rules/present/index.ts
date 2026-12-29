import {
  assumptions,
  findScenario,
  multiplierText,
  serviceMappings,
  variantExclusions,
  declaredMultipliers,
  scenarioLibrary,
  type Amount,
  type AssumptionList,
  type ExcludedVariant,
  type Gap,
  type Line,
  type OwnComparison,
  type OwnEvaluation,
  type PlanSnapshot,
  type PlanVariant,
  type Scenario,
  type Stamp,
  type WorstCase,
} from '../src/index.ts';
import { reasonTexts, type ServiceReason } from './reasons.ts';

export { reasonTexts, type ServiceReason } from './reasons.ts';

/**
 * Turns engine results into records of text, whole numbers and lists. The API sends them and the
 * browser builds the same ones, so a result looks the same wherever it was calculated. Nothing here
 * calculates an amount.
 */
export type State = 'KNOWN' | 'PARTIAL' | 'UNKNOWN' | 'UNSUPPORTED';

export interface GapView {
  readonly component: string;
  readonly state: State;
  readonly reason: string;
  readonly explanation: string;
}

export interface AmountView {
  readonly state: State;
  /** Only for a known amount. */
  readonly cents: string | null;
  /** Only for a partial amount: what is known of it. */
  readonly atLeastCents: string | null;
  readonly gaps: readonly GapView[];
}

export const gapOf = (
  component: string,
  reason: Gap['reason'] | ServiceReason,
  state: Gap['state'] = 'UNKNOWN',
): GapView => ({ component, state, reason, explanation: reasonTexts[reason] });

export const presentGaps = (gaps: readonly Gap[]): GapView[] =>
  gaps.map(({ component, reason, state }) => gapOf(component, reason, state));

export const presentAmount = (amount: Amount): AmountView => ({
  state: amount.state,
  cents: amount.state === 'KNOWN' ? String(amount.cents) : null,
  atLeastCents: amount.state === 'PARTIAL' ? String(amount.knownCents) : null,
  gaps: amount.state === 'KNOWN' ? [] : presentGaps(amount.gaps),
});

export const missingAmount = (...gaps: readonly GapView[]): AmountView => ({
  state: 'UNKNOWN',
  cents: null,
  atLeastCents: null,
  gaps,
});

export const presentAssumptions = (
  ids: AssumptionList,
): { readonly id: string; readonly statement: string; readonly basis: string }[] =>
  ids.map((id) => ({ id: id, ...assumptions[id] }));

export const presentStamp = ({ scenarioId, scenarioVersion, ...stamp }: Stamp) => ({
  ...stamp,
  scenarioId: scenarioId ?? '',
  scenarioVersion: scenarioVersion ?? 0,
});

export interface WorstCaseView {
  readonly bound: AmountView;
  readonly netPremium: AmountView;
  readonly outOfPocketMaximum: AmountView;
  readonly limitBasis: WorstCase['limitBasis'];
  readonly exclusions: readonly {
    readonly id: string;
    readonly statement: string;
    readonly benefits: readonly string[];
  }[];
}

export const presentWorstCase = (worst: WorstCase): WorstCaseView => ({
  bound: presentAmount(worst.bound),
  netPremium: presentAmount(worst.netPremium),
  outOfPocketMaximum: presentAmount(worst.outOfPocketMaximum),
  limitBasis: worst.limitBasis,
  exclusions: worst.exclusions.map(({ id, statement, benefits }) => ({
    id: id,
    statement,
    benefits,
  })),
});

export const presentPlan = ({
  variantId,
  planId,
  issuerId,
  name,
  metalLevel,
  csrVariation,
}: PlanVariant) => ({ variantId, planId, issuerId, name, metalLevel, variation: csrVariation });

const byName = <T extends { readonly name: string; readonly variantId: string }>(a: T, b: T) =>
  a.name === b.name ? (a.variantId < b.variantId ? -1 : 1) : a.name < b.name ? -1 : 1;

const presentScenario = ({ id, version, title, label, source }: Scenario) => ({
  id,
  version,
  title,
  label,
  source,
});

/** What a comparison can be asked for. */
export const comparisonOptions = () => ({
  scenarios: scenarioLibrary.map(presentScenario),
  multipliers: declaredMultipliers().map(multiplierText),
});

export function presentComparison(
  { premiumBasis, comparison }: OwnComparison,
  snapshot: PlanSnapshot,
  resultHash: string,
) {
  const plans = new Map(snapshot.variants.map((variant) => [variant.variantId, variant]));
  const planOf = ({ variantId }: { readonly variantId: string }) => {
    const variant = plans.get(variantId);
    if (!variant) throw new RangeError(`${variantId} is not in the snapshot`);
    return presentPlan(variant);
  };
  return {
    state: 'KNOWN' as State,
    gaps: [] as GapView[],
    resultHash,
    premiumBasis,
    /** In the order of names, which says nothing about cost. */
    plans: comparison.worstCases
      .map((item) => ({ ...planOf(item), worstCase: presentWorstCase(item.worstCase) }))
      .toSorted(byName),
    scenarios: comparison.scenarios.flatMap((ranking) => {
      const scenario = findScenario(ranking.stamp.scenarioId ?? '');
      if (!scenario) return [];
      return [
        {
          scenario: presentScenario(scenario),
          ranked: ranking.ranked.map(({ variantId, rank, totalCents }) => ({
            variantId,
            rank,
            totalCents: String(totalCents),
          })),
          unranked: ranking.unranked.map(({ variantId, state, gaps }) => ({
            variantId,
            state: state,
            gaps: presentGaps(gaps),
          })),
          assumptions: presentAssumptions(ranking.assumptions),
          stamp: presentStamp(ranking.stamp),
        },
      ];
    }),
    excluded: comparison.excluded
      .map((item) => ({ ...planOf(item), ...presentExclusion(item) }))
      .toSorted(byName),
    reversalCount: comparison.reversals.length,
  };
}
export type ComparisonView = ReturnType<typeof presentComparison>;

interface ExclusionView {
  readonly reason: string;
  readonly statement: string;
  readonly source: string;
}

const presentExclusion = ({ reason, source }: ExcludedVariant): ExclusionView => ({
  reason: reason,
  statement: variantExclusions[reason].statement,
  source,
});

/** How the order of two plans depends on the scenario, read from the rankings. */
export function presentReversal(
  {
    scenarios,
  }: {
    readonly scenarios: readonly {
      readonly scenario: { readonly id: string };
      readonly ranked: readonly { readonly variantId: string; readonly rank: number }[];
    }[];
  },
  first: string,
  second: string,
): ReversalView {
  const costs = { first: [] as string[], second: [] as string[], other: [] as string[] };
  for (const { scenario, ranked } of scenarios) {
    const at = (id: string) => ranked.find(({ variantId }) => variantId === id)?.rank;
    const a = at(first);
    const b = at(second);
    const key =
      a === undefined || b === undefined || a === b ? 'other' : a < b ? 'first' : 'second';
    costs[key].push(scenario.id);
  }
  return {
    first,
    second,
    reverses: costs.first.length > 0 && costs.second.length > 0,
    firstCostsLessIn: costs.first,
    secondCostsLessIn: costs.second,
    notOrderedIn: costs.other,
  };
}

export interface ReversalView {
  readonly first: string;
  readonly second: string;
  readonly reverses: boolean;
  readonly firstCostsLessIn: readonly string[];
  readonly secondCostsLessIn: readonly string[];
  /** Scenarios in which the two cost the same, or in which one of them has no known total. */
  readonly notOrderedIn: readonly string[];
}

const serviceName = (service: string) => {
  const words = service.toLowerCase().replaceAll('_', ' ');
  return words === 'xray' ? 'X-ray' : words.charAt(0).toUpperCase() + words.slice(1);
};

function presentLine(line: Line, scenario: Scenario) {
  const { result } = line;
  const event = scenario.events.find(({ id }) => id === line.eventId);
  const amount = (value: bigint) => presentAmount({ state: 'KNOWN', cents: value } as Amount);
  const all = (pick: (known: Extract<Line['result'], { state: 'KNOWN' }>) => bigint) =>
    result.state === 'KNOWN'
      ? amount(pick(result))
      : {
          state: result.state as State,
          cents: null,
          atLeastCents: null,
          gaps: [gapOf(line.id, result.reason, result.state)],
        };
  return {
    id: line.id,
    service: serviceName(line.service),
    benefit: line.benefit,
    units: line.units,
    unit: Object.hasOwn(serviceMappings, line.service)
      ? serviceMappings[line.service as keyof typeof serviceMappings].unit.toLowerCase()
      : 'service',
    allowedCents: String(line.allowedAmount),
    allowedAmountIsAssumed: event?.provenance.kind !== 'SOURCED',
    allowedAmountSource: event?.provenance.reference ?? '',
    coverage: line.coverage,
    deductible: all((known) => known.deductible),
    copay: all((known) => known.copay),
    coinsurance: all((known) => known.coinsurance),
    planPayment: all((known) => known.planPayment),
    qualifying: all((known) => known.qualifying),
    nonQualifying: all((known) => known.nonQualifying),
    nonCovered: all((known) => known.nonCovered),
    hasUnreadExplanation: line.hasUnreadExplanation,
    accumulators: line.accumulators.map(({ limitType, scope, owner, limit, atLeast, atMost }) => ({
      limitType,
      scope,
      owner: owner === 'FAMILY' ? ('FAMILY' as const) : ('MEMBER' as const),
      limitCents: String(limit),
      atLeastCents: String(atLeast),
      atMostCents: String(atMost),
    })),
  };
}

export function presentEvaluation(
  { premiumBasis, evaluation, excluded }: OwnEvaluation,
  variant: PlanVariant,
  scenario: Scenario,
  resultHash: string,
) {
  const premium = evaluation?.premium;
  const care = evaluation?.care;
  const premiumAmount = (pick: (known: Extract<typeof premium, { state: 'KNOWN' }>) => bigint) =>
    premium?.state === 'KNOWN'
      ? presentAmount({ state: 'KNOWN', cents: pick(premium) } as Amount)
      : { ...missingAmount(...presentGaps(premium?.gaps ?? [])), state: 'UNSUPPORTED' as State };
  return {
    state: evaluation?.totalHouseholdExpenditure.state ?? 'UNSUPPORTED',
    gaps: excluded ? [gapOf('plan', 'VARIANT_NOT_ELIGIBLE', 'UNSUPPORTED')] : [],
    resultHash,
    premiumBasis,
    plan: presentPlan(variant),
    scenario: presentScenario(scenario),
    excluded: excluded ? presentExclusion(excluded) : null,
    evaluation:
      evaluation && care
        ? {
            premium: {
              months: premium?.state === 'KNOWN' ? premium.months : null,
              grossMonthly: premiumAmount((known) => known.grossMonthly),
              allowanceUsedMonthly: premiumAmount((known) => known.contributionMonthly),
              netMonthly: premiumAmount((known) => known.netMonthly),
              netAnnual: premiumAmount((known) => known.netAnnual),
            },
            lines: care.lines.map((line) => presentLine(line, scenario)),
            allowedCents: String(care.allowedAmount),
            planPayment: presentAmount(care.planPayment),
            deductible: presentAmount(care.deductible),
            copay: presentAmount(care.copay),
            coinsurance: presentAmount(care.coinsurance),
            qualifyingCostSharing: presentAmount(care.qualifyingCostSharing),
            nonQualifyingCostSharing: presentAmount(care.nonQualifyingCostSharing),
            nonCoveredSpending: presentAmount(care.nonCoveredSpending),
            totalHouseholdExpenditure: presentAmount(evaluation.totalHouseholdExpenditure),
            worstCase: evaluation.worstCase ? presentWorstCase(evaluation.worstCase) : null,
            assumptions: presentAssumptions(evaluation.assumptions),
            stamp: presentStamp(evaluation.stamp),
          }
        : null,
  };
}
export type EvaluationView = ReturnType<typeof presentEvaluation>;
