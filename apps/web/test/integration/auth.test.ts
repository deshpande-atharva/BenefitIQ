import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { startDatabase } from '@benefitiq/database/testing';
import {
  endProviderSession,
  startIdentityProvider,
  submitSignIn,
  testClient,
  testWebUrl,
  type IdentityProvider,
} from '@benefitiq/test-support';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../server/api';
import { createAuth, type Auth } from '../../server/auth';
import { loadConfig, type WebConfig } from '../../server/config';
import { UnavailableError } from '../../server/errors';
import { createProvider, type Provider, type Tokens } from '../../server/provider';
import { seal } from '../../server/seal';
import { createSessionStore, type SessionStore } from '../../server/sessions';

const username = 'prairie.admin@example.test';
const jwt = /eyJ[\w-]+\.[\w-]+/;
/** The list that the API reads, so an operation that is not in it fails here too. */
const trusted = JSON.parse(
  readFileSync(new URL('../../../api/schema/trusted-operations.json', import.meta.url), 'utf8'),
) as Record<string, string>;
const cleanups: (() => Promise<unknown>)[] = [];

let identity: IdentityProvider;
let owner: Pool;
let pool: Pool;
let config: WebConfig;
let provider: Provider;
let sessions: SessionStore;
let auth: Auth;
/** Stands in for the API, whose own behavior is tested with the API. */
const api = {
  status: 200,
  code: null as string | null,
  calls: [] as { token: string; query: string }[],
};
const logged: string[] = [];

const build = (parts: { provider?: Provider; sessions?: SessionStore; apiUrl?: string } = {}) =>
  createAuth({
    config,
    provider: parts.provider ?? provider,
    sessions: parts.sessions ?? sessions,
    api: createApi(parts.apiUrl ?? config.API_URL),
    log: (message) => void logged.push(message),
  });

