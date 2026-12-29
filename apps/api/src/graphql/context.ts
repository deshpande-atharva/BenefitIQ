import type { Principal, RuntimeDatabase } from '@benefitiq/database/runtime';

/** Built by the server for each request. Nothing the client sends reaches it unverified. */
export interface RequestContext {
  readonly requestId: string;
  readonly database: RuntimeDatabase;
  readonly caller:
    | { readonly state: 'ANONYMOUS' }
    /** The token is valid, but no user is registered for it. */
    | { readonly state: 'UNREGISTERED' }
    | { readonly state: 'REGISTERED'; readonly principal: Principal };
}
