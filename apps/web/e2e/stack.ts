import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { seed } from '@benefitiq/database/seed';
import { loadInventedPlans, startDatabase } from '@benefitiq/database/testing';
import {
  keysOf,
  startIdentityProvider,
  testAudience,
  testClient,
  testWebUrl,
} from '@benefitiq/test-support';
import { cutOffUrl } from './people.ts';

const web = fileURLToPath(new URL('..', import.meta.url));
const api = fileURLToPath(new URL('../../api', import.meta.url));
const apiPort = '4100';
const next = 'node_modules/next/dist/bin/next';

/** Runs until the browser tests end. A child that stops early stops the whole stack. */
function run(cwd: string, args: string[], env: Record<string, string>): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', resolve);
  });
}

const [database, identity, built] = await Promise.all([
  startDatabase(),
  startIdentityProvider(),
  run(web, [next, 'build'], {}),
]);
if (built !== 0) throw new Error('The web app did not build');

const owner = createKysely(createOwnerPool(loadMigrationConfig(database.env)));
await migrateToLatest(owner);
await seed(owner, identity.issuer);
await owner.destroy();
await loadInventedPlans(database.env);

const { DB_HOST, DB_PORT, DB_NAME, DB_APP_PASSWORD, DB_WEB_PASSWORD } = database.env;
const sessionKey = randomBytes(32).toString('base64');
const shared = {
  NODE_ENV: 'production',
  DB_HOST,
  DB_PORT,
  DB_NAME,
  OIDC_ISSUER: identity.issuer,
};
const startWeb = (address: string, env: Record<string, string>) =>
  run(web, [next, 'start', '--hostname', '127.0.0.1', '--port', new URL(address).port], {
    ...shared,
    DB_WEB_PASSWORD,
    WEB_BASE_URL: address,
    API_URL: `http://127.0.0.1:${apiPort}/graphql`,
    OIDC_CLIENT_ID: testClient.id,
    OIDC_CLIENT_SECRET: testClient.secret,
    SESSION_KEY: sessionKey,
    ...env,
  });
const answers = async (address: string) => {
  for (let tries = 0; tries < 300; tries += 1) {
    const response = await fetch(address).catch(() => null);
    if (response?.ok) return;
    await delay(200);
  }
  throw new Error(`${address} did not start`);
};

const servers = [
  run(api, ['src/server.ts'], {
    ...shared,
    DB_APP_PASSWORD,
    LOG_LEVEL: 'warn',
    API_PORT: apiPort,
    OIDC_JWKS_URI: keysOf(identity.issuer),
    OIDC_AUDIENCE: testAudience,
  }),
  // Knows the same sessions, but nothing listens where it expects the API and the provider.
  startWeb(cutOffUrl, {
    API_URL: 'http://127.0.0.1:4199/graphql',
    OIDC_ISSUER: 'http://127.0.0.1:4199/realms/benefitiq',
  }),
];
// The browser tests start once the main web app answers, so it comes last.
await Promise.race([...servers, answers(cutOffUrl)]);
await Promise.race([...servers, startWeb(testWebUrl, {})]);
throw new Error('A server stopped');
