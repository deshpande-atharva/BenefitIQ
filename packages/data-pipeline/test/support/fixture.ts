import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashFile, type Manifest } from '../../src/manifest.ts';
import type { LoadOptions } from '../../src/load-slice.ts';
import { sourceFiles, sourceUrl, type SourceName } from '../../src/sources.ts';

const fixtures = join(import.meta.dirname, '../fixtures');
const names = ['serviceAreas', 'planAttributes', 'rates', 'benefits'] as const;

export const slice = { planYear: 2027, state: 'ZZ', counties: ['99001', '99003'] };

export type Edits = Partial<Record<SourceName, (text: string) => string>>;

/** Copies the fixtures to a temporary folder, applies edits and describes them in a manifest. */
export async function prepareFixture(edits: Edits = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'benefitiq-fixture-'));
  const files: Manifest['files'] = [];
  for (const name of names) {
    const { csv } = sourceFiles[name];
    const path = join(directory, csv);
    const original = await readFile(join(fixtures, csv), 'utf8');
    const text = edits[name]?.(original) ?? original;
    if (edits[name] && text === original) throw new Error(`The edit to ${name} changed nothing`);
    await writeFile(path, text);
    const sha256 = await hashFile(path);
    const { size } = await stat(path);
    files.push({
      name,
      csv,
      sourceUrl: sourceUrl(name),
      finalUrl: sourceUrl(name),
      archiveBytes: size,
      archiveSha256: sha256,
      contentBytes: size,
      contentSha256: sha256,
      etag: null,
      lastModified: null,
      sourceUpdatedOn: null,
      retrievedAt: '2026-12-26T00:00:00.000Z',
    });
  }
  const path = join(directory, 'rating-areas.csv');
  await copyFile(join(fixtures, 'rating-areas.csv'), path);
  const csvSha256 = await hashFile(path);
  const ratingAreas: LoadOptions['ratingAreas'] = {
    planYear: 2027,
    state: 'ZZ',
    csv: 'rating-areas.csv',
    csvSha256,
    csvBytes: (await stat(path)).size,
    path,
    problems: [],
    source: {
      sourceUrl: 'https://example.com/zz-gra',
      bytes: 1,
      sha256: csvSha256,
      retrievedAt: '2026-12-26T00:00:00.000Z',
      pageLastModified: null,
    },
  };
  return {
    slice,
    ratingAreas,
    rawDirectory: directory,
    manifest: { planYear: 2027, landingPage: 'https://example.com', files } satisfies Manifest,
    remove: () => rm(directory, { recursive: true }),
  };
}
