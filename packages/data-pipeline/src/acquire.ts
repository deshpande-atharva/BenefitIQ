import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import yauzl from 'yauzl';
import {
  hashFile,
  readManifest,
  writeFileAtomically,
  type Manifest,
  type ManifestFile,
} from './manifest.ts';
import {
  landingPage,
  planYear,
  sourceFiles,
  sourceNames,
  sourceUrl,
  userAgent,
  type SourceName,
} from './sources.ts';

const reserveBytes = 5 * 1024 ** 3;
// The CSVs compress well. This allows for more than the largest ratio seen in these files.
const assumedExpansion = 40;
const attempts = 3;

export interface AcquireOptions {
  directory: string;
  names?: SourceName[];
  fetch?: typeof fetch;
  freeBytes?: (directory: string) => Promise<number>;
  retryDelayMs?: number;
  log?: (message: string) => void;
}

export interface AcquireResult {
  manifest: Manifest;
  outcomes: Record<string, 'downloaded' | 'unchanged' | 'changed'>;
}

function meter(update: (chunk: Buffer) => void): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      update(chunk);
      callback(null, chunk);
    },
  });
}

async function extractCsv(archive: string, csv: string, target: string) {
  const zip = await yauzl.openPromise(archive);
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName !== csv) continue;
      const hash = createHash('sha256');
      let bytes = 0;
      let checksum = 0;
      await pipeline(
        await zip.openReadStreamPromise(entry),
        meter((chunk) => {
          hash.update(chunk);
          bytes += chunk.length;
          checksum = crc32(chunk, checksum);
        }),
        createWriteStream(target),
      );
      if (bytes !== entry.uncompressedSize || checksum !== entry.crc32) {
        throw new Error(`${csv} failed its archive checksum`);
      }
      return { contentBytes: bytes, contentSha256: hash.digest('hex') };
    }
  } finally {
    zip.close();
  }
  throw new Error(`${csv} is missing from the archive`);
}

/** Reads the "Updated" dates that the source page lists for the plan year's files. */
export function parseUpdatedDates(html: string): Partial<Record<SourceName, string>> {
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&nbsp;', ' ')
    .replace(/\s+/g, ' ');
  const section = text
    .split(`${String(planYear)} Exchange PUF Datasets`)[1]
    ?.split('Exchange PUF Datasets')[0];
  const dates: Partial<Record<SourceName, string>> = {};
  for (const name of sourceNames) {
    const match = new RegExp(
      `${sourceFiles[name].label} ?\\( ?Updated ([A-Z][a-z]+ \\d{1,2}, \\d{4})`,
    ).exec(section ?? '');
    if (match?.[1]) dates[name] = new Date(`${match[1]} UTC`).toISOString().slice(0, 10);
  }
  return dates;
}

