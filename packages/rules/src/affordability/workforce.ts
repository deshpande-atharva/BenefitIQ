import type { VariationKind } from '../eligibility.ts';
import type { Invalid } from '../evaluate.ts';
import type { Cents } from '../numeric.ts';
import type { Member, PlanSnapshot, Problem } from '../types.ts';
import { resolveInput, type Dated } from './cadence.ts';
import { employeeTest, netCostOf } from './own.ts';
import {
  assessEmployer,
  historyProblems,
  type Employer,
  type EmployerInput,
  type EmployerRecord,
  type PlanYearTerms,
  type Worksite,
} from './employer.ts';
import type { EmployeePtcAffordability, IchraDecision } from './employee-ptc.ts';
import type { Location } from './lcsp.ts';
import type { IllustrativeNetCost } from './net-cost.ts';
import type { PolicyValidation } from './policy.ts';
import type { EmployerSafeHarborAffordability } from './safe-harbor.ts';

/** An invented employee with the household data that only the employee would know. */
export interface Employee extends Omit<EmployerRecord, 'dependentCount' | 'homeOfRecord'> {
  readonly name: string;
  readonly email: string;
  readonly usesTobacco: boolean;
  readonly dependents: readonly Dated<readonly Member[]>[];
  readonly residence: readonly Dated<Location>[];
  readonly householdIncome: readonly Dated<Cents>[];
  readonly decision: readonly Dated<IchraDecision>[];
  /** The plan the employee names. Null when none is named. */
  readonly namedPlan: readonly Dated<{
    readonly variantId: string;
    readonly variation: VariationKind | null;
  } | null>[];
}

export interface Workforce extends PlanYearTerms {
  readonly employerName: string;
  readonly worksites: readonly Worksite[];
  readonly employees: readonly Employee[];
}

export interface AssessmentInput extends Omit<EmployerInput, 'employer'> {
  readonly workforce: Workforce;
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

const laterOf = (first: string, second: string) => (first > second ? first : second);

/** The part of an employee's data that the employer holds. */
export const employerRecordOf = (employee: Employee): EmployerRecord => ({
  id: employee.id,
  dateOfBirth: employee.dateOfBirth,
  hiredOn: employee.hiredOn,
  ichraEffectiveOn: employee.ichraEffectiveOn,
  dependentCount: employee.dependents.map(({ from, value }) => ({ from, value: value.length })),
  employment: employee.employment,
  homeOfRecord: employee.residence,
  worksite: employee.worksite,
  pay: employee.pay,
  w2: employee.w2,
});

/** The employer's record derives two fields. A problem names the field that the workforce has. */
const inWorkforceTerms = ({ path, message }: Problem): Problem => ({
  path: path.replace(/dependentCount$/, 'dependents').replace(/homeOfRecord$/, 'residence'),
  message,
});

/** Problems of the data that only the employee knows. */
const privateProblems = (workforce: Workforce): Problem[] =>
  workforce.employees.flatMap((employee, index) =>
    historyProblems(
      {
        householdIncome: employee.householdIncome,
        decision: employee.decision,
        namedPlan: employee.namedPlan,
      },
      laterOf(employee.hiredOn, workforce.planYearStartsOn),
    ).map(({ path, message }) => ({ path: `employees.${String(index)}.${path}`, message })),
  );

/** Runs the class rules once and the three separate tests for each employee offered the ICHRA. */
export function assessWorkforce(input: AssessmentInput): WorkforceAssessment {
  const { workforce, snapshots, ...rest } = input;
  const employer: Employer = { ...workforce, employees: workforce.employees.map(employerRecordOf) };
  const result = assessEmployer({ ...rest, employer });
  const problems = [
    ...(result.status === 'INVALID' ? result.problems.map(inWorkforceTerms) : []),
    ...privateProblems(workforce),
  ];
  if (result.status === 'INVALID' || problems.length > 0) return { status: 'INVALID', problems };

  const year = Number.parseInt(input.monthStartsOn.slice(0, 4), 10);
  const employees = workforce.employees.map((employee, index): EmployeeAssessment => {
    const found = result.employees[index];
    const monthly = found?.monthly;
    if (!found?.offer || !monthly)
      return { employeeId: employee.id, classId: found?.classId ?? null, offer: null };
    const { period } = monthly;
    const decision = resolveInput('decision', employee.decision, period) ?? 'UNDECIDED';
    const countyFips = resolveInput('residence', employee.residence, period)?.countyFips;
    const snapshot =
      snapshots.find((item) => item.countyFips === countyFips && item.planYear === year) ?? null;
    const employeePtc = employeeTest(monthly, employee, decision, snapshot);
    const named = resolveInput('namedPlan', employee.namedPlan, period);
    return {
      employeeId: employee.id,
      classId: found.classId,
      offer: {
        ...found.offer,
        employeePtc,
        netCost: named
          ? netCostOf(monthly, employee, { ...named, decision }, employeePtc, snapshot)
          : null,
      },
    };
  });
  return { status: 'ASSESSED', policyId: result.policyId, policy: result.policy, employees };
}
