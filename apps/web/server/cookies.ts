export interface CookieRules {
  readonly secure: boolean;
}

export const sessionCookie = ({ secure }: CookieRules) => ({
  // Browsers accept the prefix only from HTTPS, for the whole site and without a Domain.
  name: secure ? '__Host-benefitiq_session' : 'benefitiq_session',
  path: '/',
});

export const signInCookie = ({ secure }: CookieRules) => ({
  name: secure ? '__Secure-benefitiq_sign_in' : 'benefitiq_sign_in',
  path: '/auth',
});

/** A lifetime of zero removes the cookie. */
export const writeCookie = (
  { name, path }: { name: string; path: string },
  value: string,
  maxAgeSeconds: number,
  { secure }: CookieRules,
): string =>
  [
    `${name}=${value}`,
    `Path=${path}`,
    `Max-Age=${String(maxAgeSeconds)}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');

export function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}
