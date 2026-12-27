import { readFileSync } from 'node:fs';
import { ConfigError } from '@benefitiq/database';
import { createApp } from './app.ts';
import { loadRuntimeConfig, type RuntimeConfig } from './config.ts';
import { createRuntimePool } from './database.ts';
import { createLogger } from './logger.ts';

function start(config: RuntimeConfig): void {
  const manifest = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version: string };
  const logger = createLogger(config.LOG_LEVEL);
  const pool = createRuntimePool(config, logger);
  const server = createApp({
    config,
    logger,
    pool,
    service: { name: 'benefitiq-api', version: manifest.version },
  });

  server.on('error', (error) => {
    logger.fatal({ err: error }, 'server failed');
    process.exitCode = 1;
    void pool.end();
  });
  server.listen(config.API_PORT, config.API_HOST, () => {
    logger.info({ host: config.API_HOST, port: config.API_PORT }, 'listening');
  });

  const shutdown = (): void => {
    logger.info('shutting down');
    server.close(() => {
      void pool.end();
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
