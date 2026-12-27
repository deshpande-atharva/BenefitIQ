import type { Counts, FileProfile, Pattern } from './profile.ts';
import type { Reference } from './reference.ts';
import type { Candidate } from './select-slice.ts';
import { criteria } from './select-slice.ts';
import type { Slice } from './slice.ts';
import {
  planYear,
  sourceFiles,
  sourceNames,
  statutoryMoopCents,
  type SourceName,
} from './sources.ts';

export type StoredProfile = FileProfile & {
  run: { contentSha256: string; seconds: string; peakRssMiB: string };
};

const number = (value: number) => value.toLocaleString('en-US');
const percent = (part: number, whole: number) =>
  whole === 0 ? '-' : `${((100 * part) / whole).toFixed(2)}%`;
const cell = (value: string | number) =>
  (typeof value === 'number' ? number(value) : value).replaceAll('|', '\\|');

function table(headings: string[], rows: (string | number)[][]): string {
  return [headings, headings.map(() => '---'), ...rows]
    .map((row) => `| ${row.map(cell).join(' | ')} |`)
    .join('\n');
}

const total = (counts: Counts) => Object.values(counts).reduce((sum, count) => sum + count, 0);
const shares = (label: string, counts: Counts) =>
  table(
    [label, 'Rows', 'Share'],
    Object.entries(counts).map(([key, count]) => [key, count, percent(count, total(counts))]),
  );

const list = (items: readonly string[]) =>
  items.length === 0 ? 'none' : items.map((item) => `\`${item}\``).join(', ');

interface PlanDetail {
  plans: number;
  medicalPlans: number;
  medicalVariants: number;
  variants: Record<string, Counts>;
  medical: Record<string, Counts>;
  deductibleAndMoopFields: Counts;
  moopAboveStatutoryLimit: Counts;
  sbcUrl: Counts;
  sbcScenarioFields: Counts;
}
interface RateDetail {
  ages: Counts;
  tobacco: Counts;
  tobaccoMedical: Counts;
  decimalPlaces: Counts;
  tobaccoDecimalPlaces: Counts;
  zeroRates: Counts;
  familyTierColumns: Counts;
  effectiveDates: Counts;
  ratingAreas: Record<string, number[]>;
}
interface BenefitDetail {
  values: Record<string, Counts>;
  columnPatterns: Record<string, Counts>;
  pairPatterns: Record<'all' | 'medical' | 'slice', Pattern[]>;
  coverage: Record<'all' | 'medical' | 'slice', Counts>;
  flags: Record<string, Counts>;
  textColumns: Counts;
  notCoveredRows: Counts;
}
interface AreaDetail {
  rowsByState: Counts;
  statewideAreas: number;
  countyAreas: number;
  countiesPerArea: { min: number; median: number; max: number };
  partialCountyRows: Counts;
  rowsWithZipCodes: number;
}

const scopeNames = { all: 'All plans', medical: 'Individual medical', slice: 'Slice' } as const;

function patternTable(patterns: Pattern[]): string {
  const all = patterns.reduce((sum, { count }) => sum + count, 0);
  let running = 0;
  return table(
    ['Network', 'Copay', 'Coinsurance', 'Outcome', 'Entries', 'Cumulative'],
    patterns.map(({ network, pattern, outcome, count }) => {
      running += count;
      const [copay = '', coinsurance = ''] = pattern.split(' | ');
      return [network, copay, coinsurance, outcome, count, percent(running, all)];
    }),
  );
}

export function renderSelection(candidates: Candidate[]): string {
  const names = Object.entries(criteria).map(([key, text]) => `- \`${key}\`: ${text}`);
  return `${names.join('\n')}\n\n${table(
    [
      'State',
      'Met',
      'Missed',
      'Issuers',
      'Plans',
      'Metal levels',
      'Full CSR silver',
      'HSA',
      'Unsupported',
      'Rating areas',
      'SBC URL',
      'Counties',
    ],
    candidates.map((c) => [
      c.state,
      `${String(c.met.length)}/7`,
      c.missed.join(', ') || '-',
      c.issuers,
      c.plans,
      c.metals.join(', '),
      c.csrPlans,
      c.hsaPlans,
      c.unsupportedPlans,
      c.ratingAreas.join(', '),
      `${(c.sbcShare * 100).toFixed(1)}%`,
      c.counties.join(', '),
    ]),
  )}`;
}

