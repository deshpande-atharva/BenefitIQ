import { rational, type Rational } from '@benefitiq/domain';
import type { AssumptionId } from '../assumptions.ts';
import { ageOn, formatDate, monthsAfter, parseDate } from '../dates.ts';
import { engineVersion, type Invalid } from '../evaluate.ts';
import { cents, reaches, type Cents } from '../numeric.ts';
import { parameters, parameterVersion, type PovertyRegion } from '../parameters.ts';
import type { Gap } from '../types.ts';
import { lookBackMonth, officialLcsp, type Location, type OfficialLcspTable } from './lcsp.ts';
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

/** What the employer uses in place of household income, which it does not know. */
export type IncomeProxy =
  | {
      readonly kind: 'FORM_W2_WAGES';
      /** Box 1 wages for the calendar year. */
      readonly annualWages: Cents;
      readonly monthsEmployed: number;
      /** The test is made after the year ends. Until then the wages are a projection. */
      readonly wages: 'FINAL' | 'PROJECTED';
      /** Whether the required contribution is the same in every month offered in the year. */
      readonly contributionConsistent: boolean;
    }
  | {
      readonly kind: 'RATE_OF_PAY_HOURLY';
      readonly rateOnFirstDayOfPlanYear: Cents;
      readonly lowestRateInMonth: Cents;
    }
  | {
      readonly kind: 'RATE_OF_PAY_SALARIED';
      readonly monthlySalaryOnFirstDayOfPlanYear: Cents;
      readonly salaryReduced: boolean;
    }
  | {
      readonly kind: 'FEDERAL_POVERTY_LINE';
      readonly guidelineYear: number;
      /** Goes by the state in which the employee works. */
      readonly region: PovertyRegion;
    };

export type IncomeProxyKind = IncomeProxy['kind'];
export type LocationBasis = 'RESIDENCE' | 'PRIMARY_WORKSITE';
export type LookBackBasis = 'LOOK_BACK_MONTH' | 'CURRENT_MONTH';

export const incomeProxySources: Readonly<Record<IncomeProxyKind, string>> = {
  FORM_W2_WAGES: '26 CFR 54.4980H-5(e)(2)(ii); proposed 54.4980H-5(f)(5)',
  RATE_OF_PAY_HOURLY: '26 CFR 54.4980H-5(e)(2)(iii); proposed 54.4980H-5(f)(5)',
  RATE_OF_PAY_SALARIED: '26 CFR 54.4980H-5(e)(2)(iii); proposed 54.4980H-5(f)(5)',
  FEDERAL_POVERTY_LINE: '26 CFR 54.4980H-5(e)(2)(iv); proposed 54.4980H-5(f)(5)',
};

/** The hours per month that the rate-of-pay safe harbor assumes. */
const monthlyHours = 130n;

export interface EmployerSafeHarborInput extends MonthInput {
  readonly employeeId: string;
  readonly dateOfBirth: string;
  readonly fullTimeEmployee: boolean;
  readonly applicableLargeEmployer: boolean;
  /** The first day on which the ICHRA can take effect for the employee in the plan year. */
  readonly ichraEffectiveOn: string;
  readonly selfOnlyMonthlyAllowance: Cents;
  readonly locationBasis: LocationBasis;
  readonly residence: Location;
  /** Null for remote work with no site to report to. The rule then uses the residence. */
  readonly worksite: Location | null;
  readonly lookBack: LookBackBasis;
  readonly proxy: IncomeProxy;
  readonly tables: readonly OfficialLcspTable[];
}

export type EmployerSafeHarborOutcome =
  | {
      readonly state: 'KNOWN';
      readonly safeHarborMet: boolean;
      readonly lcspMonthly: Cents;
      readonly allowanceMonthly: Cents;
      readonly requiredContributionMonthly: Cents;
      /** The monthly income proxy times the percentage, as an exact fraction of a cent. */
      readonly limitMonthlyExact: string;
      readonly highestPassingContributionMonthly: Cents;
    }
  | {
      readonly state: 'NOT_APPLICABLE';
      readonly reason: 'EMPLOYEE_NOT_FULL_TIME' | 'EMPLOYER_NOT_LARGE';
      readonly source: string;
    }
  | { readonly state: 'UNKNOWN' | 'UNSUPPORTED'; readonly gaps: readonly Gap[] };

export const safeHarborNotice =
  'An unmet safe harbor does not show that the offer is unaffordable or that an employer payment is due. The location and look-back rules come from proposed regulations that employers may rely on.';

