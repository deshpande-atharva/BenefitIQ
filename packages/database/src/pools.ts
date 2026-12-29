import { Kysely, PostgresDialect } from 'kysely';
import { Pool, TypeOverrides, types, type PoolConfig } from 'pg';
import type { ImporterConfig, MigrationConfig, RuntimeConfig } from './config.ts';
import type { IdentityTables } from './identity-tables.ts';
import type { PolicyTables } from './policy-tables.ts';
import type { PublishedViews } from './published-views.ts';

export interface Database extends PublishedViews, IdentityTables, PolicyTables {
  'app.schema_info': { key: string; value: string };
}

const connectionTimeoutMillis = 3_000;

/** Dates stay text. The driver would otherwise turn a calendar date into a local midnight. */
const textDates = new TypeOverrides();
textDates.setTypeParser(types.builtins.DATE, (value) => value);

export function createPool(
  config: { DB_HOST: string; DB_PORT: number; DB_NAME: string },
  options: Pick<PoolConfig, 'user' | 'password' | 'application_name'> & PoolConfig,
): Pool {
  return new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    connectionTimeoutMillis,
    types: textDates,
    ...options,
  });
}

export const createOwnerPool = (config: MigrationConfig): Pool =>
  createPool(config, {
    user: 'benefitiq_owner',
    password: config.DB_OWNER_PASSWORD,
    application_name: 'benefitiq-migrate',
    max: 2,
  });

export const createImporterPool = (config: ImporterConfig): Pool =>
  createPool(config, {
    user: 'benefitiq_importer',
    password: config.DB_IMPORTER_PASSWORD,
    application_name: 'benefitiq-import',
    max: 3,
  });

export const createRuntimePool = (config: RuntimeConfig): Pool =>
  createPool(config, {
    user: 'benefitiq_app',
    password: config.DB_APP_PASSWORD,
    application_name: 'benefitiq-rules',
    max: 2,
  });

export const createKysely = (pool: Pool, onQuery?: () => void): Kysely<Database> =>
  new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
    ...(onQuery ? { log: onQuery } : {}),
  });
