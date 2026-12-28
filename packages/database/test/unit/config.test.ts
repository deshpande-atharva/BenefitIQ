import { describe, expect, it } from 'vitest';
import { loadImporterConfig, loadMigrationConfig } from '../../src/index.ts';

const connection = { DB_HOST: '127.0.0.1', DB_PORT: '5433', DB_NAME: 'benefitiq' };

describe('loadMigrationConfig', () => {
  it('requires the owner password and ignores the runtime password', () => {
    const env = { ...connection, DB_APP_PASSWORD: 'app-value' };
    expect(() => loadMigrationConfig(env)).toThrow('DB_OWNER_PASSWORD: is required');
    expect(loadMigrationConfig({ ...env, DB_OWNER_PASSWORD: 'x' })).not.toHaveProperty(
      'DB_APP_PASSWORD',
    );
  });
});

describe('loadImporterConfig', () => {
  it('requires the importer password and ignores the owner password', () => {
    const env = { ...connection, DB_OWNER_PASSWORD: 'owner-value' };
    expect(() => loadImporterConfig(env)).toThrow('DB_IMPORTER_PASSWORD: is required');
    expect(loadImporterConfig({ ...env, DB_IMPORTER_PASSWORD: 'x' })).not.toHaveProperty(
      'DB_OWNER_PASSWORD',
    );
  });
});
