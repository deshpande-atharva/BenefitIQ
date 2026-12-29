import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { hasTenant, openRuntimeDatabase, type RuntimeDatabase } from '@benefitiq/database/runtime';
import { seed, seedTenants, unassignedUser } from '@benefitiq/database/seed';
import { startDatabase } from '@benefitiq/database/testing';
import {
  createRealm,
  keysOf,
  removeRealm,
  rotateSigningKey,
  signInForTokens,
  startIdentityProvider,
  testAudience,
  type IdentityProvider,
  type Tokens,
} from '@benefitiq/test-support';
import {
  decodeJwt,
  decodeProtectedHeader,
  exportSPKI,
  generateKeyPair,
  importJWK,
  SignJWT,
} from 'jose';
import type { JSONWebKeySet } from 'jose';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createTokenVerifier, InvalidTokenError } from '../../src/authentication.ts';
import { createApiSchema } from '../../src/graphql/handler.ts';
import { encodeId } from '../../src/graphql/ids.ts';
import { createLogger } from '../../src/logger.ts';
import { listen, postGraphql } from '../server.ts';

const [prairie, harbor] = seedTenants;
const employers = ['admin', 'approver', 'viewer'] as const;
const cleanups: (() => Promise<unknown>)[] = [];

let provider: IdentityProvider;
let owner: ReturnType<typeof createKysely>;
let database: RuntimeDatabase;
let url: string;
let testOnlyUrl: string;
const tokens = new Map<string, Tokens>();

const tokenOf = (username: string): string => {
  const found = tokens.get(`${username}@example.test`);
  if (!found) throw new Error(`No token for ${username}`);
  return found.access_token;
};

const ask = (
  username: string | null,
  query: string,
  variables: Record<string, unknown> = {},
  headers: Record<string, string> = {},
  at = url,
) =>
  postGraphql(
    at,
    { query, variables },
    {
      ...(username === null ? {} : { authorization: `Bearer ${tokenOf(username)}` }),
      ...headers,
    },
  );

const codes = (answer: Awaited<ReturnType<typeof ask>>) =>
  answer.body.errors?.map(({ extensions }) => extensions?.code);

beforeAll(async () => {
  const [idp, postgres] = await Promise.all([startIdentityProvider(), startDatabase()]);
  provider = idp;
  cleanups.push(() => idp.stop(), postgres.stop);
  owner = createKysely(createOwnerPool(loadMigrationConfig(postgres.env)));
  cleanups.push(() => owner.destroy());
  await migrateToLatest(owner);
  await seed(owner, provider.issuer);

  // One connection for every request, so any context left behind would show.
  database = openRuntimeDatabase(loadRuntimeConfig(postgres.env), {
    onIdleError: () => undefined,
    maximumConnections: 1,
  });
  cleanups.push(() => database.close());
  const service = { name: 'benefitiq-api', version: '0.0.0' };
  const start = async (extra?: Parameters<typeof createApiSchema>[1]) => {
    const server = await listen(
      createApp({
        config: { NODE_ENV: 'production' },
        logger: createLogger('fatal'),
        database,
        verifyToken: createTokenVerifier({
          OIDC_ISSUER: provider.issuer,
          OIDC_JWKS_URI: keysOf(provider.issuer),
          OIDC_AUDIENCE: testAudience,
        }),
        api: createApiSchema(service, extra),
      }),
    );
    cleanups.push(server.close);
    return server.url;
  };
  url = await start();
  testOnlyUrl = await start({
    typeDefs: `
      extend type Mutation {
        adminOnly: Boolean! @access(allow: TENANT, roles: [EMPLOYER_ADMIN])
        platformOnly: Boolean! @access(allow: PLATFORM, platformRoles: [PLATFORM_ADMIN])
      }`,
    resolvers: { Mutation: { adminOnly: () => true, platformOnly: () => true } },
  });

  const users = [...prairie.users, ...harbor.users, unassignedUser];
  await Promise.all(
    users.map(async ({ username }) => {
      tokens.set(username, await signInForTokens(provider.issuer, username));
    }),
  );
}, 300_000);

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

