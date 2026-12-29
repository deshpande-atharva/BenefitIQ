import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { seed } from '@benefitiq/database/seed';
import { startDatabase } from '@benefitiq/database/testing';
import {
  keysOf,
  startIdentityProvider,
  testAudience,
  testClient,
  testWebUrl,
} from '@benefitiq/test-support';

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

const { DB_HOST, DB_PORT, DB_NAME, DB_APP_PASSWORD, DB_WEB_PASSWORD } = database.env;
const shared = {
  NODE_ENV: 'production',
  DB_HOST,
  DB_PORT,
  DB_NAME,
  OIDC_ISSUER: identity.issuer,
};
await Promise.race([
  run(api, ['src/server.ts'], {
    ...shared,
    DB_APP_PASSWORD,
    LOG_LEVEL: 'warn',
    API_PORT: apiPort,
    OIDC_JWKS_URI: keysOf(identity.issuer),
    OIDC_AUDIENCE: testAudience,
  }),
  run(web, [next, 'start', '--hostname', '127.0.0.1', '--port', new URL(testWebUrl).port], {
    ...shared,
    DB_WEB_PASSWORD,
    WEB_BASE_URL: testWebUrl,
    API_URL: `http://127.0.0.1:${apiPort}/graphql`,
    OIDC_CLIENT_ID: testClient.id,
    OIDC_CLIENT_SECRET: testClient.secret,
    SESSION_KEY: randomBytes(32).toString('base64'),
  }),
]);
throw new Error('A server stopped');
