import { z } from 'zod';

export const portField = z
  .string()
  .regex(/^\d+$/, 'must be an integer')
  .transform(Number)
  .pipe(z.number().min(1).max(65_535));

export const databaseFields = {
  DB_HOST: z.string().min(1),
  DB_PORT: portField,
  DB_NAME: z.string().min(1),
};

const migrationSchema = z.object({ ...databaseFields, DB_OWNER_PASSWORD: z.string().min(1) });
const importerSchema = z.object({ ...databaseFields, DB_IMPORTER_PASSWORD: z.string().min(1) });
const runtimeSchema = z.object({ ...databaseFields, DB_APP_PASSWORD: z.string().min(1) });

export type MigrationConfig = z.infer<typeof migrationSchema>;
export type ImporterConfig = z.infer<typeof importerSchema>;
export type RuntimeConfig = z.infer<typeof runtimeSchema>;
export type Environment = Record<string, string | undefined>;

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function parseConfig<T extends z.ZodType>(schema: T, env: Environment): z.output<T> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  // Only variable names and rule messages are reported, never the rejected values.
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return env[name] === undefined ? `${name}: is required` : `${name}: ${issue.message}`;
  });
  throw new ConfigError(`Invalid configuration\n  ${problems.join('\n  ')}`);
}

export const loadMigrationConfig = (env: Environment): MigrationConfig =>
  parseConfig(migrationSchema, env);

export const loadImporterConfig = (env: Environment): ImporterConfig =>
  parseConfig(importerSchema, env);

export const loadRuntimeConfig = (env: Environment): RuntimeConfig =>
  parseConfig(runtimeSchema, env);