describe('tokens from the identity provider', () => {
  const verifier = (now?: Date, overrides: { issuer?: string; audience?: string } = {}) =>
    createTokenVerifier(
      {
        OIDC_ISSUER: overrides.issuer ?? provider.issuer,
        OIDC_JWKS_URI: keysOf(provider.issuer),
        OIDC_AUDIENCE: overrides.audience ?? testAudience,
      },
      now ? { now: () => now } : {},
    );
  const publicKey = async (token: string) => {
    const response = await fetch(keysOf(provider.issuer));
    const { keys } = (await response.json()) as JSONWebKeySet;
    const { kid } = decodeProtectedHeader(token);
    const jwk = keys.find((key) => key.kid === kid);
    if (!jwk) throw new Error('The signing key is not published');
    return { jwk, kid: kid ?? '' };
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const refused = async (token: string, verify = verifier()) => {
    await expect(verify(token)).rejects.toThrow(InvalidTokenError);
  };

  it('accepts an access token that lives five minutes and carries the API audience', async () => {
    const token = tokenOf('prairie.admin');
    expect(await verifier()(token)).toEqual({
      issuer: provider.issuer,
      subject: prairie.users[0]?.subject,
    });
    const { exp = 0, iat = 0 } = decodeJwt(token);
    expect(exp - iat).toBe(300);
  });

  it('refuses another issuer', () =>
    refused(
      tokenOf('prairie.admin'),
      verifier(undefined, { issuer: 'http://other.example.test' }),
    ));

  it('refuses another audience, and an ID token or refresh token used as an access token', async () => {
    await refused(tokenOf('prairie.admin'), verifier(undefined, { audience: 'another-api' }));
    const own = tokens.get('prairie.admin@example.test');
    await refused(own?.id_token ?? '');
    await refused(own?.refresh_token ?? '');
  });

  it('refuses an expired token and one that is not valid yet', async () => {
    const token = tokenOf('prairie.admin');
    const { exp = 0, iat = 0 } = decodeJwt(token);
    await refused(token, verifier(new Date((exp + 11) * 1000)));
    await refused(token, verifier(new Date((iat - 11) * 1000)));
  });

  it('refuses the algorithm "none"', async () => {
    const claims = decodeJwt(tokenOf('prairie.admin'));
    await refused(`${encode({ alg: 'none' })}.${encode(claims)}.`);
    const { kid } = await publicKey(tokenOf('prairie.admin'));
    await refused(`${encode({ alg: 'none', kid })}.${encode(claims)}.`);
  });

  it('refuses HS256 signed with the public key as the secret', async () => {
    const token = tokenOf('prairie.admin');
    const { jwk, kid } = await publicKey(token);
    const key = await importJWK(jwk, 'RS256', { extractable: true });
    if (key instanceof Uint8Array) throw new Error('Expected a public key');
    const forged = await new SignJWT(decodeJwt(token))
      .setProtectedHeader({ alg: 'HS256', kid })
      .sign(new TextEncoder().encode(await exportSPKI(key)));
    await refused(forged);
  });

  it('refuses a changed payload', async () => {
    const token = tokenOf('prairie.viewer');
    const [header = '', , signature = ''] = token.split('.');
    const claims = { ...decodeJwt(token), sub: prairie.users[0]?.subject };
    await refused(`${header}.${encode(claims)}.${signature}`);
  });

  it('refuses a key it does not know, and the wrong key under a known id', async () => {
    const token = tokenOf('prairie.admin');
    const { privateKey } = await generateKeyPair('RS256');
    const { kid } = await publicKey(token);
    for (const id of ['unknown', kid])
      await refused(
        await new SignJWT(decodeJwt(token))
          .setProtectedHeader({ alg: 'RS256', kid: id })
          .sign(privateKey),
      );
  });

  it('refuses another realm, and follows a key rotation without a restart', async () => {
    const realm = `other-${randomUUID()}`;
    const issuer = await createRealm(provider.url, realm);
    try {
      const username = 'prairie.admin@example.test';
      const before = (await signInForTokens(issuer, username)).access_token;
      await refused(before);
      const answer = await postGraphql(
        url,
        { query: '{ viewer { role } }' },
        { authorization: `Bearer ${before}` },
      );
      expect(answer.status).toBe(401);

      const running = createTokenVerifier(
        { OIDC_ISSUER: issuer, OIDC_JWKS_URI: keysOf(issuer), OIDC_AUDIENCE: testAudience },
        { keyCooldownMs: 0 },
      );
      await running(before);
      await rotateSigningKey(provider.url, realm);
      const after = (await signInForTokens(issuer, username)).access_token;
      expect(decodeProtectedHeader(after).kid).not.toBe(decodeProtectedHeader(before).kid);
      await expect(running(after)).resolves.toMatchObject({ issuer });
    } finally {
      await removeRealm(provider.url, realm);
    }
  });
});

const viewer = '{ viewer { user { displayName } tenant { name } role } }';
const employees = '{ employees { id name } }';
const me = `{ me {
  employee { id name payKind pay { from cents } annualWages { cents } worksites { from name } }
  private {
    householdIncome { from cents }
    householdMembers { from members { relationship dateOfBirth } }
    residence { from countyFips }
  }
} }`;

describe('tenant and subject context', () => {
  it.each([prairie, harbor])(
    'shows each user of $name their own tenant and role',
    async (tenant) => {
      for (const user of tenant.users) {
        const { body } = await ask(user.username.replace('@example.test', ''), viewer);
        expect(body).toEqual({
          data: {
            viewer: {
              user: { displayName: user.displayName },
              tenant: { name: tenant.name },
              role: user.role,
            },
          },
        });
      }
    },
  );

  it.each(employers)(
    'lists only the own tenant for the %s, in turns on one connection',
    async (role) => {
      for (const [key, tenant] of [
        ['prairie', prairie],
        ['harbor', harbor],
        ['prairie', prairie],
      ] as const) {
        const { body } = await ask(`${key}.${role}`, employees);
        const listed = body.data?.employees as { id: string }[];
        expect(listed.map(({ id }) => id).sort()).toEqual(
          tenant.employees.map(({ recordId }) => encodeId('employee', recordId)).sort(),
        );
      }
    },
  );

  it('ignores a tenant or user named in headers, cookies, the query string or the body', async () => {
    const forged = {
      'x-tenant-id': harbor.id,
      'app.tenant_id': harbor.id,
      'x-user-id': harbor.users[0]?.id ?? '',
      cookie: `tenant=${harbor.id}; app.tenant_id=${harbor.id}`,
    };
    const response = await fetch(
      `${url}/graphql?tenantId=${harbor.id}&app.tenant_id=${harbor.id}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${tokenOf('prairie.admin')}`,
          ...forged,
        },
        body: JSON.stringify({
          query: viewer,
          variables: { tenantId: harbor.id },
          extensions: { tenantId: harbor.id },
        }),
      },
    );
    expect(await response.json()).toMatchObject({
      data: { viewer: { tenant: { name: prairie.name } } },
    });
  });

  it('has no operation that accepts a tenant or user', async () => {
    const answer = await ask('prairie.admin', `{ employees(tenantId: "${harbor.id}") { id } }`);
    expect(answer.body.data).toBeUndefined();
    expect(answer.body.errors?.[0]?.message).toContain('Unknown argument "tenantId"');
    const { schema } = createApiSchema({ name: '', version: '' });
    const names = [schema.getQueryType(), schema.getMutationType()].flatMap((type) =>
      Object.values(type?.getFields() ?? {}).flatMap(({ args }) => args.map(({ name }) => name)),
    );
    expect(names).toEqual(['id']);
  });

  it('answers not found, and never forbidden, for an id of another tenant or a made-up id', async () => {
    const query = 'query ($id: ID!) { employee(id: $id) { id name } }';
    const own = encodeId('employee', prairie.employees[0]?.recordId ?? '');
    const found = await ask('prairie.admin', query, { id: own });
    expect(found.body.data).toMatchObject({ employee: { id: own } });
    for (const id of [
      encodeId('employee', harbor.employees[0]?.recordId ?? ''),
      encodeId('employee', randomUUID()),
      encodeId('tenant', harbor.id),
      harbor.employees[0]?.recordId,
      'not-an-id',
    ])
      expect((await ask('prairie.admin', query, { id })).body).toEqual({
        data: { employee: null },
      });
  });

  it('gives nothing to a user without an employer', async () => {
    expect((await ask('unassigned', viewer)).body).toEqual({
      data: {
        viewer: { user: { displayName: unassignedUser.displayName }, tenant: null, role: null },
      },
    });
    for (const query of [employees, me]) {
      const answer = await ask('unassigned', query);
      expect(answer.body.data).toBeNull();
      expect(codes(answer)).toEqual(['FORBIDDEN']);
    }
  });

  it('gives nothing to a valid identity that is not registered', async () => {
    const app = createApp({
      config: { NODE_ENV: 'production' },
      logger: createLogger('fatal'),
      database,
      verifyToken: () => Promise.resolve({ issuer: provider.issuer, subject: randomUUID() }),
      api: createApiSchema({ name: '', version: '' }),
    });
    const server = await listen(app);
    try {
      for (const query of [viewer, employees, me, 'mutation { recordSignIn }'])
        expect(codes(await ask('prairie.admin', query, {}, {}, server.url))).toEqual(['FORBIDDEN']);
    } finally {
      await server.close();
    }
  });
});

