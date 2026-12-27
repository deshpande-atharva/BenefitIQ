import { expect, it } from 'vitest';
import {
  matchRatingAreas,
  normalizeCountyName,
  parseAdjacency,
  parseRatingAreaPage,
} from '../../src/rating-areas.ts';

const row = (...cells: string[]) =>
  `<tr>${cells.map((cell) => `<td><p>${cell}</p></td>`).join('')}</tr>`;
const county = (fips: string, name: string) => ({ fips, name, state: 'ZZ' });

it('reads the county table and ignores its header', () => {
  const html = `<table>${row('Rating Area ID', 'County Name', '3-Digit ZIP')}${row('Rating Area 12', 'Prince George&rsquo;s', '')}</table>`;
  expect(parseRatingAreaPage(html)).toEqual([
    { ratingArea: 12, county: "Prince George's", zip3: '' },
  ]);
});

it.each([
  ['St. Croix County', 'Saint Croix'],
  ['DeKalb County', 'De Kalb'],
  ['Doña Ana County', 'Dona Ana'],
  ['LaSalle Parish', 'La Salle'],
])('matches %s with %s', (a, b) => {
  expect(normalizeCountyName(a)).toBe(normalizeCountyName(b));
});

it('maps counties and reports every difference without patching it', () => {
  const page = [
    { ratingArea: 1, county: 'Adams', zip3: '' },
    { ratingArea: 2, county: 'Adams', zip3: '' },
    { ratingArea: 2, county: 'Misspeled', zip3: '' },
    { ratingArea: 3, county: '', zip3: '995' },
  ];
  const { rows, problems } = matchRatingAreas(page, [
    county('99001', 'Adams County'),
    county('99003', 'Misspelled County'),
  ]);
  expect(rows).toEqual([{ countyFips: '99001', countyName: 'Adams County', ratingArea: 1 }]);
  expect(problems).toEqual([
    'Adams is listed in Rating Areas 1 and 2',
    'Misspeled: no Census county matches',
    'Rating Area 3 is defined by ZIP prefix 995, not by county',
    'Misspelled County (99003) has no rating area',
  ]);
});

it('reads counties and neighbours, leaving out a county as its own neighbour', () => {
  const { counties, neighbours } = parseAdjacency(
    'County Name|County GEOID|Neighbor Name|Neighbor GEOID|Length\nAdams County, ZZ|99001|Adams County, ZZ|99001|0\nAdams County, ZZ|99001|Bay County, ZZ|99003|5\n',
  );
  expect(counties.get('99001')).toEqual(county('99001', 'Adams County'));
  expect(neighbours.get('99001')).toEqual(new Set(['99003']));
});
