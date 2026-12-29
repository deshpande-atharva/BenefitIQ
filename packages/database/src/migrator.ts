import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sql, type Kysely } from 'kysely';
import { Migrator, type Migration, type MigrationProvider } from 'kysely/migration';
import type { Database } from './pools.ts';

const migrationsUrl = new URL('../migrations/', import.meta.url);

class SqlFileProvider implements MigrationProvider {
  async getMigrations(): Promise<Record<string, Migration>> {
    const files = (await readdir(fileURLToPath(migrationsUrl))).filter((f) => f.endsWith('.sql'));
    const entries = await Promise.all(
      files.map(async (file): Promise<[string, Migration]> => {
        const text = await readFile(new URL(file, migrationsUrl), 'utf8');
        return [
          file.slice(0, -'.sql'.length),
          {
            up: async (db) => {
              await sql.raw(text).execute(db);
            },
          },
        ];
      }),
    );
    return Object.fromEntries(entries);
  }
}

/** Runs what is outstanding, up to and including `last` when it is named. */
export async function migrateToLatest(db: Kysely<Database>, last?: string): Promise<string[]> {
  const migrator = new Migrator({
    db,
    provider: new SqlFileProvider(),
    migrationTableSchema: 'app',
  });
  const { error, results } = await (last === undefined
    ? migrator.migrateToLatest()
    : migrator.migrateTo(last));
  if (error !== undefined) {
    const failed = results?.find((result) => result.status === 'Error')?.migrationName;
    throw new Error(failed ? `Migration ${failed} failed` : 'Migration run failed', {
      cause: error,
    });
  }
  return (results ?? []).map((result) => result.migrationName);
}