describe('employee privacy', () => {
  it.each(['prairie', 'harbor'].flatMap((key) => employers.map((role) => `${key}.${role}`)))(
    'gives %s no household data through any operation',
    async (username) => {
      const answer = await ask(username, me);
      expect(answer.body.data).toBeNull();
      expect(codes(answer)).toEqual(['FORBIDDEN']);
      const reached = await ask(username, '{ employees { private { residence { countyFips } } } }');
      expect(reached.body.data).toBeUndefined();
      expect(reached.body.errors?.[0]?.message).toContain('Cannot query field "private"');
    },
  );

  it.each(employers)(
    'gives the %s the birth date, dependent count and home on record',
    async (role) => {
      const { body } = await ask(
        `prairie.${role}`,
        '{ employees { id dateOfBirth dependentCount { from count } homeOfRecord { from countyFips zipCode } } }',
      );
      const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
      expect((body.data?.employees as { id: string }[]).sort(byId)).toEqual(
        prairie.employees
          .map(({ recordId, dateOfBirth, dependents, residence }) => ({
            id: encodeId('employee', recordId),
            dateOfBirth,
            dependentCount: dependents.map(({ from, value }) => ({ from, count: value.length })),
            homeOfRecord: residence.map(({ from, value }) => ({ from, ...value })),
          }))
          .sort(byId),
      );
    },
  );

  it.each([prairie, harbor])(
    'gives each employee of $name only their own record',
    async (tenant) => {
      const seen = new Set<string>();
      for (const user of tenant.users.filter(({ role }) => role === 'EMPLOYEE')) {
        const own = tenant.employees.find(({ recordId }) => recordId === user.employeeId);
        const { body } = await ask(user.username.replace('@example.test', ''), me);
        expect(body.data?.me).toMatchObject({
          employee: { id: encodeId('employee', user.employeeId ?? ''), name: own?.name },
          private: {
            householdMembers: own?.dependents.map(({ from, value }) => ({
              from,
              members: [
                { relationship: 'SELF', dateOfBirth: own.dateOfBirth },
                ...value.map(({ relationship, dateOfBirth }) => ({ relationship, dateOfBirth })),
              ],
            })),
            householdIncome: own?.householdIncome.map(({ from, value }) => ({
              from,
              cents: String(value),
            })),
            residence: own?.residence.map(({ from, value }) => ({
              from,
              countyFips: value.countyFips,
            })),
          },
        });
        seen.add(JSON.stringify(body.data?.me));
      }
      expect(seen.size).toBe(3);
    },
  );

  it('does not let an employee list or look up employees, even themself', async () => {
    const own = prairie.users.find(({ role }) => role === 'EMPLOYEE')?.employeeId ?? '';
    for (const query of [employees, `{ employee(id: "${encodeId('employee', own)}") { id } }`])
      expect(codes(await ask('prairie.employee1', query))).toEqual(['FORBIDDEN']);
  });
});

