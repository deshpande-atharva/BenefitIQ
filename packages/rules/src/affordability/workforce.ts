import type { VariationKind } from '../eligibility.ts';
import { ageOn, formatDate, monthsAfter, parseDate, type CalendarDate } from '../dates.ts';
import type { Invalid } from '../evaluate.ts';
import { zero, type Cents } from '../numeric.ts';
import type { PovertyRegion } from '../parameters.ts';
import type { Member, PlanSnapshot, Problem } from '../types.ts';
import { resolveInput, valueOn, type Dated, type Period } from './cadence.ts';
import {
  testEmployeePtcAffordability,
  type EmployeePtcAffordability,
  type IchraDecision,
} from './employee-ptc.ts';
import { worksiteChangeAppliesOn, type Location, type OfficialLcspTable } from './lcsp.ts';
import { illustrateNetCost, type IllustrativeNetCost } from './net-cost.ts';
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

export interface Employee {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly dateOfBirth: string;
  readonly usesTobacco: boolean;
  readonly hiredOn: string;
  /** The first day on which the ICHRA can take effect for the employee in the plan year. */
  readonly ichraEffectiveOn: string;
  readonly dependents: readonly Dated<readonly Member[]>[];
  readonly employment: readonly Dated<Employment>[];
  readonly residence: readonly Dated<Location>[];
  /** Where work at a site begins. Null for remote work with no site to report to. */
  readonly worksite: readonly Dated<string | null>[];
  readonly householdIncome: readonly Dated<Cents>[];
  readonly pay:
    | { readonly kind: 'HOURLY'; readonly rate: readonly Dated<Cents>[] }
    | { readonly kind: 'SALARIED'; readonly monthly: readonly Dated<Cents>[] };
  readonly w2: {
    readonly annualWages: Cents;
    readonly monthsEmployed: number;
    readonly wages: 'FINAL' | 'PROJECTED';
  };
  readonly decision: readonly Dated<IchraDecision>[];
  /** The plan the employee names. Null when none is named. */
  readonly namedPlan: readonly Dated<{
    readonly variantId: string;
    readonly variation: VariationKind | null;
  } | null>[];
}

export interface Workforce {
  readonly employerName: string;
  readonly planYearStartsOn: string;
  /** Average full-time employees with equivalents in the calendar year before the plan year. */
  readonly precedingYearFullTimeEquivalents: number;
  readonly employeesExpected: number;
  /** The guidelines the employer chose before the plan year. */
  readonly povertyGuideline: { readonly year: number; readonly region: PovertyRegion };
  readonly worksites: readonly Worksite[];
  readonly employees: readonly Employee[];
}

export interface AssessmentInput {
  readonly workforce: Workforce;
  /** Amendments after the plan year starts do not change that year. */
  readonly policies: readonly Dated<IchraPolicy>[];
  readonly monthStartsOn: string;
  readonly lookBack: LookBackBasis;
  readonly locationBases: readonly LocationBasis[];
  readonly tables: readonly OfficialLcspTable[];
  /** One snapshot for each county of residence and calendar year. */
  readonly snapshots: readonly PlanSnapshot[];
}

export interface EmployeeAssessment {
  readonly employeeId: string;
  readonly classId: string | null;
  /** Null when the employee is not offered the ICHRA this month. */
  readonly offer: {
    readonly selfOnlyMonthly: Cents;
    readonly householdMonthly: Cents;
    readonly employeePtc: EmployeePtcAffordability | Invalid;
    readonly employerSafeHarbors: readonly (EmployerSafeHarborAffordability | Invalid)[];
    readonly netCost: IllustrativeNetCost | Invalid | null;
  } | null;
}

export type WorkforceAssessment =
  | Invalid
  | {
      readonly status: 'ASSESSED';
      readonly policyId: string;
      readonly policy: Extract<PolicyValidation, { status: 'VALIDATED' }>;
      readonly employees: readonly EmployeeAssessment[];
    };

/** An employer with at least this many full-time employees and equivalents is a large one. */
export const largeEmployerThreshold = 50;

/** The site whose rating area counts on a date. A change of site counts from a later month. */
export function primaryWorksite(
  { worksite }: Pick<Employee, 'worksite'>,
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

function memberOn(
  employee: Employee,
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
    dependents: resolveInput('dependents', employee.dependents, period)?.length ?? 0,
    ...employment,
    ratingArea: worksites.find((item) => item.id === site)?.ratingArea ?? null,
  };
}

const laterOf = (first: string, second: string) => (first > second ? first : second);

