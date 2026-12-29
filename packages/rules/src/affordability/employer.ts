import { ageOn, formatDate, monthsAfter, parseDate, type CalendarDate } from '../dates.ts';
import type { Invalid } from '../evaluate.ts';
import { zero, type Cents } from '../numeric.ts';
import type { PovertyRegion } from '../parameters.ts';
import type { Problem } from '../types.ts';
import { resolveInput, valueOn, type Dated, type Period } from './cadence.ts';
import { worksiteChangeAppliesOn, type Location, type OfficialLcspTable } from './lcsp.ts';
import {
  belongsTo,
  offeredAllowance,
  offeredIchra,
  validatePolicy,
  type ClassMember,
  type IchraPolicy,
  type PolicyValidation,
} from './policy.ts';
import {
  testEmployerSafeHarbor,
  type EmployerSafeHarborAffordability,
  type EmployerSafeHarborInput,
  type IncomeProxy,
  type LocationBasis,
  type LookBackBasis,
} from './safe-harbor.ts';
import { amountProblems, readMonth } from './stamp.ts';

export interface Worksite extends Location {
  readonly id: string;
  readonly name: string;
  /** Written as the state and the area, such as WI-2. */
  readonly ratingArea: string;
}

export interface Employment {
  readonly fullTime: boolean;
  readonly salaried: boolean;
  readonly seasonal: boolean;
  readonly inWaitingPeriod: boolean;
  readonly nonResidentAlien: boolean;
  readonly temporaryPlacement: boolean;
  readonly bargainingUnit: string | null;
}

/** What an employer holds about an employee. It has no household data. */
export interface EmployerRecord {
  readonly id: string;
  readonly dateOfBirth: string;
  readonly hiredOn: string;
  /** The first day on which the ICHRA can take effect for the employee in the plan year. */
  readonly ichraEffectiveOn: string;
  readonly dependentCount: readonly Dated<number>[];
  readonly employment: readonly Dated<Employment>[];
  readonly homeOfRecord: readonly Dated<Location>[];
  /** Where work at a site begins. Null for remote work with no site to report to. */
  readonly worksite: readonly Dated<string | null>[];
  readonly pay:
    | { readonly kind: 'HOURLY'; readonly rate: readonly Dated<Cents>[] }
    | { readonly kind: 'SALARIED'; readonly monthly: readonly Dated<Cents>[] };
  readonly w2: {
    readonly annualWages: Cents;
    readonly monthsEmployed: number;
    readonly wages: 'FINAL' | 'PROJECTED';
  };
}

/** What the employer fixes before the plan year starts. */
export interface PlanYearTerms {
  readonly planYearStartsOn: string;
  /** Average full-time employees with equivalents in the calendar year before the plan year. */
  readonly precedingYearFullTimeEquivalents: number;
  readonly employeesExpected: number;
  /** The guidelines the employer chose before the plan year. */
  readonly povertyGuideline: { readonly year: number; readonly region: PovertyRegion };
}

export interface Employer extends PlanYearTerms {
  readonly worksites: readonly Worksite[];
  readonly employees: readonly EmployerRecord[];
}

export interface EmployerInput {
  readonly employer: Employer;
  /** Amendments after the plan year starts do not change that year. */
  readonly policies: readonly Dated<IchraPolicy>[];
  readonly monthStartsOn: string;
  readonly lookBack: LookBackBasis;
  readonly locationBases: readonly LocationBasis[];
  readonly tables: readonly OfficialLcspTable[];
}

/** What the policy offers one employee in one month. */
export interface MonthlyOffer {
  readonly employeeId: string;
  readonly dateOfBirth: string;
  readonly period: Period;
  readonly member: ClassMember;
  readonly home: Location;
  readonly worksite: Worksite | null;
  readonly selfOnlyMonthly: Cents;
  readonly householdMonthly: Cents;
  readonly ichraEffectiveOn: string;
}

export interface OfferResult {
  readonly classId: string;
  /** Null when the class is not offered the ICHRA. */
  readonly offer: MonthlyOffer | null;
}

