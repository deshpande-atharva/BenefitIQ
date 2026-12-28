import type { AssumptionId } from '../assumptions.ts';
import { parseDate } from '../dates.ts';
import type { Cents } from '../numeric.ts';
import type { Problem } from '../types.ts';
import { amountProblems } from './stamp.ts';

/** The classes of 26 CFR 54.9802-4(d)(2)(i) to (x). A class may also mean those left out of one. */
export const permittedCriteria = {
  FULL_TIME: '(d)(2)(i)',
  PART_TIME: '(d)(2)(ii)',
  SALARIED: '(d)(2)(iii)',
  NON_SALARIED: '(d)(2)(iv)',
  RATING_AREA: '(d)(2)(v)',
  SEASONAL: '(d)(2)(vi)',
  COLLECTIVE_BARGAINING: '(d)(2)(vii)',
  WAITING_PERIOD: '(d)(2)(viii)',
  NON_RESIDENT_ALIEN: '(d)(2)(ix)',
  TEMPORARY_PLACEMENT: '(d)(2)(x)',
} as const;

export type PermittedCriterion = keyof typeof permittedCriteria;

export type ClassCriterion =
  | {
      readonly kind: Exclude<PermittedCriterion, 'RATING_AREA' | 'COLLECTIVE_BARGAINING'>;
      /** True for employees who are not in the class described. */
      readonly excluded?: boolean;
    }
  | { readonly kind: 'COLLECTIVE_BARGAINING'; readonly unit: string; readonly excluded?: boolean }
  | {
      readonly kind: 'RATING_AREA';
      /** Written as the state and the area, such as WI-2. */
      readonly areas: readonly string[];
      /** Whether the areas together make up one or more entire states. */
      readonly entireStates: boolean;
      readonly excluded?: boolean;
    }
  /** Any other way to divide employees. The rule does not permit it. */
  | {
      readonly kind: 'OTHER';
      readonly description: string;
      readonly employeeIds: readonly string[];
    };

export interface AllowanceRow {
  readonly fromAge: number;
  /** The amount for this number of dependents, and for more until the next row. */
  readonly dependents: number;
  readonly monthly: Cents;
}

export interface EmployeeClass {
  readonly id: string;
  readonly name: string;
  /** An employee belongs to the class when every criterion holds. */
  readonly criteria: readonly ClassCriterion[];
  readonly groupPlanOffered: boolean;
  readonly ichraOffered: boolean;
  /** Offers the ICHRA only to employees hired from this date. The others keep the group plan. */
  readonly ichraForHiresFrom: string | null;
  readonly allowances: readonly AllowanceRow[];
  /** Amounts promised to one employee outside the schedule. */
  readonly individualAmounts: readonly { readonly employeeId: string; readonly monthly: Cents }[];
}

export type EmployeeDefinition = 'SECTION_105H' | 'SECTION_4980H';

export interface IchraPolicy {
  readonly id: string;
  readonly definitions: {
    readonly fullTime: EmployeeDefinition;
    readonly partTime: EmployeeDefinition;
    readonly seasonal: EmployeeDefinition;
  };
  readonly classes: readonly EmployeeClass[];
}

/** An employee as the class rules see one on the first day of the plan year. */
export interface ClassMember {
  readonly id: string;
  readonly hiredOn: string;
  readonly age: number;
  readonly dependents: number;
  readonly fullTime: boolean;
  readonly salaried: boolean;
  readonly seasonal: boolean;
  readonly inWaitingPeriod: boolean;
  readonly nonResidentAlien: boolean;
  readonly temporaryPlacement: boolean;
  readonly bargainingUnit: string | null;
  /** The rating area of the primary worksite, such as WI-2. */
  readonly ratingArea: string | null;
}

const cite = (paragraph: string) => `26 CFR 54.9802-4${paragraph}`;