/** The age that fixes an allowance: on the first day the ICHRA covers the employee in the year. */
function allowanceAgeDate(employee: Employee, planYearStartsOn: string): CalendarDate | null {
  return parseDate(laterOf(employee.ichraEffectiveOn, planYearStartsOn));
}

export function workforceProblems(workforce: Workforce): Problem[] {
  const problems: Problem[] = [];
  const sites = new Set(workforce.worksites.map((site) => site.id));
  if (new Set(workforce.employees.map((item) => item.id)).size !== workforce.employees.length)
    problems.push({ path: 'employees', message: 'must have unique ids' });
  workforce.employees.forEach((employee, index) => {
    const report = (field: string, message: string) =>
      problems.push({ path: `employees.${String(index)}.${field}`, message });
    const from = laterOf(employee.hiredOn, workforce.planYearStartsOn);
    for (const field of ['dateOfBirth', 'hiredOn', 'ichraEffectiveOn'] as const)
      if (!parseDate(employee[field])) report(field, 'must be a real date written YYYY-MM-DD');
    const start = allowanceAgeDate(employee, workforce.planYearStartsOn);
    const birth = parseDate(employee.dateOfBirth);
    if (start && birth && (ageOn(birth, start) < 0 || ageOn(birth, start) > 130))
      report('dateOfBirth', 'gives an impossible age');
    if (start?.day !== 1) report('ichraEffectiveOn', 'must be the first day of a month');
    const histories: Record<string, readonly Dated<unknown>[]> = {
      dependents: employee.dependents,
      employment: employee.employment,
      residence: employee.residence,
      worksite: employee.worksite,
      householdIncome: employee.householdIncome,
      pay: employee.pay.kind === 'HOURLY' ? employee.pay.rate : employee.pay.monthly,
      decision: employee.decision,
      namedPlan: employee.namedPlan,
    };
    for (const [field, history] of Object.entries(histories)) {
      if (history.some((entry) => !parseDate(entry.from)))
        report(field, 'has a date that does not exist');
      if (
        history.some((entry, place) => place > 0 && entry.from <= (history[place - 1]?.from ?? ''))
      )
        report(field, 'must be in date order');
      if (valueOn(history, from) === undefined) report(field, 'has no value when the offer starts');
    }
    if (employee.worksite.some(({ value }) => value !== null && !sites.has(value)))
      report('worksite', 'is not a worksite of the employer');
    const pay = employee.pay.kind === 'HOURLY' ? employee.pay.rate : employee.pay.monthly;
    for (const [place, { value }] of pay.entries())
      for (const { message } of amountProblems({ pay: value }))
        report(`pay.${String(place)}`, message);
  });
  return problems;
}

