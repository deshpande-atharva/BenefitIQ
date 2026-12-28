import { rational } from '@benefitiq/domain';
import type { AssumptionId } from '../assumptions.ts';
import { missing } from '../amount.ts';
import { ageOn, formatDate, parseDate } from '../dates.ts';
import { engineVersion, type Invalid } from '../evaluate.ts';
import { cents, reaches, type Cents } from '../numeric.ts';
import { parameterVersion } from '../parameters.ts';
import type { Amount, Gap, PlanSnapshot } from '../types.ts';

import { derivedLcsp, type Location } from './lcsp.ts';
import {
  amountProblems,
  gap,
  highestPassing,
  limitOf,
  readMonth,
  requiredContributionPercentage,
  type AgeStamp,
  type DeterminationStamp,
  type LocationStamp,
  type MonthInput,
} from './stamp.ts';

export type IchraDecision = 'ACCEPTED' | 'OPTED_OUT' | 'UNDECIDED';

export interface EmployeePtcInput extends MonthInput {
  readonly employeeId: string;
  readonly dateOfBirth: string;
  /** Where the employee lives on the first day of the month. */
  readonly residence: Location;
  /** The first day of the month in which the ICHRA first covers the employee in the plan year. */
  readonly ichraEffectiveOn: string;
  /** For the employee alone, even when the offer also covers dependents. */
  readonly selfOnlyMonthlyAllowance: Cents;
  /** Expected for the year. Always synthetic. */
  readonly annualHouseholdIncome: Cents;
  readonly decision: IchraDecision;
  /** The county's plans for the calendar year of the month. Null when they are not loaded. */
  readonly snapshot: PlanSnapshot | null;
}

export const ptcConsequences = {
  BARRED_BY_ACCEPTANCE: {
    statement: 'No premium tax credit for a month in which the ICHRA covers the employee.',
    source: '26 CFR 1.36B-2(c)(3)(i)(B); 26 CFR 54.9802-4(c)(6)(ii)(D)',
  },
  BARRED_BY_AFFORDABILITY: {
    statement: 'No premium tax credit for the month, because the ICHRA is affordable.',
    source: '26 CFR 1.36B-2(c)(3)(i)(B) and (c)(5)(i)',
  },
  POSSIBLE_AFTER_OPT_OUT: {
    statement:
      'The ICHRA does not rule out a premium tax credit for the month, because it is unaffordable and the employee opted out. Other requirements still apply.',
    source: '26 CFR 1.36B-2(c)(3)(i)(B)',
  },
  POSSIBLE_ONLY_WITH_OPT_OUT: {
    statement:
      'The ICHRA is unaffordable. It rules out a premium tax credit unless the employee opts out. Other requirements still apply.',
    source: '26 CFR 1.36B-2(c)(3)(i)(B)',
  },
  NOT_DETERMINED: {
    statement: 'The effect on the premium tax credit is not known, because affordability is not.',
    source: '26 CFR 1.36B-2(c)(3)(i)(B)',
  },
} as const;

export type PtcConsequenceId = keyof typeof ptcConsequences;

export type EmployeePtcOutcome =
  | {
      readonly state: 'KNOWN';
      readonly affordableForEmployee: boolean;
      readonly lcspMonthly: Cents;
      readonly allowanceMonthly: Cents;
      readonly requiredContributionMonthly: Cents;
      /** One twelfth of household income times the percentage, as an exact fraction of a cent. */
      readonly limitMonthlyExact: string;
      readonly highestPassingContributionMonthly: Cents;
    }
  | { readonly state: 'UNKNOWN'; readonly gaps: readonly Gap[] };

/** Whether the ICHRA is affordable for the employee under the premium tax credit rules. */
export interface EmployeePtcAffordability {
  readonly status: 'EVALUATED';
  readonly testType: 'EMPLOYEE_PREMIUM_TAX_CREDIT';
  readonly label: 'Estimate from synthetic household data';
  readonly employeeId: string;
  readonly outcome: EmployeePtcOutcome;
  readonly consequence: {
    readonly id: PtcConsequenceId;
  } & (typeof ptcConsequences)[PtcConsequenceId];
  readonly premiumTaxCredit: Amount;
  readonly assumptions: readonly AssumptionId[];
  readonly stamp: DeterminationStamp & {
    readonly location: LocationStamp<'RESIDENCE'>;
    readonly age: AgeStamp<'EXCHANGE_COVERAGE_START'>;
    readonly incomeMeasure: 'HOUSEHOLD_INCOME';
    /** No employer safe harbor takes part in this test. */
    readonly safeHarbor: 'NONE';
    readonly source: '26 CFR 1.36B-2(c)(5)';
  };
}

export const ptcNotModeled = (): Amount =>
  missing('UNSUPPORTED', 'premiumTaxCredit', 'PTC_ESTIMATE_NOT_MODELED');

