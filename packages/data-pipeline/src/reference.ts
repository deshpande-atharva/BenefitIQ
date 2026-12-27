import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomically } from './manifest.ts';
import {
  matchRatingAreas,
  parseAdjacency,
  parseRatingAreaPage,
  type RatingAreaMatch,
} from './rating-areas.ts';
import { userAgent } from './sources.ts';

const adjacencyUrl =
  'https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2025.txt';
const ratingAreaUrl = (state: string) =>
  `https://www.cms.gov/cciio/programs-and-initiatives/health-insurance-market-reforms/${state.toLowerCase()}-gra`;

const documentSchema = z.object({
  file: z.string(),
  sourceUrl: z.url(),
  bytes: z.number().int().positive(),
  sha256: z.string(),
  retrievedAt: z.iso.datetime(),
  pageLastModified: z.string().nullable(),
});
export type ReferenceDocument = z.infer<typeof documentSchema>;
const indexSchema = z.record(z.string(), documentSchema);

const sha256 = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');

function pageLastModified(html: string): string | null {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const match = /Page Last Modified: (\d{2})\/(\d{2})\/(\d{4})/.exec(text);
  return match ? `${match[3] ?? ''}-${match[1] ?? ''}-${match[2] ?? ''}` : null;
}

async function readIndex(directory: string): Promise<z.infer<typeof indexSchema>> {
  try {
    return indexSchema.parse(JSON.parse(await readFile(join(directory, 'index.json'), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

/** Downloads each state's rating-area page and the county adjacency file, one at a time. */
export async function fetchReference(
  directory: string,
  states: readonly string[],
  log: (message: string) => void,
): Promise<void> {
  await mkdir(directory, { recursive: true });
  const index = await readIndex(directory);
  const wanted = [
    { key: 'adjacency', file: 'county-adjacency.txt', url: adjacencyUrl },
    ...states.map((state) => ({
      key: state,
      file: `rating-areas-${state}.html`,
      url: ratingAreaUrl(state),
    })),
  ];
  for (const { key, file, url } of wanted) {
    if (index[key]) continue;
    const response = await fetch(url, { headers: { 'user-agent': userAgent } });
    if (!response.ok) throw new Error(`${url}: HTTP ${String(response.status)}`);
    const content = await response.text();
    await writeFileAtomically(join(directory, file), content);
    index[key] = {
      file,
      sourceUrl: url,
      bytes: Buffer.byteLength(content),
      sha256: sha256(content),
      retrievedAt: new Date().toISOString(),
      pageLastModified: key === 'adjacency' ? null : pageLastModified(content),
    };
    await writeFileAtomically(join(directory, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
    log(`${key}: ${String(index[key].bytes)} bytes, ${index[key].sha256}`);
  }
}

export interface Reference {
  neighbours: Map<string, Set<string>>;
  states: Map<string, RatingAreaMatch & { document: ReferenceDocument }>;
}

export async function readReference(directory: string): Promise<Reference> {
  const index = await readIndex(directory);
  const load = async (key: string) => {
    const document = index[key];
    if (!document) throw new Error(`${key} reference is missing; run data:reference`);
    const content = await readFile(join(directory, document.file), 'utf8');
    if (sha256(content) !== document.sha256) throw new Error(`${document.file} was changed`);
    return { document, content };
  };
  const { counties, neighbours } = parseAdjacency((await load('adjacency')).content);
  const states: Reference['states'] = new Map();
  for (const state of Object.keys(index)
    .filter((key) => key !== 'adjacency')
    .sort()) {
    const { document, content } = await load(state);
    const inState = [...counties.values()].filter((county) => county.state === state);
    states.set(state, { ...matchRatingAreas(parseRatingAreaPage(content), inState), document });
  }
  return { neighbours, states };
}

const ratingAreaFile = z.object({
  planYear: z.number().int(),
  state: z.string(),
  csv: z.string(),
  csvSha256: z.string(),
  source: documentSchema.omit({ file: true }),
  problems: z.array(z.string()),
});
export type RatingAreaFile = z.infer<typeof ratingAreaFile>;

const stem = (planYear: number, state: string) => `rating-areas-${String(planYear)}-${state}`;

/** Writes the county mapping that is committed with the slice definition. */
export async function writeRatingAreas(
  directory: string,
  planYear: number,
  state: string,
  reference: Reference,
): Promise<void> {
  const match = reference.states.get(state);
  if (!match) throw new Error(`No rating areas for ${state}`);
  const lines = match.rows.map(
    (row) => `${row.countyFips},${row.countyName},${String(row.ratingArea)}`,
  );
  const csv = `CountyFips,CountyName,RatingArea\n${lines.join('\n')}\n`;
  const {
    sourceUrl,
    bytes,
    sha256: hash,
    retrievedAt,
    pageLastModified: modified,
  } = match.document;
  const metadata: RatingAreaFile = {
    planYear,
    state,
    csv: `${stem(planYear, state)}.csv`,
    csvSha256: sha256(csv),
    source: { sourceUrl, bytes, sha256: hash, retrievedAt, pageLastModified: modified },
    problems: match.problems,
  };
  await writeFileAtomically(join(directory, metadata.csv), csv);
  await writeFileAtomically(
    join(directory, `${stem(planYear, state)}.json`),
    `${JSON.stringify(metadata, null, 2)}\n`,
  );
}

export async function readRatingAreaFile(
  directory: string,
  planYear: number,
  state: string,
): Promise<RatingAreaFile & { path: string; csvBytes: number }> {
  const metadata = ratingAreaFile.parse(
    JSON.parse(await readFile(join(directory, `${stem(planYear, state)}.json`), 'utf8')),
  );
  const path = join(directory, metadata.csv);
  const content = await readFile(path);
  if (sha256(content) !== metadata.csvSha256) {
    throw new Error(`${metadata.csv} does not match its recorded checksum`);
  }
  return { ...metadata, path, csvBytes: content.length };
}