/** Whether the employer meets one affordability safe harbor for one employee and month. */
export interface EmployerSafeHarborAffordability {
  readonly status: 'EVALUATED';
  readonly testType: 'EMPLOYER_SAFE_HARBOR';
  readonly label: 'Estimate from synthetic workforce data';
  readonly employeeId: string;
  readonly outcome: EmployerSafeHarborOutcome;
  readonly notice: typeof safeHarborNotice;
  readonly assumptions: readonly AssumptionId[];
  readonly stamp: DeterminationStamp & {
    readonly location: LocationStamp<LocationBasis | 'RESIDENCE_FOR_REMOTE_WORK'>;
    readonly age: AgeStamp<'FIRST_DAY_OF_PLAN_YEAR' | 'FIRST_DAY_ICHRA_CAN_TAKE_EFFECT'>;
    readonly lookBack: { readonly basis: LookBackBasis; readonly premiumMonth: string };
    readonly safeHarbor: {
      readonly proxy: IncomeProxyKind;
      readonly parameterId: string | null;
      readonly wages: 'FINAL' | 'PROJECTED' | null;
      readonly source: string;
    };
    readonly source: 'Proposed 26 CFR 54.4980H-5(f), 84 FR 51471';
  };
}

const outcomeGap = (
  reason: Gap['reason'],
  state: 'UNKNOWN' | 'UNSUPPORTED' = 'UNSUPPORTED',
): { gap: Gap } => ({ gap: gap('incomeProxy', reason, state) });

/** The guidelines must have been in effect at some time in the six months before the plan year. */
function povertyGuideline(
  { guidelineYear, region }: { guidelineYear: number; region: PovertyRegion },
  planYearStartsOn: string,
): { monthly: Rational; parameterId: string } | { gap: Gap } {
  const entryFor = (year: number) =>
    parameters.find(
      (item) => item.id === `poverty-guideline-${region.toLowerCase()}-${String(year)}`,
    );
  const entry = entryFor(guidelineYear);
  if (entry?.value.unit !== 'CENTS' || entry.effectiveOn === undefined)
    return outcomeGap('PARAMETER_NOT_LOADED', 'UNKNOWN');
  const start = parseDate(planYearStartsOn);
  const windowStart = start ? formatDate(monthsAfter(start, -6)) : planYearStartsOn;
  const replacedOn = entryFor(guidelineYear + 1)?.effectiveOn;
  if (
    entry.effectiveOn >= planYearStartsOn ||
    (replacedOn !== undefined && replacedOn <= windowStart)
  )
    return outcomeGap('POVERTY_GUIDELINE_NOT_IN_EFFECT');
  return { monthly: rational(entry.value.amount, 12n), parameterId: entry.id };
}

/** The monthly amount that stands in for income, or the reason there is none. */
function monthlyProxy(
  proxy: IncomeProxy,
  planYearStartsOn: string,
): { monthly: Rational; parameterId: string | null } | { gap: Gap } {
  switch (proxy.kind) {
    case 'FORM_W2_WAGES':
      if (!planYearStartsOn.endsWith('-01-01')) return outcomeGap('W2_PLAN_YEAR_NOT_CALENDAR');
      if (!proxy.contributionConsistent) return outcomeGap('W2_CONTRIBUTION_NOT_CONSISTENT');
      // Wages are scaled to the months offered, over which the contribution is also summed.
      return {
        monthly: rational(proxy.annualWages, BigInt(proxy.monthsEmployed)),
        parameterId: null,
      };
    case 'RATE_OF_PAY_HOURLY': {
      const { rateOnFirstDayOfPlanYear: first, lowestRateInMonth: lowest } = proxy;
      return {
        monthly: rational((lowest < first ? lowest : first) * monthlyHours, 1n),
        parameterId: null,
      };
    }
    case 'RATE_OF_PAY_SALARIED':
      return proxy.salaryReduced
        ? outcomeGap('SALARY_REDUCED')
        : { monthly: rational(proxy.monthlySalaryOnFirstDayOfPlanYear, 1n), parameterId: null };
    case 'FEDERAL_POVERTY_LINE':
      return povertyGuideline(proxy, planYearStartsOn);
  }
}

const proxyAmounts = (proxy: IncomeProxy): Record<string, bigint> =>
  Object.fromEntries(
    Object.entries(proxy).filter(
      (entry): entry is [string, bigint] => typeof entry[1] === 'bigint',
    ),
  );