function payProxy(employee: Employee, period: Period): IncomeProxy | null {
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

/** Runs the class rules once and the three separate tests for each employee offered the ICHRA. */
export function assessWorkforce(input: AssessmentInput): WorkforceAssessment {
  const { workforce, monthStartsOn } = input;
  const { planYearStartsOn, worksites } = workforce;
  const read = readMonth({ planYearStartsOn, monthStartsOn });
  if (Array.isArray(read)) return { status: 'INVALID', problems: read };
  const problems = workforceProblems(workforce);
  const firstDay: Period = { planYearStartsOn, monthStartsOn: planYearStartsOn };
  const policy = resolveInput('classDefinitions', input.policies, firstDay);
  if (!policy) problems.push({ path: 'policies', message: 'has none for the plan year' });
  if (problems.length > 0 || !policy) return { status: 'INVALID', problems };

  const onFirstDay = workforce.employees
    .filter((employee) => employee.hiredOn <= planYearStartsOn)
    .flatMap((employee) => memberOn(employee, worksites, firstDay, read.start) ?? []);
  const validation = validatePolicy(policy, onFirstDay, workforce.employeesExpected);
  if (validation.status === 'INVALID') return validation;

  const largeEmployer = workforce.precedingYearFullTimeEquivalents >= largeEmployerThreshold;
  const snapshotFor = (countyFips: string, year: number) =>
    input.snapshots.find((item) => item.countyFips === countyFips && item.planYear === year) ??
    null;

  /** Everything about the offer in one month that comes from the workforce. */
  const offerIn = (employee: Employee, month: string) => {
    const period: Period = { planYearStartsOn, monthStartsOn: month };
    const ageDate = allowanceAgeDate(employee, planYearStartsOn);
    if (!ageDate || month < laterOf(employee.ichraEffectiveOn, planYearStartsOn)) return null;
    const member = memberOn(employee, worksites, period, ageDate);
    const employeeClass = member && policy.classes.find((item) => belongsTo(item, member));
    if (!employeeClass) return null;
    const residence = resolveInput('residence', employee.residence, period);
    const householdIncome = resolveInput('householdIncome', employee.householdIncome, period);
    const self = offeredAllowance(employeeClass, member, 0);
    if (
      !offeredIchra(employeeClass, member) ||
      self === null ||
      !residence ||
      householdIncome === undefined
    )
      return { classId: employeeClass.id, offer: null };
    const siteId = primaryWorksite(employee, period);
    return {
      classId: employeeClass.id,
      offer: {
        period,
        member,
        residence,
        householdIncome,
        selfOnly: self,
        household: offeredAllowance(employeeClass, member, member.dependents) ?? self,
        worksite: worksites.find((item) => item.id === siteId) ?? null,
      },
    };
  };
  type Offer = NonNullable<NonNullable<ReturnType<typeof offerIn>>['offer']>;

  const safeHarborInput = (
    employee: Employee,
    offer: Offer,
    locationBasis: LocationBasis,
    proxy: IncomeProxy,
  ): EmployerSafeHarborInput => ({
    ...offer.period,
    employeeId: employee.id,
    dateOfBirth: employee.dateOfBirth,
    fullTimeEmployee: offer.member.fullTime,
    applicableLargeEmployer: largeEmployer,
    ichraEffectiveOn: laterOf(employee.ichraEffectiveOn, planYearStartsOn),
    selfOnlyMonthlyAllowance: offer.selfOnly,
    locationBasis,
    residence: { countyFips: offer.residence.countyFips, zipCode: offer.residence.zipCode },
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
    guidelineYear: workforce.povertyGuideline.year,
    region: workforce.povertyGuideline.region,
  };

  /** The Form W-2 safe harbor needs the same contribution in every month offered in the year. */
  const contributionConsistent = (employee: Employee, locationBasis: LocationBasis): boolean => {
    const seen = new Set<bigint | null>();
    for (let count = 0; count < 12; count += 1) {
      const offer = offerIn(employee, formatDate(monthsAfter(read.start, count)))?.offer;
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

  const employees = workforce.employees.map((employee): EmployeeAssessment => {
    const found = offerIn(employee, monthStartsOn);
    if (!found?.offer)
      return { employeeId: employee.id, classId: found?.classId ?? null, offer: null };
    const { offer, classId } = found;
    const { period, residence } = offer;
    const ichraEffectiveOn = laterOf(employee.ichraEffectiveOn, planYearStartsOn);
    const decision = resolveInput('decision', employee.decision, period) ?? 'UNDECIDED';
    const snapshot = snapshotFor(residence.countyFips, read.month.year);
    const employeePtc = testEmployeePtcAffordability({
      ...period,
      employeeId: employee.id,
      dateOfBirth: employee.dateOfBirth,
      residence,
      ichraEffectiveOn,
      selfOnlyMonthlyAllowance: offer.selfOnly,
      annualHouseholdIncome: offer.householdIncome,
      decision,
      snapshot,
    });
    const pay = payProxy(employee, period);
    const employerSafeHarbors = input.locationBases.flatMap((locationBasis) => {
      const wages: IncomeProxy = {
        kind: 'FORM_W2_WAGES',
        ...employee.w2,
        contributionConsistent: contributionConsistent(employee, locationBasis),
      };
      return [wages, ...(pay ? [pay] : []), poverty].map((proxy) =>
        testEmployerSafeHarbor(safeHarborInput(employee, offer, locationBasis, proxy)),
      );
    });
    const named = resolveInput('namedPlan', employee.namedPlan, period);
    return {
      employeeId: employee.id,
      classId,
      offer: {
        selfOnlyMonthly: offer.selfOnly,
        householdMonthly: offer.household,
        employeePtc,
        employerSafeHarbors,
        netCost: named
          ? illustrateNetCost({
              ...period,
              employeeId: employee.id,
              variantId: named.variantId,
              variation: named.variation,
              members: [
                {
                  id: employee.id,
                  relationship: 'SELF',
                  dateOfBirth: employee.dateOfBirth,
                  usesTobacco: employee.usesTobacco,
                },
                ...(resolveInput('dependents', employee.dependents, period) ?? []),
              ],
              coverageEffectiveOn: laterOf(ichraEffectiveOn, `${monthStartsOn.slice(0, 4)}-01-01`),
              monthlyAllowance: offer.household,
              decision,
              affordableForEmployee:
                employeePtc.status === 'EVALUATED' && employeePtc.outcome.state === 'KNOWN'
                  ? employeePtc.outcome.affordableForEmployee
                  : null,
              snapshot,
            })
          : null,
      },
    };
  });
  return { status: 'ASSESSED', policyId: policy.id, policy: validation, employees };
}
