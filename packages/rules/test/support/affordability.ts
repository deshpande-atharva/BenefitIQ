import {
  cents,
  type AllowanceRow,
  type ClassMember,
  type EmployeeClass,
  type EmployeePtcInput,
  type EmployerSafeHarborInput,
  type IchraPolicy,
  type OfficialLcspRow,
  type OfficialLcspTable,
} from '../../src/index.ts';
import { plan, snapshot, usd } from './fixtures.ts';

/** One invented premium for every age, with other amounts at the ages given. */
export const lcspRow = (
  countyFips: string,
  amount: string,
  ages: Readonly<Record<number, string>> = {},
  extra: Partial<OfficialLcspRow> = {},
): OfficialLcspRow => ({
  countyFips,
  zipScope: 'ALL',
  zipCode: null,
  ratingArea: countyFips === '99003' ? 2 : 1,
  planId: '90001ZZ0010001',
  // The second band is age 15, so an age lies 14 places after its number.
  monthly: Array.from({ length: 51 }, (_, index) => usd(ages[index + 14] ?? amount)),
  ...extra,
});

export const table = (
  planYear: number,
  publishedOn: string,
  rows: readonly OfficialLcspRow[],
  versionId = `v${String(planYear)}`,
): OfficialLcspTable => ({
  versionId,
  planYear,
  ratesAsOf: publishedOn,
  publishedOn,
  contentSha256: 'c'.repeat(64),
  rows,
});

/** Residence county 99001 and worksite county 99003, for two plan years. */
export const tables: readonly OfficialLcspTable[] = [
  table(2026, '2025-12-10', [
    lcspRow('99001', '600.00', { 39: '590.00', 41: '610.00' }),
    lcspRow('99003', '650.00'),
  ]),
  table(2027, '2026-10-30', [lcspRow('99001', '700.00'), lcspRow('99003', '750.00')]),
];

export const dates = { planYearStartsOn: '2027-01-01', monthStartsOn: '2027-01-01' };

/** Aged 40 on January 1, 2027. The lowest silver premium in the snapshot is $511.20 at that age. */
export const ptcInput = (extra: Partial<EmployeePtcInput> = {}): EmployeePtcInput => ({
  ...dates,
  employeeId: 'ana',
  dateOfBirth: '1986-06-15',
  residence: { countyFips: '99001', zipCode: null },
  ichraEffectiveOn: '2027-01-01',
  selfOnlyMonthlyAllowance: usd('300.00'),
  annualHouseholdIncome: usd('60000.00'),
  decision: 'UNDECIDED',
  snapshot: snapshot(plan([])),
  ...extra,
});

export const harborInput = (
  extra: Partial<EmployerSafeHarborInput> = {},
): EmployerSafeHarborInput => ({
  ...dates,
  employeeId: 'ana',
  dateOfBirth: '1986-06-15',
  fullTimeEmployee: true,
  applicableLargeEmployer: true,
  ichraEffectiveOn: '2027-01-01',
  selfOnlyMonthlyAllowance: usd('200.00'),
  locationBasis: 'RESIDENCE',
  residence: { countyFips: '99001', zipCode: null },
  worksite: { countyFips: '99003', zipCode: null },
  lookBack: 'LOOK_BACK_MONTH',
  proxy: salary('5000.00'),
  tables,
  ...extra,
});

export const salary = (amount: string) =>
  ({
    kind: 'RATE_OF_PAY_SALARIED',
    monthlySalaryOnFirstDayOfPlanYear: usd(amount),
    salaryReduced: false,
  }) as const;

export const povertyLine = {
  kind: 'FEDERAL_POVERTY_LINE',
  guidelineYear: 2026,
  region: 'CONTIGUOUS',
} as const;

export const classMember = (id: string, extra: Partial<ClassMember> = {}): ClassMember => ({
  id,
  hiredOn: '2020-03-01',
  age: 40,
  dependents: 0,
  fullTime: true,
  salaried: true,
  seasonal: false,
  inWaitingPeriod: false,
  nonResidentAlien: false,
  temporaryPlacement: false,
  bargainingUnit: null,
  ratingArea: 'ZZ-1',
  ...extra,
});

export const classMembers = (
  count: number,
  extra: Partial<ClassMember> = {},
  prefix = 'e',
): ClassMember[] =>
  Array.from({ length: count }, (_, index) => classMember(`${prefix}${String(index + 1)}`, extra));

/** Rows written as age, dependents and dollars. */
export const amounts = (...rows: readonly (readonly [number, number, number])[]): AllowanceRow[] =>
  rows.map(([fromAge, dependents, dollars]) => ({
    fromAge,
    dependents,
    monthly: cents(BigInt(dollars) * 100n),
  }));

export const employeeClass = (
  id: string,
  criteria: EmployeeClass['criteria'],
  extra: Partial<EmployeeClass> = {},
): EmployeeClass => ({
  id,
  name: id,
  criteria,
  groupPlanOffered: false,
  ichraOffered: true,
  ichraForHiresFrom: null,
  allowances: amounts([0, 0, 300]),
  individualAmounts: [],
  ...extra,
});

export const groupPlanOnly = {
  groupPlanOffered: true,
  ichraOffered: false,
  allowances: [],
} as const;

export const policyOf = (
  classes: readonly EmployeeClass[],
  extra: Partial<IchraPolicy> = {},
): IchraPolicy => ({
  id: 'policy',
  definitions: { fullTime: 'SECTION_4980H', partTime: 'SECTION_4980H', seasonal: 'SECTION_4980H' },
  classes,
  ...extra,
});
