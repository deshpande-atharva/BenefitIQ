import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { RuntimeConfig } from './config.ts';
import { createGraphqlHandler, type ServiceInfo } from './graphql.ts';
import type { Logger } from './logger.ts';

export interface AppDependencies {
  config: Pick<RuntimeConfig, 'NODE_ENV'>;
  logger: Logger;
  pool: Pool;
  service: ServiceInfo;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function createApp({ config, logger, pool, service }: AppDependencies): Server {
  const graphql = createGraphqlHandler(config.NODE_ENV, service);

  return createServer((req, res) => {
    const startedAt = performance.now();
    const requestId = randomUUID();
    const log = logger.child({ requestId });
    // The query string is excluded from logs because it can carry GraphQL variables.
    const path = (req.url ?? '/').split('?', 1)[0] ?? '/';
    res.setHeader('x-request-id', requestId);
    res.on('close', () => {
      log.info(
        {
          method: req.method,
          path,
          status: res.statusCode,
          completed: res.writableFinished,
          durationMs: Math.round(performance.now() - startedAt),
        },
        'request',
      );
    });

    const handle = async (): Promise<void> => {
      if (path === '/graphql') {
        await graphql(req, res);
        return;
      }
      if (req.method !== 'GET' || (path !== '/healthz' && path !== '/readyz')) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      if (path === '/healthz') {
        sendJson(res, 200, { status: 'ok' });
        return;
      }
      try {
        await pool.query('SELECT 1');
        sendJson(res, 200, { status: 'ready' });
      } catch (error) {
        log.error({ err: error }, 'readiness check failed');
        sendJson(res, 503, { status: 'unavailable' });
      }
    };

    handle().catch((error: unknown) => {
      log.error({ err: error }, 'unhandled request error');
      if (res.headersSent) res.destroy();
      else sendJson(res, 500, { error: 'internal_error' });
    });
  });
}