describe('roles and query limits', () => {
  it('denies an operation for administrators to every other role', async () => {
    const query = 'mutation { adminOnly }';
    expect((await ask('prairie.admin', query, {}, {}, testOnlyUrl)).body).toEqual({
      data: { adminOnly: true },
    });
    for (const user of ['prairie.approver', 'prairie.viewer', 'prairie.employee1', 'unassigned'])
      expect(codes(await ask(user, query, {}, {}, testOnlyUrl))).toEqual(['FORBIDDEN']);
    expect(codes(await ask(null, query, {}, {}, testOnlyUrl))).toEqual(['UNAUTHENTICATED']);
  });

  it('denies an operation for the platform to the administrators of employers', async () => {
    const answer = await ask('prairie.admin', 'mutation { platformOnly }', {}, {}, testOnlyUrl);
    expect(codes(answer)).toEqual(['FORBIDDEN']);
  });

  it('does not have the test operations in the product', async () => {
    const answer = await ask('prairie.admin', 'mutation { adminOnly }');
    expect(answer.body.errors?.[0]?.message).toContain('Cannot query field "adminOnly"');
  });

  it('checks each alias, so a permitted field does not open its neighbors', async () => {
    const answer = await ask('prairie.viewer', '{ a: viewer { role } b: me { employee { id } } }');
    expect(answer.body.data).toBeNull();
    expect(codes(answer)).toEqual(['FORBIDDEN']);
  });

  it('refuses many aliases and introspection', async () => {
    const aliases = Array.from(
      { length: 200 },
      (_, index) => `a${String(index)}: employees { id }`,
    );
    const batch = await ask('prairie.admin', `{ ${aliases.join(' ')} }`);
    expect(batch.body.data).toBeUndefined();
    expect(codes(batch)).toEqual(['QUERY_TOO_COSTLY']);
    for (const query of ['{ __schema { types { name } } }', '{ __type(name: "Query") { name } }']) {
      const answer = await ask('prairie.admin', query);
      expect(answer.body.data).toBeUndefined();
      expect(answer.body.errors?.[0]?.message).toContain('introspection has been disabled');
    }
  });

  it('answers the largest query of each product operation within the limits', async () => {
    const all = `id name classes payKind pay { from cents } annualWages { cents monthsEmployed status }
      employment { from fullTime salaried seasonal inWaitingPeriod nonResidentAlien temporaryPlacement bargainingUnit }
      worksites { from name countyFips }`;
    const list = await ask(
      'prairie.admin',
      `{ viewer { user { displayName } tenant { name } role } }`,
    );
    expect(list.body.errors).toBeUndefined();
    const own = await ask(
      'prairie.employee1',
      `{ viewer { role } me { employee { ${all} } private { householdIncome { from cents }
        householdMembers { from members { relationship dateOfBirth usesTobacco } }
        residence { from countyFips zipCode } } } }`,
    );
    expect(own.body.errors).toBeUndefined();
  });
});