export interface EmployerAssessment {
  readonly employeeId: string;
  readonly classId: string | null;
  /** What the amounts below follow from. */
  readonly monthly: MonthlyOffer | null;
  /** Null when the employee is not offered the ICHRA this month. */
  readonly offer: {
    readonly selfOnlyMonthly: Cents;
    readonly householdMonthly: Cents;
    readonly employerSafeHarbors: readonly (EmployerSafeHarborAffordability | Invalid)[];
  } | null;
}

export type EmployerResult =
  | Invalid
  | {
      readonly status: 'ASSESSED';
      readonly policyId: string;
      readonly policy: Extract<PolicyValidation, { status: 'VALIDATED' }>;
      readonly employees: readonly EmployerAssessment[];
    };

/** An employer with at least this many full-time employees and equivalents is a large one. */
export const largeEmployerThreshold = 50;

/** The site whose rating area counts on a date. A change of site counts from a later month. */
export function primaryWorksite(
  { worksite }: Pick<EmployerRecord, 'worksite'>,
  { planYearStartsOn, monthStartsOn }: Period,
): string | null {
  // A site assigned by the start of the plan year, or as the first one, counts at once.
  const counted = worksite.map((entry, index): Dated<string | null> => {
    const start = parseDate(entry.from);
    return index === 0 || entry.from <= planYearStartsOn || !start
      ? entry
      : { from: worksiteChangeAppliesOn(start), value: entry.value };
  });
  return resolveInput('worksite', counted, { planYearStartsOn, monthStartsOn }) ?? null;
}

type Site = Pick<Employer, 'planYearStartsOn' | 'worksites'>;

function memberOn(
  employee: EmployerRecord,
  worksites: readonly Worksite[],
  period: Period,
  ageDate: CalendarDate,
): ClassMember | null {
  const employment = resolveInput('employment', employee.employment, period);
  const birth = parseDate(employee.dateOfBirth);
  if (!employment || !birth) return null;
  const site = primaryWorksite(employee, period);
  return {
    id: employee.id,
    hiredOn: employee.hiredOn,
    age: ageOn(birth, ageDate),
    dependents: resolveInput('dependents', employee.dependentCount, period) ?? 0,
    ...employment,
    ratingArea: worksites.find((item) => item.id === site)?.ratingArea ?? null,
  };
}

const laterOf = (first: string, second: string) => (first > second ? first : second);

/** Problems of one record. Each path starts with the name of a field. */
export function recordProblems(employee: EmployerRecord, site: Site): Problem[] {
  const problems: Problem[] = [];
  const report = (path: string, message: string) => problems.push({ path, message });
  const { planYearStartsOn } = site;
  for (const field of ['dateOfBirth', 'hiredOn', 'ichraEffectiveOn'] as const)
    if (!parseDate(employee[field])) report(field, 'must be a real date written YYYY-MM-DD');
  // The age that fixes an allowance is the one on this day.
  const start = parseDate(laterOf(employee.ichraEffectiveOn, planYearStartsOn));
  const birth = parseDate(employee.dateOfBirth);
  if (start && birth && (ageOn(birth, start) < 0 || ageOn(birth, start) > 130))
    report('dateOfBirth', 'gives an impossible age');
  if (start?.day !== 1) report('ichraEffectiveOn', 'must be the first day of a month');
  const pay = employee.pay.kind === 'HOURLY' ? employee.pay.rate : employee.pay.monthly;
  const from = laterOf(employee.hiredOn, planYearStartsOn);
  problems.push(
    ...historyProblems(
      {
        dependentCount: employee.dependentCount,
        employment: employee.employment,
        homeOfRecord: employee.homeOfRecord,
        worksite: employee.worksite,
        pay,
      },
      from,
    ),
  );
  if (
    employee.worksite.some(
      ({ value }) => value !== null && !site.worksites.some(({ id }) => id === value),
    )
  )
    report('worksite', 'is not a worksite of the employer');
  for (const [place, { value }] of pay.entries())
    for (const { message } of amountProblems({ pay: value }))
      report(`pay.${String(place)}`, message);
  return problems;
}

export function historyProblems(
  histories: Readonly<Record<string, readonly Dated<unknown>[]>>,
  from: string,
): Problem[] {
  const problems: Problem[] = [];
  for (const [path, history] of Object.entries(histories)) {
    if (history.some((entry) => !parseDate(entry.from)))
      problems.push({ path, message: 'has a date that does not exist' });
    if (history.some((entry, place) => place > 0 && entry.from <= (history[place - 1]?.from ?? '')))
      problems.push({ path, message: 'must be in date order' });
    if (valueOn(history, from) === undefined)
      problems.push({ path, message: 'has no value when the offer starts' });
  }
  return problems;
}

