import {
  hasTenant,
  type PlatformRole,
  type Principal,
  type TenantRole,
} from '@benefitiq/database/runtime';
import {
  defaultFieldResolver,
  getDirectiveValues,
  GraphQLError,
  type GraphQLDirective,
  type GraphQLField,
  type GraphQLSchema,
} from 'graphql';
import type { RequestContext } from './context.ts';

export type AccessRule =
  | { readonly allow: 'PUBLIC' | 'AUTHENTICATED' | 'SELF' }
  | { readonly allow: 'TENANT'; readonly roles: readonly TenantRole[] }
  | { readonly allow: 'PLATFORM'; readonly platformRoles: readonly PlatformRole[] };

type OperationField = GraphQLField<unknown, RequestContext>;

function readRule(
  directive: GraphQLDirective,
  field: OperationField,
  coordinate: string,
): AccessRule {
  const values = field.astNode ? getDirectiveValues(directive, field.astNode) : undefined;
  if (!values) throw new Error(`${coordinate} does not declare @access`);
  const { allow, roles, platformRoles } = values as {
    allow: AccessRule['allow'];
    roles?: TenantRole[];
    platformRoles?: PlatformRole[];
  };
  const needsRoles = allow === 'TENANT';
  const needsPlatformRoles = allow === 'PLATFORM';
  if (needsRoles !== (roles?.length ?? 0) > 0)
    throw new Error(`${coordinate} must list roles for TENANT access, and only for it`);
  if (needsPlatformRoles !== (platformRoles?.length ?? 0) > 0)
    throw new Error(`${coordinate} must list platformRoles for PLATFORM access, and only for it`);
  if (allow === 'TENANT') return { allow, roles: roles ?? [] };
  if (allow === 'PLATFORM') return { allow, platformRoles: platformRoles ?? [] };
  return { allow };
}

function permits(rule: AccessRule, principal: Principal): boolean {
  switch (rule.allow) {
    case 'PUBLIC':
    case 'AUTHENTICATED':
      return true;
    case 'TENANT':
      return hasTenant(principal) && rule.roles.includes(principal.membership.role);
    case 'SELF':
      return principal.membership?.role === 'EMPLOYEE' && principal.employeeId !== null;
    case 'PLATFORM':
      return principal.platformRoles.some((role) => rule.platformRoles.includes(role));
  }
}

const refuse = (code: 'UNAUTHENTICATED' | 'FORBIDDEN', message: string) =>
  new GraphQLError(message, { extensions: { code } });

/**
 * Puts the declared rule in front of the resolver of every operation. Throws when an operation has
 * none, so a forgotten rule stops the server instead of opening a field.
 */
export function enforceAccess(schema: GraphQLSchema): ReadonlyMap<string, AccessRule> {
  const directive = schema.getDirective('access');
  if (!directive) throw new Error('The schema does not define @access');
  const rules = new Map<string, AccessRule>();
  for (const type of [
    schema.getQueryType(),
    schema.getMutationType(),
    schema.getSubscriptionType(),
  ]) {
    for (const field of Object.values(type?.getFields() ?? {}) as OperationField[]) {
      const coordinate = `${type?.name ?? ''}.${field.name}`;
      const rule = readRule(directive, field, coordinate);
      rules.set(coordinate, rule);
      const resolve = field.resolve ?? defaultFieldResolver;
      field.resolve = (source, args, context, info) => {
        if (rule.allow !== 'PUBLIC') {
          const { caller } = context;
          if (caller.state === 'ANONYMOUS') throw refuse('UNAUTHENTICATED', 'Sign in first');
          if (caller.state === 'UNREGISTERED' || !permits(rule, caller.principal))
            throw refuse('FORBIDDEN', 'You do not have access to this');
        }
        return resolve(source, args, context, info);
      };
    }
  }
  return rules;
}