describe('audit trail', () => {
  it('records sessions with the server-side actor, tenant and request id', async () => {
    const actor = harbor.users[1];
    const forgedId = randomUUID();
    const signIn = await ask(
      'harbor.approver',
      'mutation { recordSignIn }',
      {},
      {
        'x-request-id': forgedId,
      },
    );
    expect(signIn.headers.get('x-request-id')).not.toBe(forgedId);
    const signOut = await ask('harbor.approver', 'mutation { recordSignOut }');
    expect([signIn.body, signOut.body]).toEqual([
      { data: { recordSignIn: true } },
      { data: { recordSignOut: true } },
    ]);
    const principal = await database.resolvePrincipal({
      issuer: provider.issuer,
      subject: actor?.subject ?? '',
    });
    if (!principal || !hasTenant(principal)) throw new Error('No membership');
    const events = await database.withTenant(principal, (trx) =>
      trx
        .selectFrom('app.audit_event')
        .select(['tenant_id', 'actor_user_id', 'action', 'entity_type', 'entity_id', 'request_id'])
        .where('actor_user_id', '=', actor?.id ?? '')
        .orderBy('occurred_at')
        .execute(),
    );
    expect(events).toEqual(
      [signIn, signOut].map(({ headers }, index) => ({
        tenant_id: harbor.id,
        actor_user_id: actor?.id,
        action: index === 0 ? 'SIGN_IN' : 'SIGN_OUT',
        entity_type: 'APP_USER',
        entity_id: actor?.id,
        request_id: headers.get('x-request-id'),
      })),
    );
  });

  it('has no employer to record a session for when the user has none', async () => {
    expect((await ask('unassigned', 'mutation { recordSignIn }')).body).toEqual({
      data: { recordSignIn: false },
    });
  });
});
