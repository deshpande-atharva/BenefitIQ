import type { Rational } from '@benefitiq/domain';
import { known, missing, total } from './amount.ts';
import { multiplierRounding, type AssumptionId } from './assumptions.ts';
import { share } from './numeric.ts';
import { parameterVersion } from './parameters.ts';
import { computePremium, type Premium } from './premium.ts';
import { mappingVersion } from './services.ts';
import { simulate, type Simulation } from './simulate.ts';
import type {
  Amount,
  AssumptionList,
  CareEvent,
  Household,
  PlanSnapshot,
  PlanVariant,
  Problem,
  ReasonCode,
  Scenario,
  Stamp,
} from './types.ts';
import { validateEvents, validateHousehold } from './validate.ts';
import { worstCase, type WorstCase } from './worst-case.ts';

/** Raise this when any calculation changes. Results record it. */
export const engineVersion = '1.0.0';

export interface EvaluationInput {
  readonly snapshot: PlanSnapshot;
  readonly countyFips: string;
  readonly variantId: string;
  readonly household: Household;
  readonly scenario: Scenario;
  /** Scales every allowed amount. One when omitted. */
  readonly allowedAmountMultiplier?: Rational;
}

export interface Invalid {
  readonly status: 'INVALID';
  readonly problems: readonly Problem[];
}

export interface Evaluation {
  readonly status: 'EVALUATED';
  readonly stamp: Stamp;
  readonly variantId: string;
  readonly premium: Premium;
  readonly care: Simulation | null;
  /** Net premium, cost sharing and non-covered spending. An estimate, and not capped. */
  readonly totalHouseholdExpenditure: Amount;
  readonly worstCase: WorstCase | null;
  readonly assumptions: AssumptionList;
}

/** Assigns a self-only scenario to the policyholder. */
export function scenarioEvents(scenario: Scenario, household: Household): CareEvent[] {
  const policyholder = household.members.find((member) => member.relationship === 'SELF');
  return scenario.events.map((event) => ({ ...event, memberId: policyholder?.id ?? '' }));
}

export function stampFor(
  snapshot: PlanSnapshot,
  scenario: Pick<Scenario, 'id' | 'version'> | null,
  multiplier: Rational | undefined,
): Stamp {
  return {
    engineVersion,
    datasetVersionId: snapshot.datasetVersionId,
    planYear: snapshot.planYear,
    parameterVersion,
    mappingVersion,
    scenarioId: scenario?.id ?? null,
    scenarioVersion: scenario?.version ?? null,
    allowedAmountMultiplier: multiplier
      ? `${multiplier.numerator.toString()}/${multiplier.denominator.toString()}`
      : '1/1',
  };
}

/** Validates once, so that comparing many plans does not repeat it. */
export function validateInput(
  snapshot: PlanSnapshot,
  household: Household,
  scenarios: readonly Scenario[],
): Problem[] {
  const problems = validateHousehold(household, snapshot.planYear);
  if (problems.length > 0) return problems;
  return scenarios.flatMap((scenario) =>
    validateEvents(scenarioEvents(scenario, household), household).map((problem) => ({
      path: `scenario.${scenario.id}.${problem.path}`,
      message: problem.message,
    })),
  );
}

export function evaluate(input: EvaluationInput): Evaluation | Invalid {
  const { snapshot, countyFips, variantId, household, scenario } = input;
  const problems = validateInput(snapshot, household, [scenario]);
  if (problems.length > 0) return { status: 'INVALID', problems };
  const variant = snapshot.variants.find((item) => item.variantId === variantId);
  const unavailable = (reason: ReasonCode): Evaluation => ({
    status: 'EVALUATED',
    stamp: stampFor(snapshot, scenario, input.allowedAmountMultiplier),
    variantId,
    premium: { state: 'UNSUPPORTED', gaps: [{ component: 'plan', state: 'UNSUPPORTED', reason }] },
    care: null,
    totalHouseholdExpenditure: missing('UNSUPPORTED', 'plan', reason),
    worstCase: null,
    assumptions: [],
  });
  if (countyFips !== snapshot.countyFips) return unavailable('COUNTY_NOT_IN_SNAPSHOT');
  if (!variant) return unavailable('PLAN_NOT_OFFERED_IN_COUNTY');
  return evaluateVariant(snapshot, variant, household, scenario, input.allowedAmountMultiplier);
}

/** Expects validated input. */
export function evaluateVariant(
  snapshot: PlanSnapshot,
  variant: PlanVariant,
  household: Household,
  scenario: Scenario,
  multiplier?: Rational,
): Evaluation {
  const used = new Set<AssumptionId>();
  const assume = (id: AssumptionId) => {
    used.add(id);
  };
  const scaled = multiplier !== undefined && multiplier.numerator !== multiplier.denominator;
  if (scaled) assume('MULTIPLIER_ROUNDING');
  const events = scenarioEvents(scenario, household).map((event) =>
    scaled
      ? { ...event, allowedAmount: share(event.allowedAmount, multiplier, multiplierRounding) }
      : event,
  );
  const premium = computePremium(variant, household, assume);
  const care = simulate(variant, household, events, assume);
  const netPremium: Amount =
    premium.state === 'KNOWN'
      ? known(premium.netAnnual)
      : { state: 'UNSUPPORTED', gaps: premium.gaps };
  return {
    status: 'EVALUATED',
    stamp: stampFor(snapshot, scenario, multiplier),
    variantId: variant.variantId,
    premium,
    care,
    totalHouseholdExpenditure: total([netPremium, care.memberCostSharing, care.nonCoveredSpending]),
    worstCase: worstCase(variant, household, premium),
    assumptions: [...used].toSorted(),
  };
}
