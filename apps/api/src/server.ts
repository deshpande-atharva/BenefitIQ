import { readFileSync } from 'node:fs';
import { ConfigError, openRuntimeDatabase } from '@benefitiq/database/runtime';
import { createApp } from './app.ts';
import { createTokenVerifier } from './authentication.ts';
import { loadRuntimeConfig, type RuntimeConfig } from './config.ts';
import { createApiSchema } from './graphql/handler.ts';
import { readTrustedOperations } from './graphql/trusted-operations.ts';
import { createLogger } from './logger.ts';

function start(config: RuntimeConfig): void {
  const manifest = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string };
  const logger = createLogger(config.LOG_LEVEL);
  const database = openRuntimeDatabase(config, {
    onIdleError: (error) => {
      logger.error({ err: error }, 'idle database connection failed');
    },
  });
  const server = createApp({
    config,
    logger,
    database,
    verifyToken: createTokenVerifier(config),
    api: createApiSchema({ name: 'benefitiq-api', version: manifest.version }),
    operations: {
      trusted: readTrustedOperations(),
      allowOthers: config.NODE_ENV === 'development',
    },
  });

  server.on('error', (error) => {
    logger.fatal({ err: error }, 'server failed');
    process.exitCode = 1;
    void database.close();
  });
  server.listen(config.API_PORT, config.API_HOST, () => {
    logger.info({ host: config.API_HOST, port: config.API_PORT }, 'listening');
  });

  const shutdown = (): void => {
    logger.info('shutting down');
    server.close(() => {
      void database.close();
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  start(loadRuntimeConfig(process.env));
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
