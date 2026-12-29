import {
  cents,
  validateForEmployer,
  type ClassViolation,
  type Employer,
  type EmployerRecord,
  type IchraPolicy,
  type LookBackBasis,
  type PlanYearTerms,
  type Worksite,
} from '@benefitiq/rules';
import { sql, type Selectable } from 'kysely';
import type { EmployeeTable } from './identity-tables.ts';
import type { ScopedDatabase } from './tenant-context.ts';

/** The terms of one policy version, with what the employer fixed for the plan year. */
export interface PolicyTerms {
  readonly policy: IchraPolicy;
  readonly terms: PlanYearTerms;
  readonly lookBack: LookBackBasis;
}

export interface PolicyVersion extends PolicyTerms {
  readonly id: string;
  readonly version: number;
  readonly planYearType: 'CALENDAR' | 'NON_CALENDAR';
  readonly status: 'DRAFT' | 'PUBLISHED';
  readonly publishedAt: string | null;
}

/** Columns that make up an engine record. None of them is private to the employee. */
export const employerRecordColumns = [
  'id',
  'date_of_birth',
  'hired_on',
  'ichra_effective_on',
  'dependent_count',
  'employment',
  'home_of_record',
  'worksites',
  'pay_kind',
  'pay',
  'annual_wages',
] as const satisfies readonly (keyof EmployeeTable)[];

type RecordRow = Pick<Selectable<EmployeeTable>, (typeof employerRecordColumns)[number]>;

const amounts = (history: readonly { readonly from: string; readonly value: string }[]) =>
  history.map(({ from, value }) => ({ from, value: cents(BigInt(value)) }));

export const toEmployerRecord = (row: RecordRow): EmployerRecord => ({
  id: row.id,
  dateOfBirth: row.date_of_birth,
  hiredOn: row.hired_on,
  ichraEffectiveOn: row.ichra_effective_on,
  dependentCount: row.dependent_count,
  employment: row.employment,
  homeOfRecord: row.home_of_record,
  worksite: row.worksites.map(({ from, value }) => ({ from, value: value?.name ?? null })),
  pay:
    row.pay_kind === 'HOURLY'
      ? { kind: 'HOURLY', rate: amounts(row.pay) }
      : { kind: 'SALARIED', monthly: amounts(row.pay) },
  w2: {
    annualWages: cents(BigInt(row.annual_wages.cents)),
    monthsEmployed: row.annual_wages.monthsEmployed,
    wages: row.annual_wages.status,
  },
});

export async function readWorksites(trx: ScopedDatabase): Promise<Worksite[]> {
  const rows = await trx.selectFrom('app.worksite').selectAll().orderBy('name').execute();
  return rows.map((row) => ({
    id: row.name,
    name: row.name,
    countyFips: row.county_fips,
    zipCode: row.zip_code,
    ratingArea: row.rating_area,
  }));
}

/** Every record the caller may see: all of them for an employer role, one for an employee. */
export async function readEmployerRecords(trx: ScopedDatabase): Promise<EmployerRecord[]> {
  const rows = await trx
    .selectFrom('app.employee')
    .select(employerRecordColumns)
    .orderBy('name')
    .orderBy('id')
    .execute();
  return rows.map(toEmployerRecord);
}

const versions = (trx: ScopedDatabase) => trx.selectFrom('app.ichra_policy_version').selectAll();
type VersionRow = Awaited<ReturnType<ReturnType<typeof versions>['execute']>>[number];

async function readParts(trx: ScopedDatabase, row: VersionRow): Promise<PolicyVersion> {
  const classes = await trx
    .selectFrom('app.ichra_policy_class')
    .selectAll()
    .where('policy_id', '=', row.id)
    .orderBy('position')
    .execute();
  const allowances = await trx
    .selectFrom('app.ichra_policy_allowance')
    .selectAll()
    .where('policy_id', '=', row.id)
    .orderBy('from_age')
    .orderBy('dependents')
    .execute();
  const promised = await trx
    .selectFrom('app.ichra_policy_individual_amount')
    .selectAll()
    .where('policy_id', '=', row.id)
    .orderBy('employee_id')
    .execute();
  return {
    id: row.id,
    version: row.version,
    planYearType: row.plan_year_type,
    status: row.status,
    publishedAt: row.published_at?.toISOString() ?? null,
    lookBack: row.look_back,
    terms: {
      planYearStartsOn: row.plan_year_starts_on,
      precedingYearFullTimeEquivalents: row.preceding_year_full_time_equivalents,
      employeesExpected: row.employees_expected,
      povertyGuideline: {
        year: row.poverty_guideline_year,
        region: row.poverty_guideline_region,
      },
    },
    policy: {
      id: row.id,
      definitions: {
        fullTime: row.full_time_definition,
        partTime: row.part_time_definition,
        seasonal: row.seasonal_definition,
      },
      classes: classes.map((item) => ({
        id: item.class_key,
        name: item.name,
        criteria: item.criteria,
        groupPlanOffered: item.group_plan_offered,
        ichraOffered: item.ichra_offered,
        ichraForHiresFrom: item.ichra_for_hires_from,
        allowances: allowances
          .filter((entry) => entry.class_key === item.class_key)
          .map((entry) => ({
            fromAge: entry.from_age,
            dependents: entry.dependents,
            monthly: cents(BigInt(entry.monthly_cents)),
          })),
        individualAmounts: promised
          .filter((entry) => entry.class_key === item.class_key)
          .map((entry) => ({
            employeeId: entry.employee_id,
            monthly: cents(BigInt(entry.monthly_cents)),
          })),
      })),
    },
  };
}