function consequenceOf(decision: IchraDecision, outcome: EmployeePtcOutcome): PtcConsequenceId {
  if (decision === 'ACCEPTED') return 'BARRED_BY_ACCEPTANCE';
  if (outcome.state === 'UNKNOWN') return 'NOT_DETERMINED';
  if (outcome.affordableForEmployee) return 'BARRED_BY_AFFORDABILITY';
  return decision === 'OPTED_OUT' ? 'POSSIBLE_AFTER_OPT_OUT' : 'POSSIBLE_ONLY_WITH_OPT_OUT';
}

export function testEmployeePtcAffordability(
  input: EmployeePtcInput,
): EmployeePtcAffordability | Invalid {
  const read = readMonth(input);
  if (Array.isArray(read)) return { status: 'INVALID', problems: read };
  const { start, month, effectiveTo } = read;
  const birth = parseDate(input.dateOfBirth);
  const effective = parseDate(input.ichraEffectiveOn);
  const problems = amountProblems({
    selfOnlyMonthlyAllowance: input.selfOnlyMonthlyAllowance,
    annualHouseholdIncome: input.annualHouseholdIncome,
  });
  if (effective?.day !== 1 || input.ichraEffectiveOn > input.monthStartsOn)
    problems.push({
      path: 'ichraEffectiveOn',
      message: 'must be the first day of this month or an earlier one',
    });
  // Exchange rates follow the calendar year, whatever the plan year of the ICHRA.
  const newYear = { year: month.year, month: 1, day: 1 };
  const ageDate = effective && formatDate(newYear) < input.ichraEffectiveOn ? effective : newYear;
  const age = birth ? ageOn(birth, ageDate) : -1;
  if (age < 0 || age > 130)
    problems.push({ path: 'dateOfBirth', message: 'gives an impossible age' });
  if (problems.length > 0) return { status: 'INVALID', problems };

  const { snapshot, residence, decision } = input;
  const percentage = requiredContributionPercentage(start);
  const lcsp =
    snapshot?.planYear !== month.year
      ? ({ state: 'UNKNOWN', reason: 'PLAN_DATA_NOT_LOADED' } as const)
      : snapshot.countyFips !== residence.countyFips
        ? ({ state: 'UNKNOWN', reason: 'COUNTY_NOT_IN_SNAPSHOT' } as const)
        : derivedLcsp(snapshot, age, input.monthStartsOn);
  const gaps = [
    ...(lcsp.state === 'UNKNOWN' ? [gap('lcsp', lcsp.reason)] : []),
    ...(percentage ? [] : [gap('percentage', 'PARAMETER_NOT_LOADED')]),
  ];
  let outcome: EmployeePtcOutcome = { state: 'UNKNOWN', gaps };
  if (lcsp.state === 'KNOWN' && percentage) {
    const allowance = input.selfOnlyMonthlyAllowance;
    const required = cents(lcsp.monthly > allowance ? lcsp.monthly - allowance : 0n);
    const limit = limitOf(rational(input.annualHouseholdIncome, 12n), percentage.rate);
    outcome = {
      state: 'KNOWN',
      affordableForEmployee: reaches(limit, required),
      lcspMonthly: lcsp.monthly,
      allowanceMonthly: allowance,
      requiredContributionMonthly: required,
      limitMonthlyExact: `${String(limit.numerator)}/${String(limit.denominator)}`,
      highestPassingContributionMonthly: highestPassing(limit),
    };
  }
  const id = consequenceOf(decision, outcome);
  return {
    status: 'EVALUATED',
    testType: 'EMPLOYEE_PREMIUM_TAX_CREDIT',
    label: 'Estimate from synthetic household data',
    employeeId: input.employeeId,
    outcome,
    consequence: { id, ...ptcConsequences[id] },
    premiumTaxCredit: ptcNotModeled(),
    assumptions: ['PTC_AGE_DATE', 'PTC_LCSP_IN_COUNTY', 'RESIDENCE_ON_FIRST_OF_MONTH'],
    stamp: {
      engineVersion,
      parameterVersion,
      planYearStartsOn: input.planYearStartsOn,
      effectiveFrom: input.monthStartsOn,
      effectiveTo,
      lcsp: lcsp.state === 'KNOWN' ? lcsp.source : null,
      percentage: percentage?.stamp ?? null,
      location: {
        basis: 'RESIDENCE',
        ...residence,
        ratingArea: lcsp.state === 'KNOWN' ? lcsp.ratingArea : null,
      },
      age: { basis: 'EXCHANGE_COVERAGE_START', on: formatDate(ageDate), age },
      incomeMeasure: 'HOUSEHOLD_INCOME',
      safeHarbor: 'NONE',
      source: '26 CFR 1.36B-2(c)(5)',
    },
  };
}
