import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger };

const redactedKeys = ['password', 'authorization', 'cookie', 'token', 'connectionString'];

export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = {
    level,
    base: { service: 'benefitiq-api' },
    redact: {
      paths: redactedKeys.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
      censor: '[redacted]',
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