/** Each rule makes the ICHRA fail a condition of the regulation, so each one blocks publishing. */
export const classRules = {
  CLASS_NOT_PERMITTED: {
    severity: 'BLOCKING',
    statement: 'A class may be defined only by the listed criteria or by combinations of them.',
    source: cite('(d)(2)'),
  },
  GROUP_PLAN_AND_ICHRA: {
    severity: 'BLOCKING',
    statement:
      'No employee may be offered both a traditional group health plan and an ICHRA, or a choice between them.',
    source: cite('(c)(2) and (d)(5)(i)'),
  },
  HIRE_DATE_BEFORE_2020: {
    severity: 'BLOCKING',
    statement: 'The date that starts a new-hire subclass may not be before January 1, 2020.',
    source: cite('(d)(5)(ii)'),
  },
  DEFINITIONS_INCONSISTENT: {
    severity: 'BLOCKING',
    statement:
      'Full-time, part-time and seasonal employees must all be defined by section 105(h) or all by section 4980H.',
    source: cite('(d)(4)(i)'),
  },
  CLASS_TOO_SMALL: {
    severity: 'BLOCKING',
    statement: 'The class offered the ICHRA has fewer employees than the minimum class size.',
    source: cite('(d)(3)'),
  },
  AGE_RATIO_ABOVE_THREE: {
    severity: 'BLOCKING',
    statement:
      'The amount for the oldest participants may not exceed three times the amount for the youngest.',
    source: cite('(c)(3)(iii)(B)(2)'),
  },
  AMOUNT_FALLS_WITH_AGE: {
    severity: 'BLOCKING',
    statement: 'Amounts may vary by age only by increasing with age.',
    source: cite('(c)(3)(iii)(B)'),
  },
  AMOUNT_FALLS_WITH_DEPENDENTS: {
    severity: 'BLOCKING',
    statement: 'Amounts may vary by the number of dependents only by increasing with it.',
    source: cite('(c)(3)(iii)(A)'),
  },
  DEPENDENT_INCREASE_VARIES: {
    severity: 'BLOCKING',
    statement:
      'The increase for a number of dependents must be the same amount for everyone in the class.',
    source: cite('(c)(3)(iii)(A)'),
  },
  EMPLOYEE_WITHOUT_AMOUNT: {
    severity: 'BLOCKING',
    statement: 'The ICHRA must be offered on the same terms to everyone in the class.',
    source: cite('(c)(3)(i)'),
  },
  INDIVIDUAL_AMOUNT: {
    severity: 'BLOCKING',
    statement: 'An amount may not depend on anything but age and the number of dependents.',
    source: cite('(c)(3)(i) and (iii)'),
  },
} as const;

export type ClassRuleId = keyof typeof classRules;

export interface ClassViolation {
  readonly ruleId: ClassRuleId;
  readonly classId: string | null;
  readonly severity: 'BLOCKING' | 'WARNING';
  readonly statement: string;
  readonly source: string;
  readonly detail: string;
  readonly employeeIds: readonly string[];
}

export type PolicyValidation =
  | { readonly status: 'INVALID'; readonly problems: readonly Problem[] }
  | {
      readonly status: 'VALIDATED';
      readonly publishable: boolean;
      readonly violations: readonly ClassViolation[];
      readonly minimumClassSize: number;
      readonly assumptions: readonly AssumptionId[];
    };

/** The smallest class allowed for the number of employees expected on the first day. */
export function minimumClassSize(employees: number): number {
  if (employees < 100) return 10;
  return employees > 200 ? 20 : (employees - (employees % 10)) / 10;
}

function holds(criterion: ClassCriterion, member: ClassMember): boolean {
  switch (criterion.kind) {
    case 'FULL_TIME':
      return member.fullTime;
    case 'PART_TIME':
      return !member.fullTime;
    case 'SALARIED':
      return member.salaried;
    case 'NON_SALARIED':
      return !member.salaried;
    case 'RATING_AREA':
      return member.ratingArea !== null && criterion.areas.includes(member.ratingArea);
    case 'SEASONAL':
      return member.seasonal;
    case 'COLLECTIVE_BARGAINING':
      return member.bargainingUnit === criterion.unit;
    case 'WAITING_PERIOD':
      return member.inWaitingPeriod;
    case 'NON_RESIDENT_ALIEN':
      return member.nonResidentAlien;
    case 'TEMPORARY_PLACEMENT':
      return member.temporaryPlacement;
    case 'OTHER':
      return criterion.employeeIds.includes(member.id);
  }
}

