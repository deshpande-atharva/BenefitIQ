import { Pool } from 'pg';
import { createApi } from './api';
import { createAuth } from './auth';
import { loadConfig } from './config';
import { createProvider } from './provider';
import { createSessionStore } from './sessions';

/** Names what failed. Response bodies and tokens stay out of the log. */
function log(message: string, error: unknown): void {
  const chain: string[] = [];
  for (let at = error; at instanceof Error && chain.length < 5; at = at.cause) {
    const code = 'code' in at && typeof at.code === 'string' ? ` ${at.code}` : '';
    chain.push(`${at.name}${code}: ${at.message}`);
  }
  console.error(JSON.stringify({ level: 'error', msg: message, causes: chain }));
}

function create() {
  const config = loadConfig(process.env);
  const pool = new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: 'benefitiq_web',
    password: config.DB_WEB_PASSWORD,
    application_name: 'benefitiq-web',
    max: 10,
    connectionTimeoutMillis: 3_000,
    query_timeout: 10_000,
    statement_timeout: 10_000,
  });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', (error) => {
    log('idle database connection failed', error);
  });
  const api = createApi(config.API_URL);
  const auth = createAuth({
    config,
    provider: createProvider(config),
    sessions: createSessionStore(pool, config.SESSION_KEY),
    api,
    log,
  });
  return { config, api, auth, log };
}

let services: ReturnType<typeof create> | undefined;

/** Created on first use, so that a build needs no configuration. */
export const getServices = () => (services ??= create());
