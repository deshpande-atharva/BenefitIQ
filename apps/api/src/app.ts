import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { RuntimeDatabase } from '@benefitiq/database/runtime';
import {
  bearerToken,
  InvalidTokenError,
  VerificationUnavailableError,
  type TokenVerifier,
} from './authentication.ts';
import type { RuntimeConfig } from './config.ts';
import type { RequestContext } from './graphql/context.ts';
import {
  createGraphqlHandler,
  type createApiSchema,
  type OperationPolicy,
} from './graphql/handler.ts';
import { createLoaders } from './graphql/loaders.ts';
import type { Logger } from './logger.ts';

export interface AppDependencies {
  config: Pick<RuntimeConfig, 'NODE_ENV'>;
  logger: Logger;
  database: RuntimeDatabase;
  verifyToken: TokenVerifier;
  api: ReturnType<typeof createApiSchema>;
  operations: OperationPolicy;
}

const maximumBodyBytes = 64 * 1024;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function createApp({
  config,
  logger,
  database,
  verifyToken,
  api,
  operations,
}: AppDependencies): Server {
  const graphql = createGraphqlHandler(config.NODE_ENV, api, operations);

  /** Reads the caller from the bearer token and the database, and from nothing else. */
  const identify = async (req: IncomingMessage): Promise<RequestContext['caller']> => {
    const token = bearerToken(req.headers.authorization);
    if (token === null) return { state: 'ANONYMOUS' };
    const principal = await database.resolvePrincipal(await verifyToken(token));
    return principal ? { state: 'REGISTERED', principal } : { state: 'UNREGISTERED' };
  };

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

    const handleGraphql = async (): Promise<void> => {
      // A body without a declared length could be of any size.
      const length = Number(req.headers['content-length'] ?? (req.method === 'POST' ? NaN : 0));
      if (!(length <= maximumBodyBytes)) {
        res.setHeader('connection', 'close');
        sendJson(res, 413, { error: 'request_too_large' });
        return;
      }
      let caller: RequestContext['caller'];
      try {
        caller = await identify(req);
      } catch (error) {
        if (error instanceof InvalidTokenError) {
          log.warn({ reason: error.message }, 'token refused');
          res.setHeader('www-authenticate', 'Bearer error="invalid_token"');
          sendJson(res, 401, { error: 'invalid_token' });
          return;
        }
        if (error instanceof VerificationUnavailableError) {
          log.error({ err: error }, 'token could not be verified');
          sendJson(res, 503, { error: 'verification_unavailable' });
          return;
        }
        throw error;
      }
      res.setHeader('cache-control', 'no-store');
      const principal = caller.state === 'REGISTERED' ? caller.principal : null;
      const { queries } = await database.counted(async () => {
        await graphql(req, res, {
          requestId,
          database,
          caller,
          loaders: createLoaders(database, principal),
        });
      });
      log.debug({ queries }, 'database queries');
    };

    const handle = async (): Promise<void> => {
      if (path === '/graphql') {
        await handleGraphql();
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
        await database.ping();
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