const isExcluded = (criterion: ClassCriterion) =>
  criterion.kind !== 'OTHER' && criterion.excluded === true;

export const belongsTo = (employeeClass: EmployeeClass, member: ClassMember): boolean =>
  employeeClass.criteria.every((criterion) => holds(criterion, member) !== isExcluded(criterion));

/** The scheduled amount. Null when the schedule starts at a higher age. */
export function scheduledAllowance(
  { allowances }: Pick<EmployeeClass, 'allowances'>,
  age: number,
  dependents: number,
): Cents | null {
  const reached = allowances.filter((row) => row.fromAge <= age);
  const fromAge = Math.max(...reached.map((row) => row.fromAge));
  return (
    reached
      .filter((row) => row.fromAge === fromAge && row.dependents <= dependents)
      .toSorted((a, b) => b.dependents - a.dependents)[0]?.monthly ?? null
  );
}

export const offeredIchra = (employeeClass: EmployeeClass, member: ClassMember): boolean =>
  employeeClass.ichraOffered &&
  (employeeClass.ichraForHiresFrom === null || member.hiredOn >= employeeClass.ichraForHiresFrom);

/** What one employee is offered each month, including an amount promised outside the schedule. */
export const offeredAllowance = (
  employeeClass: EmployeeClass,
  member: ClassMember,
  dependents: number,
): Cents | null =>
  employeeClass.individualAmounts.find((item) => item.employeeId === member.id)?.monthly ??
  scheduledAllowance(employeeClass, member.age, dependents);

const repeated = (values: readonly string[]) => new Set(values).size !== values.length;
const isCount = (value: number, largest: number) =>
  Number.isInteger(value) && value >= 0 && value <= largest;

/** Checks that the policy can be read. Whether it follows the rules is a separate question. */
export function policyProblems(policy: IchraPolicy, members: readonly ClassMember[]): Problem[] {
  const problems: Problem[] = [];
  const known = new Set(members.map((member) => member.id));
  if (policy.classes.length === 0) problems.push({ path: 'classes', message: 'cannot be empty' });
  if (repeated(policy.classes.map((item) => item.id)))
    problems.push({ path: 'classes', message: 'must have unique ids' });
  members.forEach((member, index) => {
    if (!isCount(member.age, 130))
      problems.push({ path: `members.${String(index)}.age`, message: 'is impossible' });
    if (!isCount(member.dependents, 20))
      problems.push({ path: `members.${String(index)}.dependents`, message: 'is out of range' });
  });
  policy.classes.forEach((item, index) => {
    const report = (field: string, message: string) =>
      problems.push({ path: `classes.${String(index)}.${field}`, message });
    if (item.criteria.length === 0) report('criteria', 'cannot be empty');
    for (const criterion of item.criteria)
      if (criterion.kind !== 'OTHER' && !Object.hasOwn(permittedCriteria, criterion.kind))
        report('criteria', 'names an unknown class');
    if (item.ichraForHiresFrom !== null) {
      if (!parseDate(item.ichraForHiresFrom))
        report('ichraForHiresFrom', 'must be a real date written YYYY-MM-DD');
      if (!item.ichraOffered || !item.groupPlanOffered)
        report('ichraForHiresFrom', 'needs both a group plan and an ICHRA');
    }
    if (item.ichraOffered && item.allowances.length === 0) report('allowances', 'cannot be empty');
    if (repeated(item.allowances.map((row) => `${String(row.fromAge)} ${String(row.dependents)}`)))
      report('allowances', 'repeats an age and a number of dependents');
    item.allowances.forEach((row, place) => {
      if (!isCount(row.fromAge, 130))
        report(`allowances.${String(place)}.fromAge`, 'is impossible');
      if (!isCount(row.dependents, 20))
        report(`allowances.${String(place)}.dependents`, 'is out of range');
      for (const { message } of amountProblems({ monthly: row.monthly }))
        report(`allowances.${String(place)}.monthly`, message);
      if (!item.allowances.some((other) => other.fromAge === row.fromAge && other.dependents === 0))
        report(`allowances.${String(place)}`, 'has no amount for the employee alone');
    });
    if (repeated(item.individualAmounts.map((entry) => entry.employeeId)))
      report('individualAmounts', 'repeats an employee');
    item.individualAmounts.forEach((entry, place) => {
      if (!known.has(entry.employeeId))
        report(`individualAmounts.${String(place)}`, 'names an unknown employee');
      for (const { message } of amountProblems({ monthly: entry.monthly }))
        report(`individualAmounts.${String(place)}.monthly`, message);
    });
  });
  for (const member of members)
    if (policy.classes.filter((item) => belongsTo(item, member)).length > 1)
      problems.push({ path: 'classes', message: `puts ${member.id} in more than one class` });
  return problems;
}