export function renderReport(input: {
  profiles: Record<SourceName, StoredProfile>;
  reference: Reference;
  candidates: Candidate[];
  slice: Slice;
}): string {
  const { profiles, reference, candidates, slice } = input;
  const plan = profiles.planAttributes.detail as PlanDetail;
  const rate = profiles.rates.detail as RateDetail;
  const benefit = profiles.benefits.detail as BenefitDetail;
  const area = profiles.serviceAreas.detail as AreaDetail;
  const rules = profiles.businessRules.detail as Record<string, Counts>;
  const sliceCounties =
    reference.states
      .get(slice.state)
      ?.rows.filter((row) => slice.counties.includes(row.countyFips)) ?? [];

  const limitFields = new Map<string, { filed: number; notApplicable: number }>();
  for (const [key, count] of Object.entries(plan.deductibleAndMoopFields)) {
    const [column = '', kind] = key.split(': ');
    const entry = limitFields.get(column) ?? { filed: 0, notApplicable: 0 };
    if (kind === 'filed') entry.filed = count;
    else entry.notApplicable = count;
    limitFields.set(column, entry);
  }

  const sections = [
    `# PY${String(planYear)} Exchange PUF profile

Aggregate statistics about the public CMS files listed in [manifest-${String(planYear)}.json](manifest-${String(planYear)}.json).
\`pnpm data:report\` writes this file from the output of \`pnpm data:profile\`. These statistics are BenefitIQ's, not CMS's.
Source terms are in [DATA_SOURCES.md](../DATA_SOURCES.md).`,
    `## Files

${table(
  ['File', 'Rows', 'Malformed rows', 'Columns', 'Peak RSS (MiB)', 'Seconds'],
  sourceNames.map((name) => {
    const { rows, malformedRows, header, run } = profiles[name];
    return [sourceFiles[name].csv, rows, malformedRows, header.length, run.peakRssMiB, run.seconds];
  }),
)}

Peak memory and time are for the process at the moment the file finished. Files profiled in one run share a process.`,
    `## Columns compared with the PY${String(planYear)} data dictionaries

${sourceNames
  .map((name) => {
    const { missing, extra, renamed } = profiles[name].columns;
    return `**${sourceFiles[name].label}.** Documented but absent: ${list(missing)}. Present but undocumented: ${list(extra)}. Different capitalization: ${list(renamed.map(({ documented, actual }) => `${documented} -> ${actual}`))}.`;
  })
  .join('\n\n')}`,
    `## Blank and "Not Applicable" values

Every column with at least one such value, except the deductible and out-of-pocket columns, which are covered below.

${sourceNames
  .map((name) => {
    const { header, blank, notApplicable, rows } = profiles[name];
    const listed = header.filter(
      (column) => !/^[MDT]EHB/.test(column) && (blank[column] ?? notApplicable[column]),
    );
    return `### ${sourceFiles[name].label}\n\n${table(
      ['Column', 'Blank', 'Not Applicable'],
      listed.map((column) => [
        column,
        percent(blank[column] ?? 0, rows),
        percent(notApplicable[column] ?? 0, rows),
      ]),
    )}`;
  })
  .join('\n\n')}`,
    `## Plan Attributes

${number(plan.plans)} plans, of which ${number(plan.medicalPlans)} are medical (not dental-only). The medical plans have ${number(plan.medicalVariants)} variant rows.

${['StateCode', 'MarketCoverage', 'DentalOnlyPlan', 'MetalLevel', 'PlanType', 'CSRVariationType'].map((column) => `### ${column}\n\n${shares(column, plan.variants[column] ?? {})}`).join('\n\n')}

### Medical variants

${['MedicalDrugDeductiblesIntegrated', 'MedicalDrugMaximumOutofPocketIntegrated', 'MultipleInNetworkTiers', 'IsHSAEligible', 'DesignType'].map((column) => shares(column, plan.medical[column] ?? {})).join('\n\n')}

### Summary of Benefits and Coverage

${shares('SBC URL', plan.sbcUrl)}

The ${String(Object.keys(plan.sbcScenarioFields).length)} SBC coverage-example columns are filled in on between ${number(Math.min(...Object.values(plan.sbcScenarioFields)))} and ${number(Math.max(...Object.values(plan.sbcScenarioFields)))} of the ${number(plan.medicalVariants)} medical variants.

### Filed in-network individual out-of-pocket maximum above $${number(Number(statutoryMoopCents.individual) / 100)}

${Object.keys(plan.moopAboveStatutoryLimit).length === 0 ? 'No medical variant files a higher amount.' : shares('Metal level and amount', plan.moopAboveStatutoryLimit)}

### Deductible and out-of-pocket columns, medical variants

