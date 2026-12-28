import { known, missing } from '../amount.ts';
import type { AssumptionId } from '../assumptions.ts';
import { exclusionReason, type VariationKind } from '../eligibility.ts';
import { engineVersion, type Invalid } from '../evaluate.ts';
import type { Cents } from '../numeric.ts';
import { parameterVersion } from '../parameters.ts';
import { computePremium } from '../premium.ts';
import type { Amount, Household, Member, PlanSnapshot, ReasonCode } from '../types.ts';
import { validateHousehold } from '../validate.ts';
import type { IchraDecision } from './employee-ptc.ts';
import { ptcNotModeled } from './employee-ptc.ts';
import { amountProblems, readMonth, type MonthInput } from './stamp.ts';

export interface IllustrativeNetCostInput extends MonthInput {
  readonly employeeId: string;
  /** The plan that the employee names. The result never mentions another one. */
  readonly variantId: string;
  readonly members: readonly Member[];
  /** The first day of coverage in the calendar year. It fixes ages and premiums for the year. */
  readonly coverageEffectiveOn: string;
  /** For the people covered, so it may exceed the self-only amount. */
  readonly monthlyAllowance: Cents;
  readonly decision: IchraDecision;
  /**
   * What the employee test found for the same month. Null when it reached no conclusion. After an
   * opt-out it decides whether a premium tax credit can be ruled out.
   */
  readonly affordableForEmployee: boolean | null;
  /** Only for a variation that an Exchange determined. */
  readonly variation: VariationKind | null;
  readonly snapshot: PlanSnapshot | null;
}

/** What a named plan would cost the employee after the allowance. It determines nothing. */
export interface IllustrativeNetCost {
  readonly status: 'EVALUATED';
  readonly testType: 'ILLUSTRATIVE_NET_COST';
  readonly label: 'Illustration only. This is not an affordability determination.';
  readonly employeeId: string;
  readonly variantId: string;
  readonly decision: IchraDecision;
  readonly grossMonthly: Amount;
  readonly allowanceUsedMonthly: Amount;
  readonly netMonthly: Amount;
  /** From the first day of coverage to December. */
  readonly netAnnual: Amount;
  readonly monthsInAnnual: number;
  readonly assumptions: readonly AssumptionId[];
  readonly stamp: {
    readonly engineVersion: string;
    readonly parameterVersion: string;
    readonly planYearStartsOn: string;
    readonly effectiveFrom: string;
    readonly effectiveTo: string;
    readonly datasetVersionId: string | null;
    readonly dataLabel: 'derived from Exchange PUFs';
    readonly countyFips: string | null;
    readonly ratingArea: number | null;
    readonly ageOn: string;
    readonly lcsp: 'NOT_USED';
    readonly percentage: 'NOT_USED';
    readonly safeHarbor: 'NONE';
  };
}

export function illustrateNetCost(input: IllustrativeNetCostInput): IllustrativeNetCost | Invalid {
  const read = readMonth(input);
  if (Array.isArray(read)) return { status: 'INVALID', problems: read };
  const { snapshot, variantId, decision, monthlyAllowance, coverageEffectiveOn } = input;
  const optedOut = decision === 'OPTED_OUT';
  const household: Household = {
    members: input.members,
    coverageEffectiveOn,
    // An employee who opts out gives up the allowance.
    ...(optedOut ? {} : { monthlyContribution: monthlyAllowance }),
  };
  const problems = [
    ...amountProblems({ monthlyAllowance }),
    ...validateHousehold(household, read.month.year),
  ];
  if (coverageEffectiveOn > input.monthStartsOn)
    problems.push({ path: 'coverageEffectiveOn', message: 'must not be after this month' });
  if (problems.length > 0) return { status: 'INVALID', problems };

  const used = new Set<AssumptionId>();
  const variant = snapshot?.variants.find((item) => item.variantId === variantId);
  const premium =
    variant && snapshot?.planYear === read.month.year
      ? computePremium(variant, household, (id) => used.add(id))
      : null;
  // An affordable ICHRA rules out the credit even after an opt-out. Otherwise it may apply.
  const creditPossible = optedOut && input.affordableForEmployee !== true;
  const amounts = ((): Pick<
    IllustrativeNetCost,
    'grossMonthly' | 'allowanceUsedMonthly' | 'netMonthly' | 'netAnnual'
  > => {
    const all = (amount: Amount) => ({
      grossMonthly: amount,
      allowanceUsedMonthly: amount,
      netMonthly: amount,
      netAnnual: amount,
    });
    const unsupported = (reason: ReasonCode) => all(missing('UNSUPPORTED', 'premium', reason));
    if (snapshot?.planYear !== read.month.year)
      return all(missing('UNKNOWN', 'premium', 'PLAN_DATA_NOT_LOADED'));
    if (!variant || !premium) return unsupported('PLAN_NOT_OFFERED_IN_COUNTY');
    const eligibility = {
      ichra: creditPossible ? 'UNAFFORDABLE_AND_OPTED_OUT' : optedOut ? 'AFFORDABLE' : 'ACCEPTED',
      variation: input.variation,
    } as const;
    if (exclusionReason(variant, snapshot.variants, eligibility) !== null)
      return unsupported('VARIANT_NOT_ELIGIBLE');
    if (premium.state !== 'KNOWN') return all({ state: 'UNSUPPORTED', gaps: premium.gaps });
    if (creditPossible)
      return {
        grossMonthly: known(premium.grossMonthly),
        allowanceUsedMonthly: ptcNotModeled(),
        netMonthly: ptcNotModeled(),
        netAnnual: ptcNotModeled(),
      };
    return {
      grossMonthly: known(premium.grossMonthly),
      allowanceUsedMonthly: known(premium.contributionMonthly),
      netMonthly: known(premium.netMonthly),
      netAnnual: known(premium.netAnnual),
    };
  })();
  return {
    status: 'EVALUATED',
    testType: 'ILLUSTRATIVE_NET_COST',
    label: 'Illustration only. This is not an affordability determination.',
    employeeId: input.employeeId,
    variantId,
    decision,
    ...amounts,
    monthsInAnnual: 13 - Number.parseInt(coverageEffectiveOn.slice(5, 7), 10),
    assumptions: [...used].sort(),
    stamp: {
      engineVersion,
      parameterVersion,
      planYearStartsOn: input.planYearStartsOn,
      effectiveFrom: input.monthStartsOn,
      effectiveTo: read.effectiveTo,
      datasetVersionId: snapshot?.datasetVersionId ?? null,
      dataLabel: 'derived from Exchange PUFs',
      countyFips: snapshot?.countyFips ?? null,
      ratingArea: snapshot?.ratingArea ?? null,
      ageOn: coverageEffectiveOn,
      lcsp: 'NOT_USED',
      percentage: 'NOT_USED',
      safeHarbor: 'NONE',
    },
  };
}