/** Finds the class and the allowance of one employee. Null when no class of the policy fits. */
export function offerIn(
  policy: IchraPolicy,
  employee: EmployerRecord,
  { planYearStartsOn, worksites }: Site,
  monthStartsOn: string,
): OfferResult | null {
  const period: Period = { planYearStartsOn, monthStartsOn };
  const ichraEffectiveOn = laterOf(employee.ichraEffectiveOn, planYearStartsOn);
  const ageDate = parseDate(ichraEffectiveOn);
  if (!ageDate || monthStartsOn < ichraEffectiveOn) return null;
  const member = memberOn(employee, worksites, period, ageDate);
  const employeeClass = member && policy.classes.find((item) => belongsTo(item, member));
  if (!employeeClass) return null;
  const home = resolveInput('residence', employee.homeOfRecord, period);
  const selfOnlyMonthly = offeredAllowance(employeeClass, member, 0);
  if (!offeredIchra(employeeClass, member) || selfOnlyMonthly === null || !home)
    return { classId: employeeClass.id, offer: null };
  const siteId = primaryWorksite(employee, period);
  return {
    classId: employeeClass.id,
    offer: {
      employeeId: employee.id,
      dateOfBirth: employee.dateOfBirth,
      period,
      member,
      home,
      worksite: worksites.find((item) => item.id === siteId) ?? null,
      selfOnlyMonthly,
      householdMonthly:
        offeredAllowance(employeeClass, member, member.dependents) ?? selfOnlyMonthly,
      ichraEffectiveOn,
    },
  };
}

function payProxy(employee: EmployerRecord, period: Period): IncomeProxy | null {
  const firstDay = laterOf(period.planYearStartsOn, employee.ichraEffectiveOn);
  const month = parseDate(period.monthStartsOn);
  if (!month) return null;
  const next = formatDate(monthsAfter(month, 1));
  const during = (history: readonly Dated<Cents>[], from: string) => [
    ...[valueOn(history, from)].filter((value) => value !== undefined),
    ...history.filter((entry) => entry.from > from && entry.from < next).map(({ value }) => value),
  ];
  const { pay } = employee;
  if (pay.kind === 'HOURLY') {
    const first = valueOn(pay.rate, firstDay);
    const rates = during(pay.rate, period.monthStartsOn);
    if (first === undefined) return null;
    return {
      kind: 'RATE_OF_PAY_HOURLY',
      rateOnFirstDayOfPlanYear: first,
      lowestRateInMonth: rates.reduce((low, rate) => (rate < low ? rate : low), rates[0] ?? first),
    };
  }
  const first = valueOn(pay.monthly, firstDay);
  if (first === undefined) return null;
  return {
    kind: 'RATE_OF_PAY_SALARIED',
    monthlySalaryOnFirstDayOfPlanYear: first,
    salaryReduced: during(pay.monthly, firstDay).some((salary) => salary < first),
  };
}

/** Checks a policy against the employees that the employer has on the first day of the plan year. */
export function validateForEmployer(
  policy: IchraPolicy,
  { planYearStartsOn, worksites, employees, employeesExpected }: Employer,
): PolicyValidation {
  const start = parseDate(planYearStartsOn);
  const firstDay: Period = { planYearStartsOn, monthStartsOn: planYearStartsOn };
  const members = employees
    .filter((employee) => employee.hiredOn <= planYearStartsOn)
    .flatMap((employee) => (start && memberOn(employee, worksites, firstDay, start)) ?? []);
  return validatePolicy(policy, members, employeesExpected);
}

/**
 * Runs the class rules once and the employer's safe harbors for each employee offered the ICHRA. It
 * takes nothing that an employer may not know.
 */
