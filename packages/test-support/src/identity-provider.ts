import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { GenericContainer, Wait } from 'testcontainers';

const dockerDir = new URL('../../../docker/', import.meta.url);

/** Where the realm lets the web app receive sign-ins during tests. */
export const testWebUrl = 'http://127.0.0.1:3100';
export const testClient = { id: 'benefitiq-web', secret: 'test-client' };
export const testAudience = 'benefitiq-api';
export const testPassword = 'test-demo';
const administrator = { username: 'admin', password: 'test-idp-admin' };
const placeholders: Readonly<Record<string, string>> = {
  IDP_CLIENT_SECRET: testClient.secret,
  IDP_DEMO_PASSWORD: testPassword,
  WEB_BASE_URL: testWebUrl,
};

/** Suites started by `with-identity-provider.ts` find the running provider here. */
export const sharedProviderVariable = 'IDP_TEST_URL';

export interface IdentityProvider {
  readonly url: string;
  readonly issuer: string;
  stop(): Promise<void>;
}

export const issuerOf = (url: string, realm = 'benefitiq') => `${url}/realms/${realm}`;
export const keysOf = (issuer: string) => `${issuer}/protocol/openid-connect/certs`;

/** Starts the image and realm that docker/compose.yaml uses, or joins the one already started. */
export async function startIdentityProvider(): Promise<IdentityProvider> {
  const shared = process.env[sharedProviderVariable];
  if (shared) return { url: shared, issuer: issuerOf(shared), stop: () => Promise.resolve() };

  const compose = await readFile(new URL('compose.yaml', dockerDir), 'utf8');
  const image = /^\s*image: (quay\.io\/keycloak\/keycloak:\S+)$/m.exec(compose)?.[1];
  if (!image) throw new Error('No Keycloak image found in docker/compose.yaml');
  const container = await new GenericContainer(image)
    .withCommand(['start-dev', '--import-realm'])
    .withEnvironment({
      KC_BOOTSTRAP_ADMIN_USERNAME: administrator.username,
      KC_BOOTSTRAP_ADMIN_PASSWORD: administrator.password,
      ...placeholders,
    })
    .withCopyContentToContainer([
      {
        content: await readFile(new URL('keycloak/benefitiq-realm.json', dockerDir), 'utf8'),
        target: '/opt/keycloak/data/import/benefitiq-realm.json',
      },
    ])
    .withResourcesQuota({ memory: 1 })
    .withExposedPorts(8080)
    .withWaitStrategy(Wait.forHttp('/realms/benefitiq', 8080).forStatusCode(200))
    .withStartupTimeout(240_000)
    .start();
  const url = `http://127.0.0.1:${String(container.getMappedPort(8080))}`;
  await warmUp(url);
  return {
    url,
    issuer: issuerOf(url),
    stop: async () => {
      await container.stop();
    },
  };
}

/**
 * The first requests after a start can take many seconds, longer than the web app waits for a
 * provider. Suites begin once the pages that a sign-in uses answer promptly.
 */
async function warmUp(url: string): Promise<void> {
  const issuer = issuerOf(url);
  const authorization = `${issuer}/protocol/openid-connect/auth?${new URLSearchParams({
    client_id: testClient.id,
    redirect_uri: `${testWebUrl}/auth/callback`,
    response_type: 'code',
    scope: 'openid',
    code_challenge: 'A'.repeat(43),
    code_challenge_method: 'S256',
  }).toString()}`;
  const pages = [`${issuer}/.well-known/openid-configuration`, keysOf(issuer), authorization];
  const deadline = Date.now() + 120_000;
  for (;;) {
    const startedAt = Date.now();
    for (const page of pages) {
      const response = await fetch(page, { redirect: 'manual' });
      await response.text();
      if (!response.ok) throw new Error(`The provider answered ${String(response.status)}`);
    }
    if (Date.now() - startedAt < 1_000) return;
    if (Date.now() > deadline) throw new Error('The provider stayed slow for two minutes');
  }
}

async function administer(url: string, path: string, method: string, body?: unknown) {
  const login = await fetch(`${issuerOf(url, 'master')}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', ...administrator }),
  });
  const { access_token: token } = (await login.json()) as { access_token: string };
  const response = await fetch(`${url}/admin/realms${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${String(response.status)}`);
  return response;
}

/** Adds a second realm with the same client and usernames but its own keys and subjects. */
export async function createRealm(url: string, name: string): Promise<string> {
  const text = await readFile(new URL('keycloak/benefitiq-realm.json', dockerDir), 'utf8');
  const realm = JSON.parse(
    text.replace(/\$\{(\w+)\}/g, (_match, key: string) => placeholders[key] ?? ''),
  ) as { realm: string; users: { id?: string }[] };
  realm.realm = name;
  for (const user of realm.users) delete user.id;
  await administer(url, '', 'POST', realm);
  return issuerOf(url, name);
}

export async function removeRealm(url: string, name: string): Promise<void> {
  await administer(url, `/${name}`, 'DELETE');
}

/** Ends a session at the provider, as an administrator or another application could. */
export async function endProviderSession(url: string, accessToken: string): Promise<void> {
  const payload = Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString();
  const { sid } = JSON.parse(payload) as { sid: string };
  await administer(url, `/benefitiq/sessions/${sid}`, 'DELETE');
}

/** Makes the realm sign with a new key. The old key stays published. */
export async function rotateSigningKey(url: string, realm: string): Promise<void> {
  const response = await administer(url, `/${realm}`, 'GET');
  const { id } = (await response.json()) as { id: string };
  await administer(url, `/${realm}/components`, 'POST', {
    name: `rotated-${randomBytes(4).toString('hex')}`,
    providerId: 'rsa-generated',
    providerType: 'org.keycloak.keys.KeyProvider',
    parentId: id,
    config: { priority: ['1000'], enabled: ['true'], active: ['true'], algorithm: ['RS256'] },
  });
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';', 1)[0])
    .join('; ');

/** Fills in the provider's sign-in form and returns the address it sends the browser back to. */
export async function submitSignIn(
  authorizationUrl: string | URL,
  username: string,
  password = testPassword,
): Promise<URL> {
  const page = await fetch(authorizationUrl, { redirect: 'manual' });
  const action = /<form[^>]+action="([^"]+)"/.exec(await page.text())?.[1];
  if (!action) throw new Error(`No sign-in form: ${String(page.status)}`);
  const response = await fetch(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    headers: { cookie: cookiesOf(page) },
    body: new URLSearchParams({ username, password }),
    redirect: 'manual',
  });
  const location = response.headers.get('location');
  if (!location) throw new Error(`The sign-in was refused: ${String(response.status)}`);
  return new URL(location);
}

export interface Tokens {
  readonly access_token: string;
  readonly id_token: string;
  readonly refresh_token: string;
}

/** Signs in through Authorization Code with PKCE, as the web app does. */
export async function signInForTokens(issuer: string, username: string): Promise<Tokens> {
  const verifier = randomBytes(32).toString('base64url');
  const redirect = `${testWebUrl}/auth/callback`;
  const authorization = new URL(`${issuer}/protocol/openid-connect/auth`);
  authorization.search = new URLSearchParams({
    client_id: testClient.id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: 'openid',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  const callback = await submitSignIn(authorization, username);
  const response = await fetch(`${issuer}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: callback.searchParams.get('code') ?? '',
      redirect_uri: redirect,
      client_id: testClient.id,
      client_secret: testClient.secret,
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw new Error(`No tokens: ${await response.text()}`);
  return (await response.json()) as Tokens;
}
