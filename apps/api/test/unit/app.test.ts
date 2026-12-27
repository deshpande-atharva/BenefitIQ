import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import type { RuntimeConfig } from '../../src/config.ts';
import { createLogger } from '../../src/logger.ts';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function start(nodeEnv: RuntimeConfig['NODE_ENV']) {
  const lines: string[] = [];
  const logger = createLogger('info', { write: (line) => void lines.push(line) });
  // Port 1 is closed, so any query fails to connect.
  const pool = new Pool({
    host: '127.0.0.1',
    port: 1,
    user: 'nobody',
    password: 'pool-secret-value',
    connectionTimeoutMillis: 1_000,
  });
  const server = createApp({
    config: { NODE_ENV: nodeEnv },
    logger,
    pool,
    service: { name: 'benefitiq-api', version: '1.2.3' },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanups.push(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
    await pool.end();
  });
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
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