const has = (item: EmployeeClass, kind: ClassCriterion['kind']) =>
  item.criteria.some((criterion) => criterion.kind === kind);

/** Whether a class is made of full-time or of part-time employees, however that is written. */
function workingTime(item: EmployeeClass): 'FULL_TIME' | 'PART_TIME' | null {
  for (const criterion of item.criteria) {
    if (criterion.kind !== 'FULL_TIME' && criterion.kind !== 'PART_TIME') continue;
    return (criterion.kind === 'FULL_TIME') === isExcluded(criterion) ? 'PART_TIME' : 'FULL_TIME';
  }
  return null;
}

/** Whether the minimum class size covers a class, under paragraphs (d)(3)(ii)(A) to (D). */
export function minimumSizeApplies(
  item: EmployeeClass,
  classes: readonly EmployeeClass[],
): boolean {
  if (!item.ichraOffered || item.ichraForHiresFrom !== null) return false;
  const groupPlan = classes.filter((other) => other.groupPlanOffered && other.id !== item.id);
  if (groupPlan.length === 0) return false;
  const time = workingTime(item);
  const opposite = time === 'FULL_TIME' ? 'PART_TIME' : 'FULL_TIME';
  const applicable = [
    time !== null && groupPlan.some((other) => workingTime(other) === opposite),
    has(item, 'SALARIED') || has(item, 'NON_SALARIED'),
    item.criteria.some((criterion) => criterion.kind === 'RATING_AREA' && !criterion.entireStates),
  ];
  if (!applicable.includes(true)) return false;
  // One applicable class combined with employees in a waiting period is exempt.
  const waiting = item.criteria.some(
    (criterion) => criterion.kind === 'WAITING_PERIOD' && !isExcluded(criterion),
  );
  return !(waiting && item.criteria.length === 2);
}

/**
 * Checks a policy against the class and same-terms conditions. `employeesExpected` is the number of
 * employees the employer expects on the first day of the plan year.
 */
