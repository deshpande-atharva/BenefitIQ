import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../server/config';
import { readCookie, sessionCookie, signInCookie, writeCookie } from '../../server/cookies';
import { safeDestination } from '../../server/return-to';
import { seal, unseal } from '../../server/seal';

const base = 'https://benefits.example.test';

describe('destination after sign-in', () => {
  it.each(['/account', '/account?tab=1', '/', '/a/b?c=%2F%2Fd'])('keeps %s', (path) => {
    expect(safeDestination(path, base)).toBe(path);
  });

  it.each([
    'https://evil.example.test/account',
    '//evil.example.test',
    '///evil.example.test',
    '/\\evil.example.test',
    '\\\\evil.example.test',
    '/\t/evil.example.test',
    '/\n/evil.example.test',
    ' //evil.example.test',
    '/.//evil.example.test',
    '/x/..//evil.example.test',
    'javascript:alert(1)',
    'account',
    '@evil.example.test',
    '.evil.example.test',
    '/auth/sign-out',
    '/x/../auth/callback',
    '',
    null,
    undefined,
    ['/account'],
  ])('replaces %j with the default', (value) => {
    expect(safeDestination(value, base)).toBe('/account');
  });

  it('drops a fragment, which could hide text from the server', () => {
    expect(safeDestination('/account#x', base)).toBe('/account');
  });
});

describe('sealed values', () => {
  const key = randomBytes(32);

  it('opens with the same key and purpose only', () => {
    const sealed = seal(key, 'a', { secret: 'plain-text' });
    expect(sealed.toString('latin1')).not.toContain('plain-text');
    expect(unseal(key, 'a', sealed)).toEqual({ secret: 'plain-text' });
    expect(unseal(key, 'b', sealed)).toBeNull();
    expect(unseal(randomBytes(32), 'a', sealed)).toBeNull();
    expect(seal(key, 'a', { secret: 'plain-text' }).equals(sealed)).toBe(false);
  });

  it('refuses a change to any byte and a value that is too short', () => {
    const sealed = seal(key, 'a', 1);
    for (let index = 0; index < sealed.length; index += 1) {
      const changed = Buffer.from(sealed);
      changed[index] = (changed[index] ?? 0) ^ 1;
      expect(unseal(key, 'a', changed)).toBeNull();
      expect(unseal(key, 'a', sealed.subarray(0, index))).toBeNull();
    }
  });
});

describe('cookies', () => {
  it('are for this host only, and Secure over HTTPS', () => {
    const rules = { secure: true };
    expect(writeCookie(sessionCookie(rules), 'v', 60, rules)).toBe(
      '__Host-benefitiq_session=v; Path=/; Max-Age=60; HttpOnly; SameSite=Lax; Secure',
    );
    expect(writeCookie(signInCookie(rules), 'v', 60, rules)).toBe(
      '__Secure-benefitiq_sign_in=v; Path=/auth; Max-Age=60; HttpOnly; SameSite=Lax; Secure',
    );
  });

  it('are found by their exact name', () => {
    const header = 'xbenefitiq=1; benefitiq=a=b; benefitiq2=3';
    expect(readCookie(header, 'benefitiq')).toBe('a=b');
    expect(readCookie(header, 'missing')).toBeNull();
    expect(readCookie(null, 'benefitiq')).toBeNull();
  });
});

describe('configuration', () => {
  const valid = {
    WEB_BASE_URL: 'http://127.0.0.1:3000',
    API_URL: 'http://127.0.0.1:4000/graphql',
    OIDC_ISSUER: 'https://id.example.test/realms/a',
    OIDC_CLIENT_ID: 'web',
    OIDC_CLIENT_SECRET: 'client-value',
    SESSION_KEY: randomBytes(32).toString('base64'),
    DB_HOST: '127.0.0.1',
    DB_PORT: '5433',
    DB_NAME: 'benefitiq',
    DB_WEB_PASSWORD: 'web-value',
  };

  it('accepts a full environment and names what is missing', () => {
    expect(loadConfig(valid).SESSION_KEY).toHaveLength(32);
    for (const name of Object.keys(valid))
      expect(() => loadConfig({ ...valid, [name]: undefined })).toThrow(`${name}: is required`);
  });

  it.each([
    ['WEB_BASE_URL', 'http://benefits.example.test'],
    ['WEB_BASE_URL', 'https://benefits.example.test/app'],
    ['OIDC_ISSUER', 'http://id.example.test'],
    ['API_URL', 'ftp://127.0.0.1/graphql'],
    ['SESSION_KEY', Buffer.from('too short').toString('base64')],
    ['DB_PORT', '0'],
  ])('rejects %s=%s without repeating it', (name, value) => {
    let message = '';
    try {
      loadConfig({ ...valid, [name]: value });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(`${name}: `);
    expect(message).not.toContain(value);
  });
});