\`M\`, \`D\` and \`T\` mean medical, drug and combined. Columns that no medical variant fills in are left out.

${table(
  ['Column', 'Amount filed', 'Not applicable', 'Blank'],
  [...limitFields]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([column, { filed, notApplicable }]) => [
      column,
      filed,
      notApplicable,
      plan.medicalVariants - filed - notApplicable,
    ]),
)}`,
    `## Rate

Age values (${String(Object.keys(rate.ages).length)}): ${Object.keys(rate.ages).join(', ')}.

${shares('Tobacco, all plans', rate.tobacco)}

${shares('Tobacco, individual medical plans', rate.tobaccoMedical)}

${shares('Decimal places in IndividualRate', rate.decimalPlaces)}

${shares('Decimal places in IndividualTobaccoRate', rate.tobaccoDecimalPlaces)}

${shares('Rates of zero', rate.zeroRates)}

${shares('Effective dates', rate.effectiveDates)}

Family-tier columns are filled in on ${number(Math.max(0, ...Object.values(rate.familyTierColumns)))} rows. Rows with the age value "Family Option" number ${number(rate.ages['Family Option'] ?? 0)}.

### Rating areas

CMS's state pages compared with the areas used in the Rate PUF. Problems are counties or ZIP prefixes that could not be matched to Census counties; they are reported, not corrected.

${table(
  ['State', 'Areas in Rate PUF', 'Areas on CMS page', 'Areas agree', 'Counties mapped', 'Problems'],
  Object.entries(rate.ratingAreas).map(([state, inRates]) => {
    const match = reference.states.get(state);
    const mapped = [...new Set(match?.rows.map((row) => row.ratingArea))].sort((a, b) => a - b);
    return [
      state,
      inRates.length,
      mapped.length,
      mapped.join() === inRates.join() ? 'yes' : 'no',
      match?.rows.length ?? 0,
      match?.problems.length ?? 0,
    ];
  }),
)}`,
    `## Benefits and Cost Sharing

An entry is one covered benefit in one network. Tier 2 counts only for plans with a second in-network tier. Benefits that are not covered: ${Object.entries(
      benefit.notCoveredRows,
    )
      .map(([kind, count]) => `${number(count)} rows with ${kind}`)
      .join(', ')}.

### Grammar coverage

${table(
  ['Scope', 'Entries', 'Supported', 'Unsupported', 'Coverage'],
  (['all', 'medical', 'slice'] as const).map((scope) => {
    const { supported = 0, unsupported = 0 } = benefit.coverage[scope];
    return [
      scopeNames[scope],
      supported + unsupported,
      supported,
      unsupported,
      percent(supported, supported + unsupported),
    ];
  }),
)}

### Patterns in each column

\`N\` stands for any number above zero and \`0\` for zero.

${Object.entries(benefit.columnPatterns)
  .map(
    ([column, counts]) =>
      `#### ${column}\n\n${number(Object.keys(benefit.values[column] ?? {}).length)} distinct values.\n\n${shares('Pattern', counts)}`,
  )
  .join('\n\n')}

### Copay and coinsurance pairs, all plans

${patternTable(benefit.pairPatterns.all)}

### Copay and coinsurance pairs, slice

${patternTable(benefit.pairPatterns.slice)}

### Coverage, limit and exclusion columns

${Object.entries(benefit.flags)
  .map(([column, counts]) => shares(column, counts))
  .join('\n\n')}

Free-text and quantity columns with a value: ${Object.entries(benefit.textColumns)
      .map(([column, count]) => `\`${column}\` ${number(count)}`)
      .join(', ')}.`,
    `## Service Area

${number(area.statewideAreas)} service areas cover a whole state and ${number(area.countyAreas)} list counties. An area here is one combination of issuer, area, market and dental flag. County lists have ${number(area.countiesPerArea.min)} to ${number(area.countiesPerArea.max)} counties, with a median of ${number(area.countiesPerArea.median)}.

${number(total(area.partialCountyRows))} rows are for part of a county (${Object.entries(
      area.partialCountyRows,
    )
      .map(([state, count]) => `${state} ${String(count)}`)
      .join(', ')}), and ${number(area.rowsWithZipCodes)} rows list ZIP codes.

${shares('State', area.rowsByState)}`,
    `## Business Rules

${Object.entries(rules)
  .filter(([, counts]) => typeof counts === 'object')
  .map(([column, counts]) => shares(column, counts))
  .join('\n\n')}`,
    `## Slice selection

Each row is the best group of 2 to 4 adjacent counties in a state. Groups are ordered by criteria met, then by number of issuers, number of rating areas, fewest counties and lowest county codes.

${renderSelection(candidates)}

Chosen: ${slice.state}, ${sliceCounties.map((row) => `${row.countyName} (${row.countyFips}, rating area ${String(row.ratingArea)})`).join(', ')}.`,
  ];
  return `${sections.join('\n\n')}\n`;
}
