import { openRuntimeDatabase } from '@benefitiq/database/runtime';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { InvalidTokenError, VerificationUnavailableError } from '../../src/authentication.ts';
import type { RuntimeConfig } from '../../src/config.ts';
import { createApiSchema } from '../../src/graphql/handler.ts';
import { createLogger } from '../../src/logger.ts';
import { listen, postGraphql } from '../server.ts';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function start(nodeEnv: RuntimeConfig['NODE_ENV']) {
  const lines: string[] = [];
  const logger = createLogger('info', { write: (line) => void lines.push(line) });
  // Port 1 is closed, so any query fails to connect.
  const database = openRuntimeDatabase(
    { DB_HOST: '127.0.0.1', DB_PORT: 1, DB_NAME: 'none', DB_APP_PASSWORD: 'pool-secret-value' },
    { onIdleError: () => undefined },
  );
  const { url, close } = await listen(
    createApp({
      config: { NODE_ENV: nodeEnv },
      logger,
      database,
      verifyToken: (token) =>
        Promise.reject(
          token === 'unverifiable'
            ? new VerificationUnavailableError('no keys')
            : new InvalidTokenError('ERR_TEST'),
        ),
      api: createApiSchema({ name: 'benefitiq-api', version: '1.2.3' }),
      operations: { trusted: new Map(), allowOthers: true },
    }),
  );
  cleanups.push(close, () => database.close());
  const query = (text: string) =>
    fetch(`${url}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: text }),
    });
  return { url, lines, query };
}

describe('HTTP application', () => {
  it('stays live but reports not ready when the database is unreachable', async () => {
    const { url, lines } = await start('production');
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    const ready = await fetch(`${url}/readyz`);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({ status: 'unavailable' });
    expect(lines.join('')).toContain('readiness check failed');
    expect(lines.join('')).not.toContain('pool-secret-value');
  });

  it('answers the serviceInfo query', async () => {
    const { query } = await start('production');
    const response = await query('{ serviceInfo { name version } }');
    expect(await response.json()).toEqual({
      data: { serviceInfo: { name: 'benefitiq-api', version: '1.2.3' } },
    });
  });

  it('allows introspection in development', async () => {
    const { query } = await start('development');
    const response = await query('{ __schema { queryType { name } } }');
    expect(await response.json()).toEqual({ data: { __schema: { queryType: { name: 'Query' } } } });
  });

  it.each(['test', 'production'] as const)('rejects introspection in %s', async (nodeEnv) => {
    const { query } = await start(nodeEnv);
    const body: unknown = await (await query('{ __schema { queryType { name } } }')).json();
    expect(body).not.toHaveProperty('data');
    expect(body).toHaveProperty(
      'errors.0.message',
      expect.stringContaining('introspection has been disabled'),
    );
  });

  it('asks for a sign-in before it touches the database', async () => {
    const { url } = await start('production');
    for (const query of [
      '{ viewer { role } }',
      '{ employees { id } }',
      '{ me { employee { id } } }',
      'mutation { recordSignIn }',
    ]) {
      const { body } = await postGraphql(url, { query });
      expect(body.errors?.map(({ extensions }) => extensions?.code)).toEqual(['UNAUTHENTICATED']);
    }
  });

  it('refuses a bad token even for a public operation, and keeps it out of the log', async () => {
    const { url, lines } = await start('production');
    const query = '{ serviceInfo { name } }';
    const invalid = await postGraphql(
      url,
      { query },
      { authorization: 'Bearer secret.token.value' },
    );
    expect(invalid).toMatchObject({ status: 401, body: { error: 'invalid_token' } });
    expect(invalid.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
    const basic = await postGraphql(url, { query }, { authorization: 'Basic c2VjcmV0' });
    expect(basic.status).toBe(401);
    const unknown = await postGraphql(url, { query }, { authorization: 'Bearer unverifiable' });
    expect(unknown).toMatchObject({ status: 503, body: { error: 'verification_unavailable' } });
    expect(lines.join('')).not.toMatch(/secret\.token|c2VjcmV0/);
  });

  it('refuses large bodies, batches and mutations sent with GET', async () => {
    const { url } = await start('production');
    const large = await postGraphql(url, {
      query: `{ serviceInfo { name } } #${'x'.repeat(65_536)}`,
    });
    expect(large).toMatchObject({ status: 413, body: { error: 'request_too_large' } });
    const batch = await fetch(`${url}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([{ query: '{ serviceInfo { name } }' }]),
    });
    expect(batch.ok).toBe(false);
    const get = await fetch(
      `${url}/graphql?query=${encodeURIComponent('mutation { recordSignIn }')}`,
    );
    expect(get.status).toBe(405);
  });

  it('logs a request ID that matches the response header and omits the query string', async () => {
    const { url, lines } = await start('test');
    const response = await fetch(`${url}/missing?token=query-secret`);
    await response.text();
    expect(response.status).toBe(404);
    await expect.poll(() => lines.length).toBe(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      requestId: response.headers.get('x-request-id'),
      path: '/missing',
      status: 404,
    });
    expect(lines[0]).not.toContain('query-secret');
  });

  it('redacts sensitive keys in structured logs', () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => void lines.push(line) });
    logger.info({ password: 's1', headers: { authorization: 's2' }, req: { a: { cookie: 's3' } } });
    expect(lines[0]).not.toMatch(/s1|s2|s3/);
  });
});