export function testEmployerSafeHarbor(
  input: EmployerSafeHarborInput,
): EmployerSafeHarborAffordability | Invalid {
  const read = readMonth(input);
  if (Array.isArray(read)) return { status: 'INVALID', problems: read };
  const { start, effectiveTo } = read;
  const { proxy, planYearStartsOn, monthStartsOn, ichraEffectiveOn } = input;
  const problems = amountProblems({
    selfOnlyMonthlyAllowance: input.selfOnlyMonthlyAllowance,
    ...proxyAmounts(proxy),
  });
  if (
    proxy.kind === 'FORM_W2_WAGES' &&
    !(
      Number.isInteger(proxy.monthsEmployed) &&
      proxy.monthsEmployed >= 1 &&
      proxy.monthsEmployed <= 12
    )
  )
    problems.push({ path: 'monthsEmployed', message: 'must be an integer from 1 to 12' });
  const effective = parseDate(ichraEffectiveOn);
  if (!effective || ichraEffectiveOn > monthStartsOn)
    problems.push({ path: 'ichraEffectiveOn', message: 'must not be after this month begins' });
  const joinedLater = effective !== null && ichraEffectiveOn > planYearStartsOn;
  const ageDate = joinedLater ? effective : start;
  const birth = parseDate(input.dateOfBirth);
  const age = birth ? ageOn(birth, ageDate) : -1;
  if (age < 0 || age > 130)
    problems.push({ path: 'dateOfBirth', message: 'gives an impossible age' });
  if (problems.length > 0) return { status: 'INVALID', problems };

  const location =
    input.locationBasis === 'RESIDENCE'
      ? ({ basis: 'RESIDENCE', ...input.residence } as const)
      : input.worksite
        ? ({ basis: 'PRIMARY_WORKSITE', ...input.worksite } as const)
        : ({ basis: 'RESIDENCE_FOR_REMOTE_WORK', ...input.residence } as const);
  const lookBack = input.lookBack === 'LOOK_BACK_MONTH';
  const premiumMonth = lookBack ? formatDate(lookBackMonth(start)) : monthStartsOn;
  const lcsp = officialLcsp(
    input.tables,
    parseDate(premiumMonth)?.year ?? start.year,
    lookBack ? planYearStartsOn : monthStartsOn,
    location,
    age,
  );
  const percentage = requiredContributionPercentage(start);
  const income = monthlyProxy(proxy, planYearStartsOn);

  const outcome = ((): EmployerSafeHarborOutcome => {
    if (!input.applicableLargeEmployer)
      return {
        state: 'NOT_APPLICABLE',
        reason: 'EMPLOYER_NOT_LARGE',
        source: 'Proposed 26 CFR 54.4980H-5(f)(2); 26 CFR 54.4980H-1(a)(4)',
      };
    if (!input.fullTimeEmployee)
      return {
        state: 'NOT_APPLICABLE',
        reason: 'EMPLOYEE_NOT_FULL_TIME',
        source: 'Proposed 26 CFR 54.4980H-5(f)(2)',
      };
    const gaps = [
      ...(lcsp.state === 'UNKNOWN' ? [gap('lcsp', lcsp.reason)] : []),
      ...(percentage ? [] : [gap('percentage', 'PARAMETER_NOT_LOADED')]),
      ...('gap' in income ? [income.gap] : []),
    ];
    if (lcsp.state === 'UNKNOWN' || !percentage || 'gap' in income)
      return {
        state: gaps.some((item) => item.state === 'UNSUPPORTED') ? 'UNSUPPORTED' : 'UNKNOWN',
        gaps,
      };
    const allowance = input.selfOnlyMonthlyAllowance;
    const required = cents(lcsp.monthly > allowance ? lcsp.monthly - allowance : 0n);
    const limit = limitOf(income.monthly, percentage.rate);
    return {
      state: 'KNOWN',
      safeHarborMet: reaches(limit, required),
      lcspMonthly: lcsp.monthly,
      allowanceMonthly: allowance,
      requiredContributionMonthly: required,
      limitMonthlyExact: `${String(limit.numerator)}/${String(limit.denominator)}`,
      highestPassingContributionMonthly: highestPassing(limit),
    };
  })();

  return {
    status: 'EVALUATED',
    testType: 'EMPLOYER_SAFE_HARBOR',
    label: 'Estimate from synthetic workforce data',
    employeeId: input.employeeId,
    outcome,
    notice: safeHarborNotice,
    assumptions: [
      location.basis === 'PRIMARY_WORKSITE'
        ? 'WORKSITE_CHANGE_DATE'
        : 'RESIDENCE_ON_FIRST_OF_MONTH',
    ],
    stamp: {
      engineVersion,
      parameterVersion,
      planYearStartsOn,
      effectiveFrom: monthStartsOn,
      effectiveTo,
      lcsp: lcsp.state === 'KNOWN' ? lcsp.source : null,
      percentage: percentage?.stamp ?? null,
      location: { ...location, ratingArea: lcsp.state === 'KNOWN' ? lcsp.ratingArea : null },
      age: {
        basis: joinedLater ? 'FIRST_DAY_ICHRA_CAN_TAKE_EFFECT' : 'FIRST_DAY_OF_PLAN_YEAR',
        on: formatDate(ageDate),
        age,
      },
      lookBack: { basis: input.lookBack, premiumMonth },
      safeHarbor: {
        proxy: proxy.kind,
        parameterId: 'gap' in income ? null : income.parameterId,
        wages: proxy.kind === 'FORM_W2_WAGES' ? proxy.wages : null,
        source: incomeProxySources[proxy.kind],
      },
      source: 'Proposed 26 CFR 54.4980H-5(f), 84 FR 51471',
    },
  };
}
