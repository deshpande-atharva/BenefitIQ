import { Kysely, PostgresDialect } from 'kysely';
import { Pool, type PoolConfig } from 'pg';
import type { ImporterConfig, MigrationConfig } from './config.ts';

export interface Database {
  'app.schema_info': { key: string; value: string };
}

const connectionTimeoutMillis = 3_000;

export function createPool(
  config: { DB_HOST: string; DB_PORT: number; DB_NAME: string },
  options: Pick<PoolConfig, 'user' | 'password' | 'application_name'> & PoolConfig,
): Pool {
  return new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    connectionTimeoutMillis,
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

export const createKysely = (pool: Pool): Kysely<Database> =>
  new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
