import { ConfigError } from '@benefitiq/database';
import { describe, expect, it } from 'vitest';
import { loadRuntimeConfig } from '../../src/config.ts';

const valid = {
  NODE_ENV: 'test',
  API_PORT: '4000',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5433',
  DB_NAME: 'benefitiq',
  DB_APP_PASSWORD: 'app-value',
  OIDC_ISSUER: 'http://127.0.0.1:8081/realms/benefitiq',
  OIDC_JWKS_URI: 'http://127.0.0.1:8081/keys',
  OIDC_AUDIENCE: 'benefitiq-api',
};

describe('loadRuntimeConfig', () => {
  it('parses a valid environment and applies defaults', () => {
    expect(loadRuntimeConfig(valid)).toEqual({
      ...valid,
      API_PORT: 4000,
      DB_PORT: 5433,
      API_HOST: '127.0.0.1',
      LOG_LEVEL: 'info',
    });
  });

  it.each(Object.keys(valid))('rejects a missing %s and names it', (name) => {
    expect(() => loadRuntimeConfig({ ...valid, [name]: undefined })).toThrow(
      `${name}: is required`,
    );
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['LOG_LEVEL', 'loud'],
    ['API_PORT', '0'],
    ['API_PORT', '65536'],
    ['API_PORT', '40.5'],
    ['DB_PORT', 'abc'],
    ['DB_APP_PASSWORD', ''],
    ['OIDC_ISSUER', 'not a url'],
    ['OIDC_JWKS_URI', ''],
    ['OIDC_AUDIENCE', ''],
  ])('rejects %s=%j', (name, value) => {
    expect(() => loadRuntimeConfig({ ...valid, [name]: value })).toThrow(ConfigError);
    expect(() => loadRuntimeConfig({ ...valid, [name]: value })).toThrow(`${name}: `);
  });

  it('reports every problem at once without echoing values', () => {
    let message = '';
    try {
      loadRuntimeConfig({ ...valid, DB_PORT: 'hunter2', API_PORT: undefined });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('DB_PORT: must be an integer');
    expect(message).toContain('API_PORT: is required');
    expect(message).not.toContain('hunter2');
  });
});
