import { rational, type Rational } from '@benefitiq/domain';
import { compare, type Comparison } from '../compare.ts';
import {
  exclusionReason,
  variantExclusions,
  type ExcludedVariant,
  type VariantEligibility,
  type VariationKind,
} from '../eligibility.ts';
import { evaluate, type Evaluation, type Invalid } from '../evaluate.ts';
import type { Cents } from '../numeric.ts';
import { parameter } from '../parameters.ts';
import { findScenario } from '../scenarios/index.ts';
import type { Household, Member, PlanSnapshot, Problem } from '../types.ts';
import { resolveInput, type Dated, type Period } from './cadence.ts';
import {
  testEmployeePtcAffordability,
  type EmployeePtcAffordability,
  type IchraDecision,
} from './employee-ptc.ts';
import type { MonthlyOffer } from './employer.ts';
import type { Location } from './lcsp.ts';
import { illustrateNetCost, type IllustrativeNetCost } from './net-cost.ts';

/** What only the employee knows. No employer result may depend on it. */
export interface OwnRecord {
  readonly usesTobacco: boolean;
  /** Everyone in the household but the employee. */
  readonly dependents: readonly Dated<readonly Member[]>[];
  readonly residence: readonly Dated<Location>[];
  readonly householdIncome: readonly Dated<Cents>[];
}

const laterOf = (first: string, second: string) => (first > second ? first : second);

/** The first day of coverage in the calendar year of a month. */
const coverageStart = ({ ichraEffectiveOn, period }: MonthlyOffer) =>
  laterOf(ichraEffectiveOn, `${period.monthStartsOn.slice(0, 4)}-01-01`);

const membersIn = (
  { employeeId, dateOfBirth }: MonthlyOffer,
  own: OwnRecord,
  period: Period,
): Member[] => [
  { id: employeeId, relationship: 'SELF', dateOfBirth, usesTobacco: own.usesTobacco },
  ...(resolveInput('dependents', own.dependents, period) ?? []),
];

export function employeeTest(
  offer: MonthlyOffer,
  own: OwnRecord,
  decision: IchraDecision,
  snapshot: PlanSnapshot | null,
): EmployeePtcAffordability | Invalid {
  const residence = resolveInput('residence', own.residence, offer.period);
  const annualHouseholdIncome = resolveInput('householdIncome', own.householdIncome, offer.period);
  if (!residence || annualHouseholdIncome === undefined)
    return {
      status: 'INVALID',
      problems: [
        ...(residence ? [] : [{ path: 'residence', message: 'has no value for this month' }]),
        ...(annualHouseholdIncome === undefined
          ? [{ path: 'householdIncome', message: 'has no value for this month' }]
          : []),
      ],
    };
  return testEmployeePtcAffordability({
    ...offer.period,
    employeeId: offer.employeeId,
    dateOfBirth: offer.dateOfBirth,
    residence,
    ichraEffectiveOn: offer.ichraEffectiveOn,
    selfOnlyMonthlyAllowance: offer.selfOnlyMonthly,
    annualHouseholdIncome,
    decision,
    snapshot,
  });
}

/** Null when the test reached no conclusion. */
const affordability = (result: EmployeePtcAffordability | Invalid): boolean | null =>
  result.status === 'EVALUATED' && result.outcome.state === 'KNOWN'
    ? result.outcome.affordableForEmployee
    : null;

export const netCostOf = (
  offer: MonthlyOffer,
  own: OwnRecord,
  named: {
    readonly variantId: string;
    readonly variation: VariationKind | null;
    readonly decision: IchraDecision;
  },
  test: EmployeePtcAffordability | Invalid,
  snapshot: PlanSnapshot | null,
): IllustrativeNetCost | Invalid =>
  illustrateNetCost({
    ...offer.period,
    employeeId: offer.employeeId,
    variantId: named.variantId,
    variation: named.variation,
    members: membersIn(offer, own, offer.period),
    coverageEffectiveOn: coverageStart(offer),
    monthlyAllowance: offer.householdMonthly,
    decision: named.decision,
    affordableForEmployee: affordability(test),
    snapshot,
  });

/** All that a comparison needs to know about the employee. Only the employee receives it. */
export interface OwnInputs {
  readonly members: readonly Member[];
  readonly coverageEffectiveOn: string;
  readonly monthlyAllowance: Cents;
  readonly affordableForEmployee: boolean | null;
}

export const ownInputs = (
  offer: MonthlyOffer,
  own: OwnRecord,
  test: EmployeePtcAffordability | Invalid,
): OwnInputs => ({
  members: membersIn(offer, own, offer.period),
  coverageEffectiveOn: coverageStart(offer),
  monthlyAllowance: offer.householdMonthly,
  affordableForEmployee: affordability(test),
});

/** What the employee chooses to look at. None of it is a result. */
export interface ComparisonChoices {
  readonly scenarioIds: readonly string[];
  /** One of the declared multipliers, written as a fraction such as 3/2. */
  readonly multiplier: string;
  readonly decision: Exclude<IchraDecision, 'UNDECIDED'>;
  readonly variation: VariationKind | null;
}