beforeAll(async () => {
  const [idp, database] = await Promise.all([startIdentityProvider(), startDatabase()]);
  identity = idp;
  cleanups.push(() => idp.stop(), database.stop);
  owner = createOwnerPool(loadMigrationConfig(database.env));
  const db = createKysely(owner);
  cleanups.push(() => db.destroy());
  await migrateToLatest(db);

  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      const { extensions } = JSON.parse(body) as {
        extensions: { persistedQuery: { sha256Hash: string } };
      };
      const query = trusted[`sha256:${extensions.persistedQuery.sha256Hash}`] ?? '';
      api.calls.push({ token: req.headers.authorization ?? '', query });
      res.writeHead(api.status, { 'content-type': 'application/json' });
      const operation = /record\w+/.exec(query)?.[0] ?? '';
      res.end(
        JSON.stringify(
          api.code
            ? { data: null, errors: [{ message: 'no', extensions: { code: api.code } }] }
            : { data: { [operation]: true } },
        ),
      );
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanups.push(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });

  config = loadConfig({
    ...database.env,
    WEB_BASE_URL: testWebUrl,
    API_URL: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/graphql`,
    OIDC_ISSUER: identity.issuer,
    OIDC_CLIENT_ID: testClient.id,
    OIDC_CLIENT_SECRET: testClient.secret,
    SESSION_KEY: randomBytes(32).toString('base64'),
  });
  pool = new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: 'benefitiq_web',
    password: config.DB_WEB_PASSWORD,
  });
  cleanups.push(() => pool.end());
  provider = createProvider(config);
  sessions = createSessionStore(pool, config.SESSION_KEY);
  auth = build();
}, 300_000);

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

beforeEach(async () => {
  Object.assign(api, { status: 200, code: null, calls: [] });
  logged.length = 0;
  await owner.query('DELETE FROM auth.session');
});

const countSessions = async () => {
  const { rows } = await owner.query<{ count: number }>('SELECT count(*)::int FROM auth.session');
  return rows[0]?.count;
};

function post(
  path: string,
  options: { origin?: string | null; cookie?: string; form?: Record<string, string> } = {},
) {
  const { origin = testWebUrl, cookie, form = {} } = options;
  return new Request(`${testWebUrl}${path}`, {
    method: 'POST',
    headers: { ...(origin === null ? {} : { origin }), ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams(form),
  });
}
const get = (url: URL | string, cookie: string) => new Request(url, { headers: { cookie } });

const setCookies = (response: Response) => response.headers.getSetCookie();
const pairOf = (response: Response, name: string) =>
  setCookies(response)
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.split(';', 1)[0] ?? '';
const problemOf = (response: Response) =>
  new URL(response.headers.get('location') ?? '').searchParams.get('problem');

async function begin(form: Record<string, string> = {}, at = auth) {
  const response = await at.signIn(post('/auth/sign-in', { form }));
  return { response, pending: pairOf(response, 'benefitiq_sign_in') };
}

/** Signs in and returns the response of the callback. */
async function complete(
  options: { form?: Record<string, string>; cookie?: string; at?: Auth } = {},
) {
  const at = options.at ?? auth;
  const { response, pending } = await begin(options.form);
  const callback = await submitSignIn(response.headers.get('location') ?? '', username);
  const cookie = [pending, options.cookie].filter(Boolean).join('; ');
  return at.callback(get(callback, cookie));
}

async function signedIn() {
  const cookie = pairOf(await complete(), 'benefitiq_session');
  return { cookie, id: cookie.split('=')[1] ?? '' };
}

describe('sign-in', () => {
  it('uses a code with PKCE, state and nonce', async () => {
    const { response } = await begin();
    expect(response.status).toBe(303);
    const { origin, searchParams } = new URL(response.headers.get('location') ?? '');
    expect(origin).toBe(identity.url);
    expect(Object.fromEntries(searchParams)).toMatchObject({
      response_type: 'code',
      code_challenge_method: 'S256',
      code_challenge: expect.stringMatching(/^[\w-]{43}$/) as string,
      state: expect.stringMatching(/^[\w-]{43}$/) as string,
      nonce: expect.stringMatching(/^[\w-]{43}$/) as string,
      redirect_uri: `${testWebUrl}/auth/callback`,
    });
    const other = await begin({ account: 'other' });
    expect(other.response.headers.get('location')).toContain('prompt=login');
  });

  it('gives the browser an opaque session id and never a token', async () => {
    const response = await complete({ form: { return_to: '/account?tab=1' } });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`${testWebUrl}/account?tab=1`);
    expect(setCookies(response)).toEqual([
      'benefitiq_sign_in=; Path=/auth; Max-Age=0; HttpOnly; SameSite=Lax',
      expect.stringMatching(
        /^benefitiq_session=[\w-]{43}; Path=\/; Max-Age=28800; HttpOnly; SameSite=Lax$/,
      ),
    ]);
    expect(JSON.stringify([...response.headers])).not.toMatch(jwt);
    expect(await response.text()).toBe('');

    const id = pairOf(response, 'benefitiq_session').split('=')[1] ?? '';
    const { rows } = await owner.query<{ id_hash: Buffer; sealed_tokens: Buffer }>(
      'SELECT id_hash, sealed_tokens FROM auth.session',
    );
    expect(rows.map(({ id_hash }) => id_hash.toString('hex'))).toEqual([
      createHash('sha256').update(id).digest('hex'),
    ]);
    expect(rows[0]?.sealed_tokens.toString('latin1')).not.toMatch(jwt);
    expect(api.calls).toEqual([
      {
        token: `Bearer ${(await auth.accessToken(id)) ?? ''}`,
        query: 'mutation RecordSignIn { recordSignIn }',
      },
    ]);
  });

  it('gives a new id at each sign-in and ends the session it replaces', async () => {
    const first = await signedIn();
    const response = await complete({ cookie: first.cookie });
    const second = pairOf(response, 'benefitiq_session');
    expect(second).not.toBe(first.cookie);
    expect(await auth.accessToken(first.id)).toBeNull();
    expect(await countSessions()).toBe(1);

    const planted = `benefitiq_session=${'A'.repeat(43)}`;
    const fixed = await complete({ cookie: planted });
    expect(pairOf(fixed, 'benefitiq_session')).not.toBe(planted);
    expect(await auth.accessToken('A'.repeat(43))).toBeNull();
  });

  it.each(['https://evil.example.test', '//evil.example.test', '/\\evil.example.test'])(
    'does not lead to %s',
    async (target) => {
      const response = await complete({ form: { return_to: target } });
      expect(response.headers.get('location')).toBe(`${testWebUrl}/account`);
    },
  );

  it('refuses a sign-in that this browser did not start, or that was changed', async () => {
    const { response, pending } = await begin();
    const callback = await submitSignIn(response.headers.get('location') ?? '', username);
    for (const cookie of ['', 'benefitiq_sign_in=x', `${pending.slice(0, -2)}AA`]) {
      const answer = await auth.callback(get(callback, cookie));
      expect(problemOf(answer)).toBe('expired');
      expect(pairOf(answer, 'benefitiq_session')).toBe('');
    }
    expect(await countSessions()).toBe(0);
  });

  it('checks state, nonce, PKCE and expiry separately', async () => {
    const attempt = async (
      change: (checks: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      const { checks, url } = await provider.startSignIn(false);
      const callback = await submitSignIn(url, username);
      const value = change({ ...checks, destination: '/account', expiresAt: Date.now() + 60_000 });
      const pending = seal(config.SESSION_KEY, 'sign-in', value).toString('base64url');
      return auth.callback(get(callback, `benefitiq_sign_in=${pending}`));
    };
    expect(problemOf(await attempt((checks) => checks))).toBeNull();
    await owner.query('DELETE FROM auth.session');
    for (const name of ['state', 'nonce', 'verifier']) {
      const answer = await attempt((checks) => ({ ...checks, [name]: 'x'.repeat(43) }));
      expect([name, problemOf(answer)]).toEqual([name, 'refused']);
    }
    expect(problemOf(await attempt((checks) => ({ ...checks, expiresAt: Date.now() })))).toBe(
      'expired',
    );
    expect(await countSessions()).toBe(0);
  });

  it('refuses a code that was used before and an answer that reports an error', async () => {
    const { response, pending } = await begin();
    const callback = await submitSignIn(response.headers.get('location') ?? '', username);
    expect(problemOf(await auth.callback(get(callback, pending)))).toBeNull();
    expect(problemOf(await auth.callback(get(callback, pending)))).toBe('refused');
    const again = await begin();
    const state = new URL(again.response.headers.get('location') ?? '').searchParams.get('state');
    const denied = `${testWebUrl}/auth/callback?error=access_denied&state=${state ?? ''}`;
    expect(problemOf(await auth.callback(get(denied, again.pending)))).toBe('refused');
  });
});

describe('failures during sign-in', () => {
  const unreachable = 'http://127.0.0.1:1';

  it('says so when the identity provider stops after it worked, and recovers', async () => {
    const issuer = { up: true, url: '' };
    const server = createServer((_req, res) => {
      res.writeHead(issuer.up ? 200 : 503, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({ issuer: issuer.url, authorization_endpoint: `${issuer.url}/authorize` }),
      );
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    issuer.url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const at = build({ provider: createProvider({ ...config, OIDC_ISSUER: issuer.url }) });
    const problems = [];
    for (const up of [true, false, true]) {
      issuer.up = up;
      problems.push(problemOf((await begin({}, at)).response));
    }
    expect(problems).toEqual([null, 'unavailable', null]);
    server.closeAllConnections();
    server.close();
  });

  it('says so when the identity provider was never reachable', async () => {
    const down = createProvider({ ...config, OIDC_ISSUER: `${unreachable}/realms/benefitiq` });
    const { response } = await begin({ return_to: '/account?tab=1' }, build({ provider: down }));
    expect(problemOf(response)).toBe('unavailable');
    expect(new URL(response.headers.get('location') ?? '').searchParams.get('return_to')).toBe(
      '/account?tab=1',
    );
    expect(setCookies(response)).toEqual([]);
    expect(logged).toEqual(['sign-in could not start']);
  });

  it('leaves no session when the database is down', async () => {
    const down = new Pool({ host: '127.0.0.1', port: 1 });
    const response = await complete({
      at: build({ sessions: createSessionStore(down, config.SESSION_KEY) }),
    });
    expect(problemOf(response)).toBe('unavailable');
    expect(pairOf(response, 'benefitiq_session')).toBe('');
    expect(api.calls).toEqual([]);
    await down.end();
  });

  it.each([
    ['is down', () => ({ apiUrl: `${unreachable}/graphql` }), 'unavailable'],
    ['fails', () => (Object.assign(api, { code: 'INTERNAL_SERVER_ERROR' }), {}), 'unavailable'],
    [
      'does not know the user',
      () => (Object.assign(api, { code: 'FORBIDDEN' }), {}),
      'unregistered',
    ],
    ['refuses the token', () => (Object.assign(api, { status: 401 }), {}), 'unregistered'],
  ])('leaves no session when the API %s', async (_case, arrange, problem) => {
    const response = await complete({ at: build(arrange()) });
    expect(problemOf(response)).toBe(problem);
    expect(pairOf(response, 'benefitiq_session')).toBe('');
    expect(await countSessions()).toBe(0);
  });
});

describe('requests from other sites', () => {
  it.each([
    null,
    'null',
    'https://evil.example.test',
    'http://127.0.0.1:3101',
    `${testWebUrl}.evil.example.test`,
  ])('refuses a state change with Origin %s', async (origin) => {
    const { cookie, id } = await signedIn();
    const signOut = await auth.signOut(post('/auth/sign-out', { origin, cookie }));
    expect([signOut.status, setCookies(signOut)]).toEqual([403, []]);
    expect(await auth.accessToken(id)).not.toBeNull();
    const signIn = await auth.signIn(post('/auth/sign-in', { origin }));
    expect([signIn.status, setCookies(signIn)]).toEqual([403, []]);
  });
});

describe('sessions', () => {
  const expire = (tokens: Tokens): Promise<Tokens> =>
    Promise.resolve({ ...tokens, accessExpiresAt: Date.now() + 20_000 });

  it('refuses a deleted, expired, unknown or malformed session', async () => {
    const deleted = await signedIn();
    await sessions.remove(deleted.id);
    expect(await auth.accessToken(deleted.id)).toBeNull();
    const old = await signedIn();
    await owner.query(
      `UPDATE auth.session SET created_at = now() - interval '9 hours', expires_at = now() - interval '1 second'`,
    );
    expect(await auth.accessToken(old.id)).toBeNull();
    for (const id of ['', 'x', 'A'.repeat(43), `${old.id}x`, "' OR 1=1 --"])
      expect(await auth.accessToken(id)).toBeNull();
    // The next sign-in clears expired rows.
    await signedIn();
    expect(await countSessions()).toBe(1);
  });

  it('refuses tokens moved from another session or sealed with another key', async () => {
    const first = await signedIn();
    const second = await signedIn();
    await owner.query(
      `UPDATE auth.session SET sealed_tokens = (SELECT sealed_tokens FROM auth.session WHERE id_hash = $1)`,
      [createHash('sha256').update(first.id).digest()],
    );
    expect(await auth.accessToken(first.id)).not.toBeNull();
    expect(await auth.accessToken(second.id)).toBeNull();
    const rekeyed = build({ sessions: createSessionStore(pool, randomBytes(32)) });
    expect(await rekeyed.accessToken(first.id)).toBeNull();
  });

  it('refreshes once for requests that arrive together', async () => {
    const { id } = await signedIn();
    const before = await auth.accessToken(id);
    const aged = await sessions.replace(id, expire);
    const answers = await Promise.all(Array.from({ length: 5 }, () => auth.accessToken(id)));
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toMatch(jwt);
    expect(answers[0]).not.toBe(before);
    if (!aged) throw new Error('No session');
    // The provider accepts a refresh token once.
    await expect(provider.refresh(aged)).rejects.toThrow('The provider refused');
  });

  it('ends when the provider has ended its own session', async () => {
    const { id } = await signedIn();
    const tokens = await sessions.replace(id, expire);
    if (!tokens) throw new Error('No session');
    await endProviderSession(identity.url, tokens.accessToken);
    expect(await auth.accessToken(id)).toBeNull();
    expect(await countSessions()).toBe(0);
  });

  it('survives a provider that is down at refresh', async () => {
    const { id } = await signedIn();
    await sessions.replace(id, expire);
    const down = createProvider({ ...config, OIDC_ISSUER: 'http://127.0.0.1:1/realms/benefitiq' });
    await expect(build({ provider: down }).accessToken(id)).rejects.toThrow(UnavailableError);
    expect(await auth.accessToken(id)).toMatch(jwt);
  });
});

describe('sign-out', () => {
  it('deletes the session, records it and ends the session at the provider', async () => {
    const { cookie, id } = await signedIn();
    const tokens = await sessions.find(id);
    if (!tokens) throw new Error('No session');
    const response = await auth.signOut(post('/auth/sign-out', { cookie }));
    expect(setCookies(response)).toEqual([
      'benefitiq_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
    ]);
    const target = new URL(response.headers.get('location') ?? '');
    expect(target.href).toMatch(`${identity.issuer}/protocol/openid-connect/logout`);
    // No token passes through the browser, in the address or in a cookie.
    expect(Object.fromEntries(target.searchParams)).toEqual({
      client_id: testClient.id,
      post_logout_redirect_uri: `${testWebUrl}/`,
    });
    expect(JSON.stringify([...response.headers])).not.toMatch(jwt);
    await expect(provider.refresh(tokens)).rejects.toThrow('The provider refused');
    expect(await auth.accessToken(id)).toBeNull();
    expect(api.calls.at(-1)?.query).toBe('mutation RecordSignOut { recordSignOut }');
    const landed = await fetch(target, { redirect: 'manual' });
    expect(landed.headers.get('location')).toBe(`${testWebUrl}/`);
  });

  it('still signs out when the API is down', async () => {
    const { cookie } = await signedIn();
    const offline = build({ apiUrl: 'http://127.0.0.1:1/graphql' });
    const response = await offline.signOut(post('/auth/sign-out', { cookie }));
    expect(problemOf(response)).toBeNull();
    expect(await countSessions()).toBe(0);
    expect(logged).toEqual(['a sign-out was not recorded']);
  });

  it('still signs out when the provider is down', async () => {
    const { cookie } = await signedIn();
    const down = createProvider({ ...config, OIDC_ISSUER: 'http://127.0.0.1:1/realms/benefitiq' });
    const response = await build({ provider: down }).signOut(post('/auth/sign-out', { cookie }));
    expect(response.headers.get('location')).toBe(`${testWebUrl}/`);
    expect(await countSessions()).toBe(0);
    expect(logged).toEqual(['the provider session was left open']);
  });

  it('tells the person when the session could not be deleted', async () => {
    const { cookie, id } = await signedIn();
    const down = new Pool({ host: '127.0.0.1', port: 1 });
    const response = await build({
      sessions: createSessionStore(down, config.SESSION_KEY),
    }).signOut(post('/auth/sign-out', { cookie }));
    expect(problemOf(response)).toBe('sign-out');
    expect(setCookies(response)).toEqual([]);
    expect(await auth.accessToken(id)).not.toBeNull();
    await down.end();
  });

  it('goes home when there is no session', async () => {
    const response = await auth.signOut(post('/auth/sign-out'));
    expect(response.headers.get('location')).toBe(`${testWebUrl}/`);
  });
});

describe('web role', () => {
  it('reaches sessions and nothing else', async () => {
    const denied = { code: '42501' };
    for (const statement of [
      'SELECT * FROM app.app_user',
      'SELECT * FROM app.employee_private',
      'SELECT * FROM plan.published_plan',
      'UPDATE auth.session SET expires_at = now()',
      'TRUNCATE auth.session',
      'CREATE TABLE auth.extra (id int)',
    ])
      await expect(pool.query(statement)).rejects.toMatchObject(denied);
    const { rows } = await pool.query(
      `SELECT current_user::text AS name, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
         FROM pg_roles WHERE rolname = current_user`,
    );
    expect(rows).toEqual([
      {
        name: 'benefitiq_web',
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
      },
    ]);
  });
});
