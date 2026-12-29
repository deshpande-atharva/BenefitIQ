import { readFileSync } from 'node:fs';

/** Operations by the SHA-256 of their text. */
export type TrustedOperations = ReadonlyMap<string, string>;

/** The operations of the web app, listed when its client types are generated. */
export function readTrustedOperations(): TrustedOperations {
  const file = new URL('../../schema/trusted-operations.json', import.meta.url);
  const listed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
  return new Map(
    Object.entries(listed).map(([hash, text]) => [hash.replace(/^sha256:/, ''), text]),
  );
}
