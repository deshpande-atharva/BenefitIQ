import { z } from 'zod';

const isLoopback = ({ hostname }: URL) => hostname === '127.0.0.1' || hostname === 'localhost';

/** Plain HTTP is for development on one machine. Cookies and tokens need HTTPS anywhere else. */
const address = z.url().refine(
  (value) => {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback(url));
  },
  { error: 'must use https unless it is on this machine' },
);

const schema = z.object({
  /** The origin that people use. Redirects and origin checks never rely on the Host header. */
  WEB_BASE_URL: address.refine((value) => new URL(value).origin === value, {
    error: 'must be an origin without a path',
  }),
  API_URL: address,
  OIDC_ISSUER: address,
  OIDC_CLIENT_ID: z.string().min(1),
  OIDC_CLIENT_SECRET: z.string().min(1),
  SESSION_KEY: z
    .base64()
    .transform((value) => Buffer.from(value, 'base64'))
    .refine((key) => key.length === 32, { error: 'must be 32 bytes in base64' }),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65_535),
  DB_NAME: z.string().min(1),
  DB_WEB_PASSWORD: z.string().min(1),
});

export type WebConfig = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined>): WebConfig {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  // Only variable names and rule messages are reported, never the rejected values.
  const problems = result.error.issues.map(({ path, message }) => {
    const name = path.join('.');
    return `${name}: ${env[name] === undefined ? 'is required' : message}`;
  });
  throw new Error(`Invalid configuration\n  ${problems.join('\n  ')}`);
}