export function validatePolicy(
  policy: IchraPolicy,
  members: readonly ClassMember[],
  employeesExpected: number,
): PolicyValidation {
  const problems = policyProblems(policy, members);
  if (!Number.isInteger(employeesExpected) || employeesExpected < 1)
    problems.push({ path: 'employeesExpected', message: 'must be a positive integer' });
  if (problems.length > 0) return { status: 'INVALID', problems };

  const violations: ClassViolation[] = [];
  const report = (
    ruleId: ClassRuleId,
    classId: string | null,
    detail: string,
    affected: readonly ClassMember[],
  ) =>
    violations.push({
      ruleId,
      classId,
      ...classRules[ruleId],
      detail,
      employeeIds: affected.map((member) => member.id),
    });
  const minimum = minimumClassSize(employeesExpected);

  const usesDefinition = (kinds: readonly ClassCriterion['kind'][]) =>
    policy.classes.some((item) => kinds.some((kind) => has(item, kind)));
  const { fullTime, partTime, seasonal } = policy.definitions;
  const used = [
    ...(usesDefinition(['FULL_TIME', 'PART_TIME']) ? [fullTime, partTime] : []),
    ...(usesDefinition(['SEASONAL']) ? [seasonal] : []),
  ];
  if (new Set(used).size > 1)
    report(
      'DEFINITIONS_INCONSISTENT',
      null,
      `full-time ${fullTime}, part-time ${partTime}, seasonal ${seasonal}`,
      members,
    );

  for (const item of policy.classes) {
    const inClass = members.filter((member) => belongsTo(item, member));
    const offered = inClass.filter((member) => offeredIchra(item, member));
    for (const criterion of item.criteria)
      if (criterion.kind === 'OTHER')
        report('CLASS_NOT_PERMITTED', item.id, criterion.description, inClass);
    if (item.groupPlanOffered && item.ichraOffered && item.ichraForHiresFrom === null)
      report('GROUP_PLAN_AND_ICHRA', item.id, 'both are offered to the class', offered);
    if (item.ichraForHiresFrom !== null && item.ichraForHiresFrom < '2020-01-01')
      report('HIRE_DATE_BEFORE_2020', item.id, item.ichraForHiresFrom, offered);
    if (!item.ichraOffered) continue;

    if (minimumSizeApplies(item, policy.classes) && offered.length < minimum)
      report(
        'CLASS_TOO_SMALL',
        item.id,
        `${String(offered.length)} employees, at least ${String(minimum)} needed`,
        offered,
      );

    const ages = [...new Set(item.allowances.map((row) => row.fromAge))].toSorted((a, b) => a - b);
    const tiers = [...new Set(item.allowances.map((row) => row.dependents))].toSorted(
      (a, b) => a - b,
    );
    const at = (age: number, dependents: number): bigint =>
      scheduledAllowance(item, age, dependents) ?? 0n;
    const increases = (age: number) => tiers.map((tier) => at(age, tier) - at(age, 0));
    if (ages.some((age, index) => index > 0 && at(age, 0) < at(ages[index - 1] ?? age, 0)))
      report('AMOUNT_FALLS_WITH_AGE', item.id, 'a higher age has a lower amount', offered);
    if (
      ages.some((age) =>
        increases(age).some((amount, index, all) => index > 0 && amount < (all[index - 1] ?? 0n)),
      )
    )
      report(
        'AMOUNT_FALLS_WITH_DEPENDENTS',
        item.id,
        'more dependents have a lower amount',
        offered,
      );
    const [youngestAge = 0] = ages;
    const first = increases(youngestAge);
    if (ages.some((age) => increases(age).some((amount, index) => amount !== first[index])))
      report(
        'DEPENDENT_INCREASE_VARIES',
        item.id,
        'the increase for dependents differs by age',
        offered.filter((member) => member.dependents > 0),
      );

    const without = offered.filter((member) => scheduledAllowance(item, member.age, 0) === null);
    if (without.length > 0)
      report(
        'EMPLOYEE_WITHOUT_AMOUNT',
        item.id,
        `the schedule starts at age ${String(youngestAge)}`,
        without,
      );
    const promised = offered.filter((member) =>
      item.individualAmounts.some(
        (entry) =>
          entry.employeeId === member.id &&
          entry.monthly !== scheduledAllowance(item, member.age, member.dependents),
      ),
    );
    if (promised.length > 0)
      report('INDIVIDUAL_AMOUNT', item.id, 'an amount differs from the schedule', promised);

    const byAge = offered.toSorted((a, b) => a.age - b.age);
    const youngest = byAge[0];
    const oldest = byAge.at(-1);
    if (youngest && oldest) {
      const low = at(youngest.age, 0);
      const high = at(oldest.age, 0);
      if (high > 3n * low)
        report(
          'AGE_RATIO_ABOVE_THREE',
          item.id,
          `${String(high)} cents at age ${String(oldest.age)}, ${String(low)} cents at age ${String(youngest.age)}`,
          byAge.filter((member) => at(member.age, 0) > 3n * low),
        );
    }
  }
  return {
    status: 'VALIDATED',
    publishable: violations.every((violation) => violation.severity !== 'BLOCKING'),
    violations,
    minimumClassSize: minimum,
    assumptions: ['AGE_RATIO_OF_EMPLOYEES_OFFERED'],
  };
}