/**
 * What the premiums in a comparison mean. After an opt-out that could lead to a premium tax credit
 * they leave the credit out, because its amount is not estimated.
 */
export type PremiumBasis =
  'AFTER_ALLOWANCE' | 'WITHOUT_ALLOWANCE' | 'WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT';

export interface OwnComparison {
  readonly status: 'COMPARED';
  readonly premiumBasis: PremiumBasis;
  readonly comparison: Comparison;
}

export interface OwnEvaluation {
  readonly status: 'EVALUATED';
  readonly premiumBasis: PremiumBasis;
  /** Set when the employee may not be shown the plan. There is then no evaluation. */
  readonly excluded: ExcludedVariant | null;
  readonly evaluation: Evaluation | null;
}

export const multiplierText = ({ numerator, denominator }: Rational): string =>
  `${String(numerator)}/${String(denominator)}`;

export const declaredMultipliers = (): readonly Rational[] => [
  rational(1n, 1n),
  ...parameter('sensitivity-multipliers', 'RATES').rates.filter(
    (rate) => rate.numerator !== rate.denominator,
  ),
];

interface Setting {
  readonly household: Household;
  readonly eligibility: VariantEligibility;
  readonly premiumBasis: PremiumBasis;
  readonly multiplier: Rational;
}

/** The allowance and the eligibility follow from the decision. The caller cannot state them. */
function settingFor(own: OwnInputs, choices: ComparisonChoices): Setting | Invalid {
  const problems: Problem[] = [];
  const multiplier = declaredMultipliers().find(
    (rate) => multiplierText(rate) === choices.multiplier,
  );
  if (!multiplier) problems.push({ path: 'multiplier', message: 'is not a declared multiplier' });
  if (choices.scenarioIds.length === 0)
    problems.push({ path: 'scenarioIds', message: 'cannot be empty' });
  if (new Set(choices.scenarioIds).size !== choices.scenarioIds.length)
    problems.push({ path: 'scenarioIds', message: 'must not repeat a scenario' });
  for (const id of choices.scenarioIds)
    if (!findScenario(id))
      problems.push({ path: 'scenarioIds', message: `${id} is not a published scenario` });
  if (!multiplier || problems.length > 0) return { status: 'INVALID', problems };
  const optedOut = choices.decision === 'OPTED_OUT';
  const creditPossible = optedOut && own.affordableForEmployee !== true;
  return {
    household: {
      members: own.members,
      coverageEffectiveOn: own.coverageEffectiveOn,
      ...(optedOut ? {} : { monthlyContribution: own.monthlyAllowance }),
    },
    eligibility: {
      ichra: creditPossible ? 'UNAFFORDABLE_AND_OPTED_OUT' : optedOut ? 'AFFORDABLE' : 'ACCEPTED',
      variation: choices.variation,
    },
    premiumBasis: creditPossible
      ? 'WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT'
      : optedOut
        ? 'WITHOUT_ALLOWANCE'
        : 'AFTER_ALLOWANCE',
    multiplier,
  };
}

/** Compares every plan in the snapshot. The server and the browser both call this. */
export function compareForEmployee(
  snapshot: PlanSnapshot,
  own: OwnInputs,
  choices: ComparisonChoices,
): OwnComparison | Invalid {
  const setting = settingFor(own, choices);
  if ('status' in setting) return setting;
  const comparison = compare({
    snapshot,
    household: setting.household,
    eligibility: setting.eligibility,
    scenarios: choices.scenarioIds.flatMap((id) => findScenario(id) ?? []),
    allowedAmountMultiplier: setting.multiplier,
    sensitivityMultipliers: [],
  });
  return comparison.status === 'INVALID'
    ? comparison
    : { status: 'COMPARED', premiumBasis: setting.premiumBasis, comparison };
}

/** One plan in one scenario, with every line. It uses the same household as the comparison. */
export function evaluateForEmployee(
  snapshot: PlanSnapshot,
  own: OwnInputs,
  variantId: string,
  { scenarioId, ...choices }: Omit<ComparisonChoices, 'scenarioIds'> & { scenarioId: string },
): OwnEvaluation | Invalid {
  const setting = settingFor(own, { ...choices, scenarioIds: [scenarioId] });
  if ('status' in setting) return setting;
  const { household, eligibility, premiumBasis, multiplier } = setting;
  const scenario = findScenario(scenarioId);
  const variant = snapshot.variants.find((item) => item.variantId === variantId);
  const reason = variant ? exclusionReason(variant, snapshot.variants, eligibility) : null;
  if (reason !== null)
    return {
      status: 'EVALUATED',
      premiumBasis,
      excluded: { variantId, reason, source: variantExclusions[reason].source },
      evaluation: null,
    };
  if (!scenario) return { status: 'INVALID', problems: [] };
  const evaluation = evaluate({
    snapshot,
    countyFips: snapshot.countyFips,
    variantId,
    household,
    scenario,
    allowedAmountMultiplier: multiplier,
  });
  return evaluation.status === 'INVALID'
    ? evaluation
    : { status: 'EVALUATED', premiumBasis, excluded: null, evaluation };
}
