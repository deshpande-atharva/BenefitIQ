import {
  hasTenant,
  type Principal,
  type RuntimeDatabase,
  type TenantPrincipal,
} from '@benefitiq/database/runtime';
import type { Loaders } from './loaders.ts';

/** Built by the server for each request. Nothing the client sends reaches it unverified. */
export interface RequestContext {
  readonly requestId: string;
  readonly database: RuntimeDatabase;
  readonly loaders: Loaders;
  readonly caller:
    | { readonly state: 'ANONYMOUS' }
    /** The token is valid, but no user is registered for it. */
    | { readonly state: 'UNREGISTERED' }
    | { readonly state: 'REGISTERED'; readonly principal: Principal };
}

/** The access rule ran first, so these only narrow the type. */
export function principalOf({ caller }: RequestContext): Principal {
  if (caller.state !== 'REGISTERED') throw new Error('An access rule is missing');
  return caller.principal;
}

export function tenantPrincipalOf(context: RequestContext): TenantPrincipal {
  const principal = principalOf(context);
  if (!hasTenant(principal)) throw new Error('An access rule is missing');
  return principal;
}
