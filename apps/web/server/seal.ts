import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const algorithm = 'aes-256-gcm';
const nonceBytes = 12;
const tagBytes = 16;

/** Encrypts a value so that it opens only with the same key and for the same purpose. */
export function seal(key: Buffer, purpose: string, value: unknown): Buffer {
  const nonce = randomBytes(nonceBytes);
  const cipher = createCipheriv(algorithm, key, nonce, { authTagLength: tagBytes });
  cipher.setAAD(Buffer.from(purpose));
  const text = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), text]);
}

/** Null when the value was changed, or sealed with another key or for another purpose. */
export function unseal(key: Buffer, purpose: string, sealed: Buffer): unknown {
  if (sealed.length <= nonceBytes + tagBytes) return null;
  const decipher = createDecipheriv(algorithm, key, sealed.subarray(0, nonceBytes), {
    authTagLength: tagBytes,
  });
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(sealed.subarray(nonceBytes, nonceBytes + tagBytes));
  try {
    const text = [decipher.update(sealed.subarray(nonceBytes + tagBytes)), decipher.final()];
    return JSON.parse(Buffer.concat(text).toString('utf8')) as unknown;
  } catch {
    return null;
  }
}
