import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { matches } from './acquire.ts';
import { writeFileAtomically } from './manifest.ts';
import { userAgent } from './sources.ts';

export const lcspLandingPage =
  'https://www.cms.gov/marketplace/private-health-insurance/health-reimbursement-arrangements';

/** CMS renamed the file when it began to call the arrangement a CHOICE Arrangement. */
export const lcspFiles = [
  {
    planYear: 2026,
    fileName: 'ichra-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm',
  },
  {
    planYear: 2027,
    fileName: 'choice-arrangement-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm',
  },
] as const;

const lcspFile = z.object({
  planYear: z.number().int(),
  fileName: z.string(),
  sourceUrl: z.url(),
  finalUrl: z.url(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  etag: z.string().nullable(),
  /** The day CMS last changed the file, which stands for the day it was published. */
  lastModified: z.string(),
  retrievedAt: z.iso.datetime(),
});
const manifestSchema = z.object({ landingPage: z.url(), files: z.array(lcspFile) });

export type LcspFile = z.infer<typeof lcspFile>;
export type LcspManifest = z.infer<typeof manifestSchema>;

export interface FetchOptions {
  readonly directory: string;
  readonly fetch?: typeof fetch;
  readonly log?: (line: string) => void;
}

export async function readLcspManifest(directory: string): Promise<LcspFile[]> {
  let text: string;
  try {
    text = await readFile(join(directory, 'manifest.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return manifestSchema.parse(JSON.parse(text)).files;
}

/** Downloads each workbook unless the stored copy is intact and CMS still serves the same one. */
export async function fetchLcspTables(options: FetchOptions): Promise<LcspManifest> {
  const { directory, log = () => undefined } = options;
  const request = options.fetch ?? fetch;
  const headers = { 'user-agent': userAgent };
  await mkdir(directory, { recursive: true });
  const previous = await readLcspManifest(directory);
  const files: LcspFile[] = [];
  for (const { planYear, fileName } of lcspFiles) {
    const sourceUrl = `https://www.cms.gov/files/document/${fileName}`;
    const path = join(directory, fileName);
    const stored = previous.find((file) => file.fileName === fileName);
    if (stored?.etag != null && (await matches(path, stored.bytes, stored.sha256))) {
      const head = await request(sourceUrl, { method: 'HEAD', headers });
      if (head.ok && head.headers.get('etag') === stored.etag) {
        files.push(stored);
        log(`${fileName}: unchanged`);
        continue;
      }
    }
    const response = await request(sourceUrl, { headers });
    if (!response.ok) throw new Error(`${fileName}: HTTP ${String(response.status)}`);
    const content = Buffer.from(await response.arrayBuffer());
    const length = response.headers.get('content-length');
    if (length !== null && Number(length) !== content.length)
      throw new Error(`${fileName}: received ${String(content.length)} of ${length} bytes`);
    const lastModified = response.headers.get('last-modified');
    if (lastModified === null) throw new Error(`${fileName}: the source gives no date`);
    const sha256 = createHash('sha256').update(content).digest('hex');
    await writeFile(`${path}.part`, content);
    await rename(`${path}.part`, path);
    const changed = stored !== undefined && stored.sha256 !== sha256;
    log(`${fileName}: ${changed ? 'CHANGED upstream' : 'downloaded'}, ${sha256}`);
    files.push({
      planYear,
      fileName,
      sourceUrl,
      finalUrl: response.url || sourceUrl,
      bytes: content.length,
      sha256,
      etag: response.headers.get('etag'),
      lastModified,
      retrievedAt: new Date().toISOString(),
    });
  }
  const manifest = { landingPage: lcspLandingPage, files };
  await writeFileAtomically(
    join(directory, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return manifest;
}