/** The version in force for the plan year that starts in a calendar year. Null when there is none. */
export async function readPublishedPolicy(
  trx: ScopedDatabase,
  planYear: number,
): Promise<PolicyVersion | null> {
  const row = await versions(trx)
    .where('status', '=', 'PUBLISHED')
    .where(sql<number>`extract(year FROM plan_year_starts_on)`, '=', planYear)
    .orderBy('plan_year_starts_on')
    .executeTakeFirst();
  return row ? readParts(trx, row) : null;
}

/** Adds a draft. It can break the class rules, and can then not be published. */
export async function insertPolicyDraft(
  trx: ScopedDatabase,
  tenantId: string,
  id: string,
  { policy, terms, lookBack }: PolicyTerms,
  version = 1,
): Promise<void> {
  await trx
    .insertInto('app.ichra_policy_version')
    .values({
      tenant_id: tenantId,
      id,
      version,
      plan_year_type: terms.planYearStartsOn.endsWith('-01-01') ? 'CALENDAR' : 'NON_CALENDAR',
      plan_year_starts_on: terms.planYearStartsOn,
      full_time_definition: policy.definitions.fullTime,
      part_time_definition: policy.definitions.partTime,
      seasonal_definition: policy.definitions.seasonal,
      look_back: lookBack,
      preceding_year_full_time_equivalents: terms.precedingYearFullTimeEquivalents,
      employees_expected: terms.employeesExpected,
      poverty_guideline_year: terms.povertyGuideline.year,
      poverty_guideline_region: terms.povertyGuideline.region,
    })
    .execute();
  const part = { tenant_id: tenantId, policy_id: id };
  for (const [position, item] of policy.classes.entries()) {
    await trx
      .insertInto('app.ichra_policy_class')
      .values({
        ...part,
        class_key: item.id,
        position,
        name: item.name,
        criteria: JSON.stringify(item.criteria),
        group_plan_offered: item.groupPlanOffered,
        ichra_offered: item.ichraOffered,
        ichra_for_hires_from: item.ichraForHiresFrom,
      })
      .execute();
    if (item.allowances.length > 0)
      await trx
        .insertInto('app.ichra_policy_allowance')
        .values(
          item.allowances.map((row) => ({
            ...part,
            class_key: item.id,
            from_age: row.fromAge,
            dependents: row.dependents,
            monthly_cents: String(row.monthly),
          })),
        )
        .execute();
    if (item.individualAmounts.length > 0)
      await trx
        .insertInto('app.ichra_policy_individual_amount')
        .values(
          item.individualAmounts.map((entry) => ({
            ...part,
            class_key: item.id,
            employee_id: entry.employeeId,
            monthly_cents: String(entry.monthly),
          })),
        )
        .execute();
  }
}

export class PolicyNotPublishableError extends Error {
  override name = 'PolicyNotPublishableError';
  readonly violations: readonly ClassViolation[];

  constructor(reasons: readonly string[], violations: readonly ClassViolation[] = []) {
    super(`The policy cannot be published: ${reasons.join('; ')}`);
    this.violations = violations;
  }
}

/**
 * Publishes a draft as it is stored, once the class rules allow it. The context must be that of an
 * employer role, which sees every employee.
 */
export async function publishPolicy(
  trx: ScopedDatabase,
  id: string,
  publishedBy: string,
): Promise<void> {
  // The lock keeps the draft from changing between the check and its publication.
  const row = await versions(trx).where('id', '=', id).forUpdate().executeTakeFirst();
  if (!row) throw new PolicyNotPublishableError(['it does not exist']);
  const { policy, terms } = await readParts(trx, row);
  const employer: Employer = {
    ...terms,
    worksites: await readWorksites(trx),
    employees: await readEmployerRecords(trx),
  };
  const validation = validateForEmployer(policy, employer);
  if (validation.status === 'INVALID')
    throw new PolicyNotPublishableError(
      validation.problems.map(({ path, message }) => `${path} ${message}`),
    );
  if (!validation.publishable)
    throw new PolicyNotPublishableError(
      validation.violations.map(({ ruleId, classId }) => `${ruleId} in ${classId ?? 'the policy'}`),
      validation.violations,
    );
  await trx
    .updateTable('app.ichra_policy_version')
    .set({ status: 'PUBLISHED', published_at: sql<Date>`now()`, published_by: publishedBy })
    .where('id', '=', id)
    .execute();
}
