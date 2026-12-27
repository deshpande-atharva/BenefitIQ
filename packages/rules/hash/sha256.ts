import { canonicalize } from '../src/canonical.ts';

/** Hashes the canonical form with Web Crypto, which browsers and Node.js both provide. */
export async function resultHash(result: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalize(result));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
