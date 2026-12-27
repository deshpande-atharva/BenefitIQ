import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

const manifestFile = z.object({
  name: z.string(),
  csv: z.string(),
  sourceUrl: z.url(),
  finalUrl: z.url(),
  archiveBytes: z.number().int().positive(),
  archiveSha256: sha256,
  contentBytes: z.number().int().positive(),
  contentSha256: sha256,
  etag: z.string().nullable(),
  lastModified: z.string().nullable(),
  sourceUpdatedOn: z.iso.date().nullable(),
  retrievedAt: z.iso.datetime(),
});

const manifestSchema = z.object({
  planYear: z.number().int(),
  landingPage: z.url(),
  files: z.array(manifestFile),
});

export type ManifestFile = z.infer<typeof manifestFile>;
export type Manifest = z.infer<typeof manifestSchema>;

export async function readManifest(path: string): Promise<Manifest | undefined> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  return manifestSchema.parse(JSON.parse(text));
}

export async function writeFileAtomically(path: string, content: string): Promise<void> {
  await writeFile(`${path}.part`, content);
  await rename(`${path}.part`, path);
}

export async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}
