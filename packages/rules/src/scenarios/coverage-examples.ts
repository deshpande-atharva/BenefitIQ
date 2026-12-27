import { cents } from '../numeric.ts';
import type { Scenario } from '../types.ts';
import {
  havingABaby,
  managingDiabetes,
  simpleFracture,
  type ExampleRow,
} from './coverage-example-rows.ts';

const label = 'CMS coverage example';

interface Example {
  readonly id: string;
  readonly title: string;
  readonly guide: string;
  readonly pages: string;
  readonly rows: readonly ExampleRow[];
}

function coverageExample({ id, title, guide, pages, rows }: Example): Scenario {
  const reference = `CMS ${title} Guide (June 7, 2023), Table 2, pages ${pages}`;
  return {
    id,
    version: 1,
    title,
    label,
    source: `${reference}: https://www.cms.gov/files/document/${guide}. Self-only, in-network, one policy period.`,
    events: rows.map(([row, service, amount, encounterId], index) => ({
      id: `row-${String(row)}`,
      order: index + 1,
      service,
      // The guide does not state the length of the stay. Two days is an assumption, based on the
      // two days between delivery and the first medicines after it.
      units: service === 'MATERNITY_STAY' && row === 50 ? 2 : 1,
      allowedAmount: cents(amount),
      provenance: { kind: 'SOURCED', reference: `${reference}; workbook row ${String(row)}` },
      network: 'IN_TIER_1',
      ...(encounterId === undefined ? {} : { encounterId }),
    })),
  };
}

export const coverageExamples: readonly Scenario[] = [
  coverageExample({
    id: 'cms-having-a-baby',
    title: 'Having a Baby',
    guide: 'having-baby-guide-060723-pdf.pdf',
    pages: '3-7',
    rows: havingABaby,
  }),
  coverageExample({
    id: 'cms-managing-diabetes',
    title: 'Managing Type 2 Diabetes',
    guide: 'managing-type-2-diabetes-guide-060723-pdf.pdf',
    pages: '3-10',
    rows: managingDiabetes,
  }),
  coverageExample({
    id: 'cms-simple-fracture',
    title: 'Simple Fracture',
    guide: 'simple-fracture-guide-060723-pdf.pdf',
    pages: '3-5',
    rows: simpleFracture,
  }),
];