export async function acquire(options: AcquireOptions): Promise<AcquireResult> {
  const { directory, names = sourceNames, log = () => undefined } = options;
  const request = options.fetch ?? fetch;
  const headers = { 'user-agent': userAgent };
  const freeBytes =
    options.freeBytes ??
    (async (path) => {
      const volume = await statfs(path);
      return volume.bavail * volume.bsize;
    });
  await mkdir(directory, { recursive: true });
  const manifestPath = join(directory, 'manifest.json');
  const previous = await readManifest(manifestPath);

  const page = await request(landingPage, { headers });
  if (!page.ok) throw new Error(`Source page returned HTTP ${String(page.status)}`);
  const updatedDates = parseUpdatedDates(await page.text());

  const plans: {
    name: SourceName;
    known: ManifestFile | undefined;
    needed: boolean;
    bytes: number;
  }[] = [];
  for (const name of names) {
    const head = await request(sourceUrl(name), { method: 'HEAD', headers });
    if (!head.ok) throw new Error(`${name}: HTTP ${String(head.status)}`);
    const known = previous?.files.find((file) => file.name === name);
    const intact =
      known !== undefined &&
      (await matches(join(directory, `${name}.zip`), known.archiveBytes, known.archiveSha256)) &&
      (await matches(join(directory, known.csv), known.contentBytes, known.contentSha256));
    const sameUpstream = known?.etag != null && known.etag === head.headers.get('etag');
    plans.push({
      name,
      known,
      needed: !(intact && sameUpstream),
      bytes: Number(head.headers.get('content-length') ?? Number.NaN),
    });
  }

  const downloadBytes = plans
    .filter((plan) => plan.needed)
    .reduce((sum, plan) => sum + plan.bytes, 0);
  const required = downloadBytes * (1 + assumedExpansion) + reserveBytes;
  const available = await freeBytes(directory);
  if (!(available >= required)) {
    throw new Error(
      `Not enough disk space: ${String(required)} bytes needed including a 5 GiB reserve, ${String(available)} available`,
    );
  }

  const files: ManifestFile[] = [];
  const outcomes: AcquireResult['outcomes'] = {};
  for (const { name, known, needed, bytes } of plans) {
    if (!needed && known) {
      files.push({ ...known, sourceUpdatedOn: updatedDates[name] ?? known.sourceUpdatedOn });
      outcomes[name] = 'unchanged';
      log(`${name}: unchanged`);
      continue;
    }
    const file = await downloadWithRetry(name, bytes);
    files.push(file);
    outcomes[name] = known && known.contentSha256 !== file.contentSha256 ? 'changed' : 'downloaded';
    log(
      outcomes[name] === 'changed'
        ? `${name}: CHANGED upstream, ${known?.contentSha256 ?? ''} -> ${file.contentSha256}`
        : `${name}: downloaded ${String(file.archiveBytes)} bytes, ${file.archiveSha256}`,
    );
  }

  const kept =
    previous?.files.filter((file) => !files.some(({ name }) => name === file.name)) ?? [];
  const order = (file: ManifestFile) => sourceNames.indexOf(file.name as SourceName);
  const all = [...files, ...kept].sort((a, b) => order(a) - order(b));
  const manifest = { planYear, landingPage, files: all };
  await writeFileAtomically(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, outcomes };

  async function downloadWithRetry(name: SourceName, bytes: number): Promise<ManifestFile> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await download(name, bytes);
      } catch (error) {
        log(`${name}: attempt ${String(attempt)} failed: ${(error as Error).message}`);
        if (attempt === attempts) throw error;
        await new Promise((resolve) =>
          setTimeout(resolve, (options.retryDelayMs ?? 2_000) * attempt),
        );
      }
    }
  }

  async function download(name: SourceName, expectedBytes: number): Promise<ManifestFile> {
    const { csv } = sourceFiles[name];
    const archivePath = join(directory, `${name}.zip`);
    const csvPath = join(directory, csv);
    const partial = `${archivePath}.part`;
    const partialCsv = `${csvPath}.part`;
    try {
      const response = await request(sourceUrl(name), { headers });
      if (!response.ok || !response.body) throw new Error(`HTTP ${String(response.status)}`);
      const hash = createHash('sha256');
      let archiveBytes = 0;
      await pipeline(
        Readable.fromWeb(response.body),
        meter((chunk) => {
          hash.update(chunk);
          archiveBytes += chunk.length;
        }),
        createWriteStream(partial),
      );
      if (archiveBytes !== expectedBytes) {
        throw new Error(`Received ${String(archiveBytes)} of ${String(expectedBytes)} bytes`);
      }
      const content = await extractCsv(partial, csv, partialCsv);
      await rename(partial, archivePath);
      await rename(partialCsv, csvPath);
      return {
        name,
        csv,
        sourceUrl: sourceUrl(name),
        finalUrl: response.url || sourceUrl(name),
        archiveBytes,
        archiveSha256: hash.digest('hex'),
        ...content,
        etag: response.headers.get('etag'),
        lastModified: response.headers.get('last-modified'),
        sourceUpdatedOn: updatedDates[name] ?? null,
        retrievedAt: new Date().toISOString(),
      };
    } catch (error) {
      await rm(partial, { force: true });
      await rm(partialCsv, { force: true });
      throw error;
    }
  }
}

export async function matches(path: string, bytes: number, sha256: string): Promise<boolean> {
  try {
    return (await stat(path)).size === bytes && (await hashFile(path)) === sha256;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** Confirms that an extracted file is the one the manifest describes. */
export async function verifyContent(directory: string, file: ManifestFile): Promise<string> {
  const path = join(directory, file.csv);
  if (!(await matches(path, file.contentBytes, file.contentSha256))) {
    throw new Error(`${file.csv} does not match its manifest checksum; run data:fetch again`);
  }
  return path;
}
