import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'kysely';
import type { RuntimeConfig } from './config.ts';
import { createPlanData, type PlanData } from './plan-data.ts';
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
  readEmployerRecords,
  readPublishedPolicy,
  readWorksites,
  toEmployerRecord,
  type PolicyVersion,
} from './ichra-policies.ts';
export type { PlanData } from './plan-data.ts';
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
  readonly plans: PlanData;
  /** Runs `fn` and counts the queries that it causes, without BEGIN and COMMIT. */
  counted<T>(fn: () => Promise<T>): Promise<{ readonly result: T; readonly queries: number }>;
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
  const counters = new AsyncLocalStorage<{ queries: number }>();
  const db = createKysely(pool, () => {
    const counter = counters.getStore();
    if (counter) counter.queries += 1;
  });
  return {
    plans: createPlanData(db),
    counted: (fn) => {
      const counter = { queries: 0 };
      return counters.run(counter, async () => ({ result: await fn(), queries: counter.queries }));
    },
    ping: async () => {
      await sql`SELECT 1`.execute(db);
    },
    resolvePrincipal: (identity) => resolvePrincipal(db, identity),
    withPrincipal: (principal, fn) => withPrincipal(db, principal, fn),
    withTenant: (principal, fn) => withTenant(db, principal, fn),
    close: () => db.destroy(),
  };
}
