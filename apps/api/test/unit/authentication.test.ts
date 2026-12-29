import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT, type JWK, type JWTPayload } from 'jose';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  bearerToken,
  createTokenVerifier,
  InvalidTokenError,
  VerificationUnavailableError,
  type VerifierOptions,
} from '../../src/authentication.ts';
import { listen } from '../server.ts';

const issuer = 'http://issuer.example.test';
const audience = 'benefitiq-api';
const now = new Date('2027-01-04T12:00:00Z');
const seconds = now.getTime() / 1000;
const valid = { iss: issuer, aud: audience, sub: 'user-1', iat: seconds, exp: seconds + 300 };

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let first: Keys;
let second: Keys;
let elliptic: Keys;
beforeAll(async () => {
  first = await generateKeyPair('RS256');
  second = await generateKeyPair('RS256');
  elliptic = await generateKeyPair('ES256');
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const sign = (claims: JWTPayload, keys = first, kid = 'first', alg = 'RS256') =>
  new SignJWT(claims).setProtectedHeader({ alg, kid }).sign(keys.privateKey);

async function setUp(options: VerifierOptions = {}) {
  const published: JWK[] = [
    { ...(await exportJWK(first.publicKey)), kid: 'first', alg: 'RS256' },
    { ...(await exportJWK(elliptic.publicKey)), kid: 'elliptic', alg: 'ES256' },
  ];
  const state = { requests: 0, up: true };
  const server = await listen(
    createServer((_req, res) => {
      state.requests += 1;
      res.statusCode = state.up ? 200 : 500;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: published }));
    }),
  );
  cleanups.push(server.close);
  const verify = createTokenVerifier(
    { OIDC_ISSUER: issuer, OIDC_JWKS_URI: `${server.url}/keys`, OIDC_AUDIENCE: audience },
    { now: () => now, ...options },
  );
  return { verify, published, state };
}

describe('token verification', () => {
  it('returns the issuer and subject and nothing else', async () => {
    const { verify } = await setUp();
    const token = await sign({ ...valid, tenant_id: 'forged', role: 'EMPLOYER_ADMIN' });
    expect(await verify(token)).toEqual({ issuer, subject: 'user-1' });
  });

  it.each<[string, JWTPayload]>([
    ['another issuer', { ...valid, iss: 'http://other.example.test' }],
    ['another audience', { ...valid, aud: 'benefitiq-web' }],
    ['no audience', { iss: issuer, sub: 'user-1', iat: seconds, exp: seconds + 300 }],
    ['an expiry beyond the tolerance', { ...valid, exp: seconds - 11 }],
    ['a start beyond the tolerance', { ...valid, nbf: seconds + 11 }],
    ['an issue time in the future', { ...valid, iat: seconds + 11 }],
    ['an issue time over an hour ago', { ...valid, iat: seconds - 3_611 }],
    ['no expiry', { iss: issuer, aud: audience, sub: 'user-1', iat: seconds }],
    ['no issue time', { iss: issuer, aud: audience, sub: 'user-1', exp: seconds + 300 }],
    ['no subject', { iss: issuer, aud: audience, iat: seconds, exp: seconds + 300 }],
    ['an empty subject', { ...valid, sub: '' }],
  ])('refuses %s', async (_case, claims) => {
    const { verify } = await setUp();
    await expect(verify(await sign(claims))).rejects.toThrow(InvalidTokenError);
  });

  it('allows ten seconds of clock difference', async () => {
    const { verify } = await setUp();
    const early = { ...valid, iat: seconds + 9, nbf: seconds + 9 };
    await expect(verify(await sign(early))).resolves.toBeDefined();
    await expect(verify(await sign({ ...valid, exp: seconds - 9 }))).resolves.toBeDefined();
  });

  it('refuses a published key whose algorithm is not expected', async () => {
    const { verify } = await setUp();
    const token = await sign(valid, elliptic, 'elliptic', 'ES256');
    await expect(verify(token)).rejects.toThrow(InvalidTokenError);
  });

  it.each(['', 'x', 'a.b.c', 'é.é.é', 'x'.repeat(9_000)])(
    'refuses text that is not a token',
    async (text) => {
      const { verify } = await setUp();
      await expect(verify(text)).rejects.toThrow(InvalidTokenError);
    },
  );

  it('asks for keys again for an unknown key id, but not more often than the cooldown', async () => {
    const { verify, published, state } = await setUp({ keyCooldownMs: 200 });
    await verify(await sign(valid));
    const rotated = await sign(valid, second, 'second');
    for (let attempt = 0; attempt < 5; attempt += 1)
      await expect(verify(rotated)).rejects.toThrow(InvalidTokenError);
    expect(state.requests).toBe(1);

    published.push({ ...(await exportJWK(second.publicKey)), kid: 'second', alg: 'RS256' });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(await verify(rotated)).toEqual({ issuer, subject: 'user-1' });
    expect(state.requests).toBe(2);
  });

  it('uses the keys it has while the provider is down, then refuses when they are too old', async () => {
    const { verify, state } = await setUp({ keyMaxAgeMs: 300, keyCooldownMs: 0 });
    const token = await sign(valid);
    await verify(token);
    state.up = false;
    await expect(verify(token)).resolves.toBeDefined();
    await new Promise((resolve) => setTimeout(resolve, 350));
    await expect(verify(token)).rejects.toThrow(VerificationUnavailableError);
    state.up = true;
    await expect(verify(token)).resolves.toBeDefined();
  });

  it('says that it cannot verify when the provider was never reachable', async () => {
    const verify = createTokenVerifier({
      OIDC_ISSUER: issuer,
      OIDC_JWKS_URI: 'http://127.0.0.1:1/keys',
      OIDC_AUDIENCE: audience,
    });
    await expect(verify(await sign(valid))).rejects.toThrow(VerificationUnavailableError);
  });
});

describe('bearerToken', () => {
  it('reads the token or its absence', () => {
    expect(bearerToken(undefined)).toBeNull();
    expect(bearerToken('Bearer a.b-c_d.e')).toBe('a.b-c_d.e');
    expect(bearerToken('bearer abc=')).toBe('abc=');
  });

  it.each(['', 'Bearer', 'Bearer ', 'Basic abc', 'Bearer a b', 'Bearer a, Bearer b'])(
    'refuses %j',
    (header) => {
      expect(() => bearerToken(header)).toThrow(InvalidTokenError);
    },
  );
});
