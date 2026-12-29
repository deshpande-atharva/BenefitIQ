import {
  databaseFields,
  parseConfig,
  portField,
  type Environment,
} from '@benefitiq/database/runtime';
import { z } from 'zod';

const runtimeSchema = z.object({
  ...databaseFields,
  NODE_ENV: z.enum(['development', 'test', 'production']),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: portField,
  DB_APP_PASSWORD: z.string().min(1),
  /** Compared with the token's issuer exactly. */
  OIDC_ISSUER: z.url(),
  OIDC_JWKS_URI: z.url(),
  OIDC_AUDIENCE: z.string().min(1),
});

export type RuntimeConfig = z.infer<typeof runtimeSchema>;

export const loadRuntimeConfig = (env: Environment): RuntimeConfig =>
  parseConfig(runtimeSchema, env);
