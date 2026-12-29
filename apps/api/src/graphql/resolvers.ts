import {
  hasTenant,
  type EmployeeTable,
  type Principal,
  type ScopedDatabase,
  type Since,
  type TenantPrincipal,
} from '@benefitiq/database/runtime';
import type { RequestContext } from './context.ts';
import { decodeId, encodeId } from './ids.ts';

export interface ServiceInfo {
  name: string;
  version: string;
}

/** The access rule ran first, so these only narrow the type. */
function principalOf({ caller }: RequestContext): Principal {
  if (caller.state !== 'REGISTERED') throw new Error('An access rule is missing');
  return caller.principal;
}
function tenantPrincipalOf(context: RequestContext): TenantPrincipal {
  const principal = principalOf(context);
  if (!hasTenant(principal)) throw new Error('An access rule is missing');
  return principal;
}

const amounts = (periods: readonly Since<string>[]) =>
  periods.map(({ from, value }) => ({ from, cents: value }));

const employees = (trx: ScopedDatabase) =>
  trx
    .selectFrom('app.employee')
    .select([
      'id',
      'name',
      'classes',
      'employment',
      'worksites',
      'pay_kind',
      'pay',
      'annual_wages',
      'date_of_birth',
      'dependent_count',
      'home_of_record',
    ])
    .orderBy('name')
    .orderBy('id');

type EmployeeRow = Awaited<ReturnType<ReturnType<typeof employees>['execute']>>[number];

const showEmployee = (row: EmployeeRow) => ({
  id: encodeId('employee', row.id),
  name: row.name,
  classes: row.classes,
  employment: row.employment.map(({ from, value }) => ({ from, ...value })),
  worksites: row.worksites.map(({ from, value }) => ({
    from,
    name: value?.name ?? null,
    countyFips: value?.countyFips ?? null,
  })),
  payKind: row.pay_kind satisfies EmployeeTable['pay_kind'],
  pay: amounts(row.pay),
  annualWages: row.annual_wages,
  dateOfBirth: row.date_of_birth,
  dependentCount: row.dependent_count.map(({ from, value }) => ({ from, count: value })),
  homeOfRecord: row.home_of_record.map(({ from, value }) => ({ from, ...value })),
});

async function recordSession(context: RequestContext, action: 'SIGN_IN' | 'SIGN_OUT') {
  const principal = principalOf(context);
  if (!hasTenant(principal)) return false;
  await context.database.withTenant(principal, (trx) =>
    trx
      .insertInto('app.audit_event')
      .values({
        tenant_id: principal.membership.tenantId,
        actor_user_id: principal.userId,
        action,
        entity_type: 'APP_USER',
        entity_id: principal.userId,
        request_id: context.requestId,
      })
      .execute(),
  );
  return true;
}

export const createResolvers = (service: ServiceInfo) => ({
  Query: {
    serviceInfo: () => service,
    viewer: async (_source: unknown, _args: unknown, context: RequestContext) => {
      const principal = principalOf(context);
      const user = (trx: ScopedDatabase) =>
        trx
          .selectFrom('app.app_user')
          .select('display_name as displayName')
          .where('id', '=', principal.userId)
          .executeTakeFirstOrThrow();
      if (!hasTenant(principal))
        return {
          user: await context.database.withPrincipal(principal, user),
          tenant: null,
          role: null,
        };
      return context.database.withTenant(principal, async (trx) => ({
        user: await user(trx),
        tenant: await trx.selectFrom('app.tenant').select('name').executeTakeFirstOrThrow(),
        role: principal.membership.role,
      }));
    },
    employees: async (_source: unknown, _args: unknown, context: RequestContext) => {
      const rows = await context.database.withTenant(tenantPrincipalOf(context), (trx) =>
        employees(trx).execute(),
      );
      return rows.map(showEmployee);
    },
    employee: async (_source: unknown, args: { id: string }, context: RequestContext) => {
      const id = decodeId('employee', args.id);
      if (id === null) return null;
      const row = await context.database.withTenant(tenantPrincipalOf(context), (trx) =>
        employees(trx).where('id', '=', id).executeTakeFirst(),
      );
      return row ? showEmployee(row) : null;
    },
    me: async (_source: unknown, _args: unknown, context: RequestContext) => {
      const principal = tenantPrincipalOf(context);
      const id = principal.employeeId ?? '';
      return context.database.withTenant(principal, async (trx) => {
        const row = await employees(trx).where('id', '=', id).executeTakeFirstOrThrow();
        const own = await trx
          .selectFrom('app.employee_private')
          .select(['household_income', 'household_members', 'residence'])
          .where('employee_id', '=', id)
          .executeTakeFirstOrThrow();
        return {
          employee: showEmployee(row),
          private: {
            householdIncome: amounts(own.household_income),
            householdMembers: own.household_members.map(({ from, value }) => ({
              from,
              members: value.map((member) =>
                member.relationship === 'SELF'
                  ? { ...member, dateOfBirth: row.date_of_birth }
                  : member,
              ),
            })),
            residence: own.residence.map(({ from, value }) => ({ from, ...value })),
          },
        };
      });
    },
  },
  Mutation: {
    recordSignIn: (_source: unknown, _args: unknown, context: RequestContext) =>
      recordSession(context, 'SIGN_IN'),
    recordSignOut: (_source: unknown, _args: unknown, context: RequestContext) =>
      recordSession(context, 'SIGN_OUT'),
  },
});
