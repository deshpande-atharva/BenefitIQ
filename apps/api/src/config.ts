import { z } from 'zod';

const port = z
  .string()
  .regex(/^\d+$/, 'must be an integer')
  .transform(Number)
  .pipe(z.number().min(1).max(65_535));

const databaseFields = {
  DB_HOST: z.string().min(1),
  DB_PORT: port,
  DB_NAME: z.string().min(1),
};

const logLevel = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info');

const runtimeSchema = z.object({
  ...databaseFields,
  NODE_ENV: z.enum(['development', 'test', 'production']),
  LOG_LEVEL: logLevel,
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: port,
  DB_APP_PASSWORD: z.string().min(1),
});

const migrationSchema = z.object({
  ...databaseFields,
  LOG_LEVEL: logLevel,
  DB_OWNER_PASSWORD: z.string().min(1),
});

export type RuntimeConfig = z.infer<typeof runtimeSchema>;
export type MigrationConfig = z.infer<typeof migrationSchema>;
export type Environment = Record<string, string | undefined>;

export class ConfigError extends Error {
  override name = 'ConfigError';
}

function parse<T extends z.ZodType>(schema: T, env: Environment): z.output<T> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  // Only variable names and rule messages are reported, never the rejected values.
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return env[name] === undefined ? `${name}: is required` : `${name}: ${issue.message}`;
  });
  throw new ConfigError(`Invalid configuration\n  ${problems.join('\n  ')}`);
}

export const loadRuntimeConfig = (env: Environment): RuntimeConfig => parse(runtimeSchema, env);

export const loadMigrationConfig = (env: Environment): MigrationConfig =>
  parse(migrationSchema, env);
