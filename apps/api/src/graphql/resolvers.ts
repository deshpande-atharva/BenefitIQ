import { hasTenant, type ScopedDatabase } from '@benefitiq/database/runtime';
import { comparisonOptions } from '@benefitiq/rules/present';
import { principalOf, type RequestContext } from './context.ts';
import {
  loadAffordability,
  loadComparison,
  loadComparisonData,
  loadNetCost,
  loadOffer,
  loadPlanDetail,
  loadReversal,
  readMe,
  updateHousehold,
} from './employee-results.ts';
import { employeeFields, type EmployeeRow } from './employees.ts';
import { loadClassSummary, loadPublishedPolicy, loadSafeHarbors } from './employer-results.ts';
import type { Resolvers } from './generated.ts';
import { decodeId } from './ids.ts';

export interface ServiceInfo {
  name: string;
  version: string;
}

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

async function readViewer(context: RequestContext) {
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
}

const isFound = (row: EmployeeRow | null) => row !== null;

export const createResolvers = (service: ServiceInfo): Resolvers => ({
  Query: {
    serviceInfo: () => service,
    viewer: (_source, _args, context) => readViewer(context),
    employees: async (_source, _args, { loaders }) => (await loaders.workforce()).rows,
    employee: (_source, args, { loaders }) => {
      const id = decodeId('employee', args.id);
      return id === null ? null : loaders.employees.load(id);
    },
    me: (_source, _args, context) => readMe(context),
    myOffer: (_source, { planYear }, context) => loadOffer(context, planYear),
    myAffordability: (_source, { month }, context) => loadAffordability(context, month),
    comparisonOptions: () => comparisonOptions(),
    myComparison: (_source, { input }, context) => loadComparison(context, input),
    myReversal: (_source, { input, first, second }, context) =>
      loadReversal(context, input, first, second),
    myPlanDetail: (_source, { variantId, input }, context) =>
      loadPlanDetail(context, variantId, input),
    myNetCost: (_source, { input }, context) => loadNetCost(context, input),
    myComparisonData: (_source, { month }, context) => loadComparisonData(context, month),
    publishedPolicy: (_source, { planYear }, context) => loadPublishedPolicy(context, planYear),
    workforceSafeHarbors: (_source, args, context) => loadSafeHarbors(context, args),
    classSummary: (_source, { month }, context) => loadClassSummary(context, month),
  },
  Mutation: {
    recordSignIn: (_source, _args, context) => recordSession(context, 'SIGN_IN'),
    recordSignOut: (_source, _args, context) => recordSession(context, 'SIGN_OUT'),
    updateMyHousehold: (_source, { input }, context) => updateHousehold(context, input),
  },
  Employee: employeeFields,
  SafeHarborRow: {
    employee: async ({ employeeId }, _args, { loaders }) => {
      const row = await loaders.employees.load(employeeId);
      if (!row) throw new Error('An assessed employee is missing');
      return row;
    },
  },
  ClassViolation: {
    employees: async ({ employeeIds }, _args, { loaders }) =>
      (await Promise.all(employeeIds.map((id) => loaders.employees.load(id)))).filter(isFound),
  },
});
