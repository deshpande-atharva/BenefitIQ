import { sql, type Kysely, type Transaction } from 'kysely';
import type { PlatformRole, TenantRole } from './identity-tables.ts';
import type { Database } from './pools.ts';

/** What a verified token says about its holder. */
export interface TokenIdentity {
  readonly issuer: string;
  readonly subject: string;
}

/** Who a request acts for, read from the database. Only `resolvePrincipal` makes one. */
export interface Principal {
  readonly userId: string;
  readonly membership: { readonly tenantId: string; readonly role: TenantRole } | null;
  /** The employee record linked to the user. */
  readonly employeeId: string | null;
  readonly platformRoles: readonly PlatformRole[];
}

export interface TenantPrincipal extends Principal {
  readonly membership: NonNullable<Principal['membership']>;
}

export type ScopedDatabase = Transaction<Database>;

export const hasTenant = (principal: Principal): principal is TenantPrincipal =>
  principal.membership !== null;

const issued = new WeakSet<Principal>();

/** Applies to this transaction only. The settings are empty again after commit or rollback. */
async function setContext(
  trx: ScopedDatabase,
  settings: {
    readonly userId?: string;
    readonly tenantId?: string;
    readonly identity?: TokenIdentity;
  },
): Promise<void> {
  await sql`SELECT set_config('app.user_id', ${settings.userId ?? ''}, true),
                   set_config('app.tenant_id', ${settings.tenantId ?? ''}, true),
                   set_config('app.issuer', ${settings.identity?.issuer ?? ''}, true),
                   set_config('app.subject', ${settings.identity?.subject ?? ''}, true)`.execute(
    trx,
  );
}

/** Null when no user is registered for the identity. */
export async function resolvePrincipal(
  db: Kysely<Database>,
  identity: TokenIdentity,
): Promise<Principal | null> {
  const principal = await db.transaction().execute(async (trx): Promise<Principal | null> => {
    await setContext(trx, { identity });
    const user = await trx
      .selectFrom('app.app_user')
      .select('id')
      .where('issuer', '=', identity.issuer)
      .where('subject', '=', identity.subject)
      .executeTakeFirst();
    if (!user) return null;
    await setContext(trx, { userId: user.id });
    const membership = await trx
      .selectFrom('app.membership')
      .select(['tenant_id as tenantId', 'role'])
      .where('user_id', '=', user.id)
      .executeTakeFirst();
    const roles = await trx
      .selectFrom('app.platform_role')
      .select('role')
      .where('user_id', '=', user.id)
      .orderBy('role')
      .execute();
    let employeeId: string | null = null;
    if (membership) {
      await setContext(trx, { userId: user.id, tenantId: membership.tenantId });
      const employee = await trx
        .selectFrom('app.employee')
        .select('id')
        .where('user_id', '=', user.id)
        .executeTakeFirst();
      employeeId = employee?.id ?? null;
    }
    return {
      userId: user.id,
      membership: membership ?? null,
      employeeId,
      platformRoles: roles.map(({ role }) => role),
    };
  });
  if (principal) issued.add(principal);
  return principal;
}

function requireIssued(principal: Principal): void {
  if (!issued.has(principal)) throw new Error('The principal was not resolved from the database');
}

/** Runs `fn` with the user's own context and no tenant. */
export async function withPrincipal<T>(
  db: Kysely<Database>,
  principal: Principal,
  fn: (trx: ScopedDatabase) => Promise<T>,
): Promise<T> {
  requireIssued(principal);
  return db.transaction().execute(async (trx) => {
    await setContext(trx, { userId: principal.userId });
    return fn(trx);
  });
}

/** Runs `fn` with the context of the user and the user's own tenant. */
export async function withTenant<T>(
  db: Kysely<Database>,
  principal: TenantPrincipal,
  fn: (trx: ScopedDatabase) => Promise<T>,
): Promise<T> {
  requireIssued(principal);
  return db.transaction().execute(async (trx) => {
    await setContext(trx, {
      userId: principal.userId,
      tenantId: principal.membership.tenantId,
    });
    return fn(trx);
  });
}
