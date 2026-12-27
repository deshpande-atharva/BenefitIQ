import { ConfigError, loadMigrationConfig } from './config.ts';
import { migrateToLatest } from './migrator.ts';
import { createKysely, createOwnerPool } from './pools.ts';

try {
  const db = createKysely(createOwnerPool(loadMigrationConfig(process.env)));
  try {
    console.log(
      JSON.stringify({ msg: 'migrations up to date', applied: await migrateToLatest(db) }),
    );
  } finally {
    await db.destroy();
  }
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exitCode = 1;
}
