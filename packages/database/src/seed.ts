import { createHash } from 'node:crypto';
import { examplePolicies, exampleWorkforce } from '@benefitiq/rules/fixtures';
import { sql, type Kysely, type Transaction } from 'kysely';
import { insertPolicyDraft, publishPolicy, type PolicyTerms } from './ichra-policies.ts';
import type { TenantRole } from './identity-tables.ts';
import type { Database } from './pools.ts';

type Workforce = ReturnType<typeof exampleWorkforce>;
type Employee = Workforce['employees'][number];

/** A version 8 UUID made from a name, so seeding twice gives the same ids. */
function idFor(name: string): string {
  const hex = createHash('sha256').update(`benefitiq seed: ${name}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-9${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Subjects are the user ids in docker/keycloak/benefitiq-realm.json. A test compares the two. */
const subject = (number: number) => `3f1c7a52-6b0e-4d8a-9c41-${String(number).padStart(12, '0')}`;

export interface SeedUser {
  readonly id: string;
  readonly subject: string;
  readonly username: string;
  readonly displayName: string;
  readonly role: TenantRole | null;
  readonly employeeId: string | null;
}

export interface SeedTenant {
  readonly id: string;
  readonly name: string;
  readonly users: readonly SeedUser[];
  readonly employees: readonly (Employee & { readonly recordId: string })[];
  readonly worksites: Workforce['worksites'];
  readonly policy: PolicyTerms & { readonly id: string };
}

const linked = [12, 13, 14];

function termsOf(workforce: Workforce): PolicyTerms {
  const [policy] = examplePolicies;
  if (!policy) throw new Error('There is no example policy');
  const { planYearStartsOn, precedingYearFullTimeEquivalents, employeesExpected } = workforce;
  return {
    policy,
    lookBack: 'LOOK_BACK_MONTH',
    terms: {
      planYearStartsOn,
      precedingYearFullTimeEquivalents,
      employeesExpected,
      povertyGuideline: workforce.povertyGuideline,
    },
  };
}

function tenant(key: string, name: string, order: number, workforce: Workforce): SeedTenant {
  const title = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  const employees = workforce.employees.map((employee, index) => {
    const number = index + 1;
    const label = `${title} employee ${String(number).padStart(3, '0')} (Synthetic)`;
    return { ...employee, name: label, recordId: idFor(`${key} employee ${String(number)}`) };
  });
  const user = (
    place: number,
    login: string,
    label: string,
    role: TenantRole,
    employeeId: string | null = null,
  ): SeedUser => ({
    id: idFor(`user ${key}.${login}`),
    subject: subject(order * 100 + place),
    username: `${key}.${login}@example.test`,
    displayName: `${title} ${label} (Synthetic)`,
    role,
    employeeId,
  });
  return {
    id: idFor(`tenant ${key}`),
    name,
    employees,
    worksites: workforce.worksites,
    policy: { id: idFor(`${key} policy 2027`), ...termsOf(workforce) },
    users: [
      user(1, 'admin', 'administrator', 'EMPLOYER_ADMIN'),
      user(2, 'approver', 'approver', 'EMPLOYER_APPROVER'),
      user(3, 'viewer', 'viewer', 'EMPLOYER_VIEWER'),
      ...linked.map((number, index) =>
        user(
          index + 4,
          `employee${String(index + 1)}`,
          `employee ${String(number).padStart(3, '0')}`,
          'EMPLOYEE',
          idFor(`${key} employee ${String(number)}`),
        ),
      ),
    ],
  };
}

export const seedTenants: readonly [SeedTenant, SeedTenant] = [
  tenant('prairie', 'Prairie Lantern Works (Synthetic)', 1, exampleWorkforce()),
  tenant('harbor', 'Harbor Thistle Goods (Synthetic)', 2, exampleWorkforce(20_270_202)),
];

/** Can sign in and belongs to no employer. */
export const unassignedUser: SeedUser = {
  id: idFor('user unassigned'),
  subject: subject(301),
  username: 'unassigned@example.test',
  displayName: 'Unassigned user (Synthetic)',
  role: null,
  employeeId: null,
};

/** The class that the example policy gives the employee. */
function classOf({ employment, worksite }: Employee): string {
  const status = employment[0]?.value;
  if (status?.bargainingUnit) return 'bargaining-unit';
  if (!status?.fullTime) return 'part-time';
  if (status.salaried) return 'full-time-salaried';
  return worksite[0]?.value === 'site-janesville' ? 'hourly-janesville' : 'hourly-madison';
}

const json = (value: unknown) =>
  JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? String(item) : item));

const setUser = (trx: Transaction<Database>, id: string) =>
  sql`SELECT set_config('app.user_id', ${id}, true)`.execute(trx);

async function insertUser(trx: Transaction<Database>, issuer: string, user: SeedUser) {
  await setUser(trx, user.id);
  await trx
    .insertInto('app.app_user')
    .values({
      id: user.id,
      issuer,
      subject: user.subject,
      display_name: user.displayName,
      email: user.username,
    })
    .execute();
}

/** What the employer holds that rows from before these columns lack. */
const employerRecord = (employee: Employee) => ({
  date_of_birth: employee.dateOfBirth,
  hired_on: employee.hiredOn,
  ichra_effective_on: employee.ichraEffectiveOn,
  dependent_count: json(
    employee.dependents.map(({ from, value }) => ({ from, value: value.length })),
  ),
  home_of_record: json(employee.residence),
});

async function insertEmployee(
  trx: Transaction<Database>,
  item: SeedTenant,
  employee: SeedTenant['employees'][number],
) {
  const user = item.users.find(({ employeeId }) => employeeId === employee.recordId);
  const pay = employee.pay.kind === 'HOURLY' ? employee.pay.rate : employee.pay.monthly;
  await trx
    .insertInto('app.employee')
    .values({
      tenant_id: item.id,
      id: employee.recordId,
      user_id: user?.id ?? null,
      name: employee.name,
      classes: [classOf(employee)],
      employment: json(employee.employment),
      worksites: json(
        employee.worksite.map(({ from, value }) => {
          const site = item.worksites.find(({ id }) => id === value);
          return { from, value: site ? { name: site.name, countyFips: site.countyFips } : null };
        }),
      ),
      pay_kind: employee.pay.kind,
      pay: json(pay),
      annual_wages: json({
        cents: employee.w2.annualWages,
        monthsEmployed: employee.w2.monthsEmployed,
        status: employee.w2.wages,
      }),
      ...employerRecord(employee),
    })
    .execute();
  if (!user) return;
  // Only the linked user's context may write the private record.
  await setUser(trx, user.id);
  await trx
    .insertInto('app.employee_private')
    .values({
      tenant_id: item.id,
      employee_id: employee.recordId,
      household_income: json(employee.householdIncome),
      household_members: json(
        employee.dependents.map(({ from, value }) => ({
          from,
          value: [
            { relationship: 'SELF', usesTobacco: employee.usesTobacco },
            ...value.map(({ relationship, dateOfBirth, usesTobacco }) => ({
              relationship,
              dateOfBirth,
              usesTobacco,
            })),
          ],
        })),
      ),
      residence: json(employee.residence),
    })
    .execute();
}

/** Publishes the tenant's policy as its approver. An employer role's context is already set. */
async function seedPolicy(trx: Transaction<Database>, item: SeedTenant): Promise<boolean> {
  const { id, ...terms } = item.policy;
  const present = await trx
    .selectFrom('app.ichra_policy_version')
    .select('id')
    .where('id', '=', id)
    .executeTakeFirst();
  if (present) return false;
  await trx
    .insertInto('app.worksite')
    .values(
      item.worksites.map((site) => ({
        tenant_id: item.id,
        name: site.name,
        county_fips: site.countyFips,
        zip_code: site.zipCode ?? '',
        rating_area: site.ratingArea,
      })),
    )
    .execute();
  await insertPolicyDraft(trx, item.id, id, terms);
  const approver = item.users.find(({ role }) => role === 'EMPLOYER_APPROVER');
  await publishPolicy(trx, id, approver?.id ?? '');
  return true;
}

/** Adds what is missing. Records that are complete stay as they are, with any edit made since. */
async function seedTenant(trx: Transaction<Database>, issuer: string, item: SeedTenant) {
  // Row policies bind the owner too, so each tenant is written in its own context.
  await sql`SELECT set_config('app.tenant_id', ${item.id}, true)`.execute(trx);
  const existing = await trx.selectFrom('app.tenant').select('id').executeTakeFirst();
  if (!existing) {
    await trx.insertInto('app.tenant').values({ id: item.id, name: item.name }).execute();
    for (const user of item.users) {
      await insertUser(trx, issuer, user);
      if (user.role)
        await trx
          .insertInto('app.membership')
          .values({ tenant_id: item.id, user_id: user.id, role: user.role })
          .execute();
    }
  }
  // An administrator of the tenant sees every record, which shows what is there already.
  await setUser(trx, item.users[0]?.id ?? '');
  const stored = await trx
    .selectFrom('app.employee')
    .select(['id', sql<boolean>`home_of_record IS NOT NULL`.as('complete')])
    .execute();
  const complete = new Map(stored.map((row) => [row.id, row.complete]));
  let changed = !existing;
  for (const employee of item.employees) {
    const found = complete.get(employee.recordId);
    if (found === true) continue;
    changed = true;
    if (found === undefined) {
      await insertEmployee(trx, item, employee);
      await setUser(trx, item.users[0]?.id ?? '');
    } else
      await trx
        .updateTable('app.employee')
        .set(employerRecord(employee))
        .where('id', '=', employee.recordId)
        .execute();
  }
  return { added: !existing, changed: (await seedPolicy(trx, item)) || changed };
}

/** Stores the synthetic tenants as the owner role and names those that were added or completed. */
export async function seed(owner: Kysely<Database>, issuer: string): Promise<string[]> {
  return owner.transaction().execute(async (trx) => {
    const changed: string[] = [];
    let added = 0;
    for (const item of seedTenants) {
      const result = await seedTenant(trx, issuer, item);
      if (result.changed) changed.push(item.name);
      if (result.added) added += 1;
    }
    if (added === seedTenants.length) await insertUser(trx, issuer, unassignedUser);
    return changed;
  });
}
