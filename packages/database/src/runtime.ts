import { sql } from 'kysely';
import type { RuntimeConfig } from './config.ts';
import { createKysely, createPool } from './pools.ts';
import {
  resolvePrincipal,
  withPrincipal,
  withTenant,
  type Principal,
  type ScopedDatabase,
  type TenantPrincipal,
  type TokenIdentity,
} from './tenant-context.ts';

export {
  ConfigError,
  databaseFields,
  parseConfig,
  portField,
  type Environment,
  type RuntimeConfig,
} from './config.ts';
export type * from './identity-tables.ts';
export {
  hasTenant,
  type Principal,
  type ScopedDatabase,
  type TenantPrincipal,
  type TokenIdentity,
} from './tenant-context.ts';

/** All the API can do with the database. The connection pool itself stays in this package. */
export interface RuntimeDatabase {
  ping(): Promise<void>;
  resolvePrincipal(identity: TokenIdentity): Promise<Principal | null>;
  withPrincipal<T>(principal: Principal, fn: (trx: ScopedDatabase) => Promise<T>): Promise<T>;
  withTenant<T>(principal: TenantPrincipal, fn: (trx: ScopedDatabase) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function openRuntimeDatabase(
  config: RuntimeConfig,
  options: { readonly onIdleError: (error: Error) => void; readonly maximumConnections?: number },
): RuntimeDatabase {
  const pool = createPool(config, {
    user: 'benefitiq_app',
    password: config.DB_APP_PASSWORD,
    application_name: 'benefitiq-api',
    max: options.maximumConnections ?? 10,
    query_timeout: 10_000,
    statement_timeout: 10_000,
  });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', options.onIdleError);
  const db = createKysely(pool);
  return {
    ping: async () => {
      await sql`SELECT 1`.execute(db);
    },
    resolvePrincipal: (identity) => resolvePrincipal(db, identity),
    withPrincipal: (principal, fn) => withPrincipal(db, principal, fn),
    withTenant: (principal, fn) => withTenant(db, principal, fn),
    close: () => db.destroy(),
  };
}
