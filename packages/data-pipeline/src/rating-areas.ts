export interface RatingAreaRow {
  countyFips: string;
  countyName: string;
  ratingArea: number;
}

export interface County {
  fips: string;
  name: string;
  state: string;
}

const decode = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;|’/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Reads the county table on a CMS state rating-area page. */
export function parseRatingAreaPage(
  html: string,
): { ratingArea: number; county: string; zip3: string }[] {
  const rows: { ratingArea: number; county: string; zip3: string }[] = [];
  for (const [, body = ''] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...body.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) =>
      decode(m[1] ?? ''),
    );
    const match = /^Rating Area (\d+)$/i.exec(cells[0] ?? '');
    if (match)
      rows.push({ ratingArea: Number(match[1]), county: cells[1] ?? '', zip3: cells[2] ?? '' });
  }
  return rows;
}

/** Parses the Census county adjacency file into counties and their neighbours. */
export function parseAdjacency(text: string): {
  counties: Map<string, County>;
  neighbours: Map<string, Set<string>>;
} {
  const counties = new Map<string, County>();
  const neighbours = new Map<string, Set<string>>();
  for (const line of text.split(/\r?\n/).slice(1)) {
    const [name = '', fips = '', , neighbour = ''] = line.split('|');
    if (!/^\d{5}$/.test(fips)) continue;
    const comma = name.lastIndexOf(', ');
    counties.set(fips, { fips, name: name.slice(0, comma), state: name.slice(comma + 2) });
    if (/^\d{5}$/.test(neighbour) && neighbour !== fips) {
      neighbours.set(fips, (neighbours.get(fips) ?? new Set()).add(neighbour));
    }
  }
  return { counties, neighbours };
}

const suffix = / (county|parish|borough|census area|municipality|city and borough)$/;

export const normalizeCountyName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ city and borough$/, '')
    .replace(suffix, '')
    .replace(/\bsaint\b/g, 'st')
    .replace(/\bsainte\b/g, 'ste')
    .replace(/[^a-z]/g, '');

export interface RatingAreaMatch {
  rows: RatingAreaRow[];
  /** Differences are reported as found; nothing is guessed or patched. */
  problems: string[];
}

export function matchRatingAreas(
  page: ReturnType<typeof parseRatingAreaPage>,
  counties: Iterable<County>,
): RatingAreaMatch {
  const byName = new Map<string, County[]>();
  for (const county of counties) {
    const key = normalizeCountyName(county.name);
    byName.set(key, [...(byName.get(key) ?? []), county]);
  }
  const problems: string[] = [];
  const assigned = new Map<string, RatingAreaRow>();
  for (const { ratingArea, county, zip3 } of page) {
    if (county === '') {
      problems.push(
        `Rating Area ${String(ratingArea)} is defined by ZIP prefix ${zip3}, not by county`,
      );
      continue;
    }
    const found = byName.get(normalizeCountyName(county)) ?? [];
    const [match] = found;
    if (!match || found.length > 1) {
      problems.push(
        `${county}: ${match ? 'matches several Census counties' : 'no Census county matches'}`,
      );
      continue;
    }
    const existing = assigned.get(match.fips);
    if (existing && existing.ratingArea !== ratingArea) {
      problems.push(
        `${county} is listed in Rating Areas ${String(existing.ratingArea)} and ${String(ratingArea)}`,
      );
      continue;
    }
    assigned.set(match.fips, { countyFips: match.fips, countyName: match.name, ratingArea });
  }
  for (const list of byName.values()) {
    for (const county of list) {
      if (!assigned.has(county.fips))
        problems.push(`${county.name} (${county.fips}) has no rating area`);
    }
  }
  return {
    rows: [...assigned.values()].sort((a, b) => a.countyFips.localeCompare(b.countyFips)),
    problems,
  };
}
