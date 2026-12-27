import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { MigrationConfig, RuntimeConfig } from './config.ts';
import type { Logger } from './logger.ts';

export interface Database {
  'app.schema_info': { key: string; value: string };
}

const connectionTimeoutMillis = 3_000;

export function createRuntimePool(config: RuntimeConfig, logger: Logger): Pool {
  const pool = new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: 'benefitiq_app',
    password: config.DB_APP_PASSWORD,
    application_name: 'benefitiq-api',
    connectionTimeoutMillis,
    query_timeout: 10_000,
    statement_timeout: 10_000,
  });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', (error) => {
    logger.error({ err: error }, 'idle database connection failed');
  });
  return pool;
}

export function createOwnerPool(config: MigrationConfig): Pool {
  return new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: 'benefitiq_owner',
    password: config.DB_OWNER_PASSWORD,
    application_name: 'benefitiq-migrate',
    connectionTimeoutMillis,
    max: 2,
  });
}

export const createKysely = (pool: Pool): Kysely<Database> =>
  new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