export function assessEmployer(input: EmployerInput): EmployerResult {
  const { employer, monthStartsOn } = input;
  const { planYearStartsOn } = employer;
  const read = readMonth({ planYearStartsOn, monthStartsOn });
  if (Array.isArray(read)) return { status: 'INVALID', problems: read };
  const problems: Problem[] = [];
  if (new Set(employer.employees.map((item) => item.id)).size !== employer.employees.length)
    problems.push({ path: 'employees', message: 'must have unique ids' });
  employer.employees.forEach((employee, index) => {
    for (const { path, message } of recordProblems(employee, employer))
      problems.push({ path: `employees.${String(index)}.${path}`, message });
  });
  const policy = resolveInput('classDefinitions', input.policies, {
    planYearStartsOn,
    monthStartsOn: planYearStartsOn,
  });
  if (!policy) problems.push({ path: 'policies', message: 'has none for the plan year' });
  if (problems.length > 0 || !policy) return { status: 'INVALID', problems };
  const validation = validateForEmployer(policy, employer);
  if (validation.status === 'INVALID') return validation;

  const largeEmployer = employer.precedingYearFullTimeEquivalents >= largeEmployerThreshold;
  const safeHarborInput = (
    employee: EmployerRecord,
    offer: MonthlyOffer,
    locationBasis: LocationBasis,
    proxy: IncomeProxy,
  ): EmployerSafeHarborInput => ({
    ...offer.period,
    employeeId: employee.id,
    dateOfBirth: employee.dateOfBirth,
    fullTimeEmployee: offer.member.fullTime,
    applicableLargeEmployer: largeEmployer,
    ichraEffectiveOn: offer.ichraEffectiveOn,
    selfOnlyMonthlyAllowance: offer.selfOnlyMonthly,
    locationBasis,
    residence: { countyFips: offer.home.countyFips, zipCode: offer.home.zipCode },
    worksite: offer.worksite && {
      countyFips: offer.worksite.countyFips,
      zipCode: offer.worksite.zipCode,
    },
    lookBack: input.lookBack,
    proxy,
    tables: input.tables,
  });
  const poverty: IncomeProxy = {
    kind: 'FEDERAL_POVERTY_LINE',
    guidelineYear: employer.povertyGuideline.year,
    region: employer.povertyGuideline.region,
  };

  /** The Form W-2 safe harbor needs the same contribution in every month offered in the year. */
  const contributionConsistent = (
    employee: EmployerRecord,
    locationBasis: LocationBasis,
  ): boolean => {
    const seen = new Set<bigint | null>();
    for (let count = 0; count < 12; count += 1) {
      const offer = offerIn(
        policy,
        employee,
        employer,
        formatDate(monthsAfter(read.start, count)),
      )?.offer;
      if (!offer) continue;
      // The contribution does not depend on the proxy, so any proxy that always has a value will do.
      const result = testEmployerSafeHarbor(
        safeHarborInput(employee, offer, locationBasis, {
          kind: 'RATE_OF_PAY_SALARIED',
          monthlySalaryOnFirstDayOfPlanYear: zero,
          salaryReduced: false,
        }),
      );
      if (result.status === 'INVALID' || result.outcome.state === 'NOT_APPLICABLE') continue;
      seen.add(
        result.outcome.state === 'KNOWN' ? result.outcome.requiredContributionMonthly : null,
      );
    }
    return seen.size <= 1;
  };

  const employees = employer.employees.map((employee): EmployerAssessment => {
    const found = offerIn(policy, employee, employer, monthStartsOn);
    const offer = found?.offer;
    if (!offer)
      return {
        employeeId: employee.id,
        classId: found?.classId ?? null,
        monthly: null,
        offer: null,
      };
    const pay = payProxy(employee, offer.period);
    return {
      employeeId: employee.id,
      classId: found.classId,
      monthly: offer,
      offer: {
        selfOnlyMonthly: offer.selfOnlyMonthly,
        householdMonthly: offer.householdMonthly,
        employerSafeHarbors: input.locationBases.flatMap((locationBasis) => {
          const wages: IncomeProxy = {
            kind: 'FORM_W2_WAGES',
            ...employee.w2,
            contributionConsistent: contributionConsistent(employee, locationBasis),
          };
          return [wages, ...(pay ? [pay] : []), poverty].map((proxy) =>
            testEmployerSafeHarbor(safeHarborInput(employee, offer, locationBasis, proxy)),
          );
        }),
      },
    };
  });
  return { status: 'ASSESSED', policyId: policy.id, policy: validation, employees };
}
