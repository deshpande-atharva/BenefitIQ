import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquire, parseUpdatedDates, type AcquireOptions } from '../../src/acquire.ts';
import { userAgent } from '../../src/sources.ts';
import { zip } from '../support/zip.ts';

const csv = 'Service_Area_PUF.csv';
const page = `<h3>2027 Exchange PUF Datasets</h3><li><a href="x">Service Area PUF</a>&nbsp;(Updated December 17, 2026) (ZIP)</li>
<h3>2026 Exchange PUF Datasets</h3><li>Service Area PUF (Updated January 5, 2026)</li>`;

let directory: string;
let archive: Buffer;
let etag: string;
let downloads: number;
let requests: { method: string; agent: string | null }[];
/** Bytes to send for each download attempt; the full archive when empty. */
let truncations: number[];

const server: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : input.toString();
  const method = init?.method ?? 'GET';
  requests.push({ method, agent: new Headers(init?.headers).get('user-agent') });
  if (!url.endsWith('.zip')) return Promise.resolve(new Response(page));
  const headers = {
    etag,
    'content-length': String(archive.length),
    'last-modified': 'Tue, 22 Dec 2026 14:26:51 GMT',
  };
  if (method === 'HEAD') return Promise.resolve(new Response(null, { headers }));
  downloads += 1;
  const body = archive.subarray(0, truncations.shift() ?? archive.length);
  return Promise.resolve(new Response(new Uint8Array(body), { headers }));
};

const run = (options: Partial<AcquireOptions> = {}) =>
  acquire({ directory, names: ['serviceAreas'], fetch: server, retryDelayMs: 0, ...options });

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'benefitiq-acquire-'));
  archive = zip(csv, 'A,B\n1,2\n');
  etag = '"one"';
  downloads = 0;
  requests = [];
  truncations = [];
});

afterEach(async () => {
  await rm(directory, { recursive: true });
});

describe('acquire', () => {
  it('downloads, extracts and records a file', async () => {
    const { manifest, outcomes } = await run();
    expect(outcomes).toEqual({ serviceAreas: 'downloaded' });
    expect(manifest.files[0]).toMatchObject({
      name: 'serviceAreas',
      archiveBytes: archive.length,
      contentBytes: 8,
      contentSha256: 'fb7d9248934ca9e856ccab5151226a61e2a36a61b049d8b9a08a829d7e6fb885',
      etag: '"one"',
      sourceUpdatedOn: '2026-12-17',
    });
    expect(await readFile(join(directory, csv), 'utf8')).toBe('A,B\n1,2\n');
    expect(new Set(requests.map((request) => request.agent))).toEqual(new Set([userAgent]));
  });

  it('does not download an unchanged file again', async () => {
    await run();
    const { outcomes } = await run();
    expect(outcomes).toEqual({ serviceAreas: 'unchanged' });
    expect(downloads).toBe(1);
  });

  it('replaces a local file that no longer matches its checksum', async () => {
    await run();
    await writeFile(join(directory, csv), 'A,B\n1,3\n');
    const { outcomes } = await run();
    expect(outcomes).toEqual({ serviceAreas: 'downloaded' });
    expect(await readFile(join(directory, csv), 'utf8')).toBe('A,B\n1,2\n');
  });

  it('reports a file that changed upstream', async () => {
    await run();
    archive = zip(csv, 'A,B\n1,9\n');
    etag = '"two"';
    const messages: string[] = [];
    const { outcomes } = await run({ log: (message) => messages.push(message) });
    expect(outcomes).toEqual({ serviceAreas: 'changed' });
    expect(messages.join()).toContain('CHANGED upstream');
  });

  it('retries an interrupted download from the start', async () => {
    truncations = [20];
    const { outcomes } = await run();
    expect(outcomes).toEqual({ serviceAreas: 'downloaded' });
    expect(downloads).toBe(2);
  });

  it('keeps no partial file when every attempt is interrupted', async () => {
    truncations = [20, 20, 20];
    await expect(run()).rejects.toThrow(`Received 20 of ${String(archive.length)} bytes`);
    expect(await readdir(directory)).toEqual([]);
  });

  it('rejects content that fails the archive checksum', async () => {
    archive = zip(csv, 'A,B\n1,2\n', 1);
    await expect(run()).rejects.toThrow('failed its archive checksum');
    expect(await readdir(directory)).toEqual([]);
  });

  it('stops before downloading when the disk is too full', async () => {
    await expect(run({ freeBytes: () => Promise.resolve(5 * 1024 ** 3) })).rejects.toThrow(
      'Not enough disk space',
    );
    expect(downloads).toBe(0);
  });
});

it('reads update dates only from the section for the plan year', () => {
  expect(parseUpdatedDates(page)).toEqual({ serviceAreas: '2026-12-17' });
});
