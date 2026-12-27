import { ConfigError, loadMigrationConfig } from './config.ts';
import { createKysely, createOwnerPool } from './database.ts';
import { createLogger } from './logger.ts';
import { migrateToLatest } from './migrator.ts';

try {
  const config = loadMigrationConfig(process.env);
  const logger = createLogger(config.LOG_LEVEL);
  const db = createKysely(createOwnerPool(config));
  try {
    const applied = await migrateToLatest(db);
    logger.info({ applied }, 'migrations up to date');
  } catch (error) {
    logger.error({ err: error }, 'migration failed');
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
