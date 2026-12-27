import { createPool } from '@benefitiq/database';
import type { Pool } from 'pg';
import type { RuntimeConfig } from './config.ts';
import type { Logger } from './logger.ts';

export function createRuntimePool(config: RuntimeConfig, logger: Logger): Pool {
  const pool = createPool(config, {
    user: 'benefitiq_app',
    password: config.DB_APP_PASSWORD,
    application_name: 'benefitiq-api',
    query_timeout: 10_000,
    statement_timeout: 10_000,
  });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', (error) => {
    logger.error({ err: error }, 'idle database connection failed');
  });
  return pool;
}
