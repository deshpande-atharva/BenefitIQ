import type { CostSharingEntry } from './cost-sharing-rows.ts';
import { costSharingEntries, networks } from './cost-sharing-rows.ts';
import { readCsv, type Row } from './csv.ts';
import { statutoryMoopCents, type SourceName } from './sources.ts';
import { parseCents } from '@benefitiq/domain';

export type Counts = Record<string, number>;

export class Counter {
  readonly #counts = new Map<string, number>();

  add(key: string, amount = 1): void {
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + amount);
  }

  toJSON(): Counts {
    return Object.fromEntries(
      [...this.#counts].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }),
      ),
    );
  }
}

export interface Dictionary {
  sourceUrl: string;
  variables: string[];
}

export function compareColumns(header: readonly string[], dictionary: readonly string[]) {
  const byLowerCase = new Map(dictionary.map((name) => [name.toLowerCase(), name]));
  const present = new Set(header.map((name) => name.toLowerCase()));
  return {
    missing: dictionary.filter((name) => !present.has(name.toLowerCase())),
    extra: header.filter((name) => !byLowerCase.has(name.toLowerCase())),
    renamed: header.flatMap((name) => {
      const documented = byLowerCase.get(name.toLowerCase());
      return documented && documented !== name ? [{ documented, actual: name }] : [];
    }),
  };
}

export const normalizePattern = (text: string): string =>
  text === ''
    ? '(blank)'
    : text.replace(/\d[\d,]*(?:\.\d+)?/g, (number) => (/[1-9]/.test(number) ? 'N' : '0'));

export interface FileProfile {
  file: SourceName;
  rows: number;
  malformedRows: number;
  header: string[];
  columns: ReturnType<typeof compareColumns>;
  blank: Counts;
  notApplicable: Counts;
  detail: unknown;
}

interface Collector {
  add(row: Row): void;
  result(): unknown;
}

export interface ProfileContext {
  /** Variant IDs with a second in-network tier. */
  tiered: ReadonlySet<string>;
  medicalPlans: ReadonlySet<string>;
  slicePlans: ReadonlySet<string>;
}

const decimals = (value: string) =>
  /^\d+(?:\.(\d+))?$/.exec(value) === null
    ? 'not a decimal'
    : String(value.split('.')[1]?.length ?? 0);

function planAttributes(_context: ProfileContext, header: readonly string[]): Collector {
  const fields = [
    'StateCode',
    'MarketCoverage',
    'DentalOnlyPlan',
    'MetalLevel',
    'PlanType',
    'CSRVariationType',
    'DesignType',
    'MedicalDrugDeductiblesIntegrated',
    'MedicalDrugMaximumOutofPocketIntegrated',
    'MultipleInNetworkTiers',
    'IsHSAEligible',
  ];
  const variants = Object.fromEntries(fields.map((field) => [field, new Counter()]));
  const medical = Object.fromEntries(fields.map((field) => [field, new Counter()]));
  const populated = new Counter();
  const highMoop = new Counter();
  const scenario = new Counter();
  const sbc = new Counter();
  const plans = new Set<string>();
  const medicalPlans = new Set<string>();
  let medicalVariants = 0;
  return {
    add(row) {
      plans.add(row.get('StandardComponentId'));
      for (const field of fields) variants[field]?.add(row.get(field) || '(blank)');
      if (row.get('DentalOnlyPlan') !== 'No') return;
      medicalVariants += 1;
      medicalPlans.add(row.get('StandardComponentId'));
      for (const field of fields) medical[field]?.add(row.get(field) || '(blank)');
      sbc.add(row.get('URLForSummaryofBenefitsCoverage') === '' ? 'blank' : 'present');
      row.values.forEach((value, index) => {
        const column = header[index] ?? '';
        if (/^[MDT]EHB/.test(column)) {
          if (value === '') return;
          populated.add(`${column}: ${/not applicable/i.test(value) ? 'not applicable' : 'filed'}`);
        } else if (column.startsWith('SBCHaving') && value !== '') scenario.add(column);
      });
      const moop = parseCents(row.get('TEHBInnTier1IndividualMOOP'));
      if (moop.ok && moop.value > statutoryMoopCents.individual) {
        highMoop.add(`${row.get('MetalLevel')}: ${row.get('TEHBInnTier1IndividualMOOP')}`);
      }
    },
    result: () => ({
      plans: plans.size,
      medicalPlans: medicalPlans.size,
      medicalVariants,
      variants,
      medical,
      deductibleAndMoopFields: populated,
      moopAboveStatutoryLimit: highMoop,
      sbcUrl: sbc,
      sbcScenarioFields: scenario,
    }),
  };
}

const familyColumns = [
  'Couple',
  'PrimarySubscriberAndOneDependent',
  'PrimarySubscriberAndTwoDependents',
  'PrimarySubscriberAndThreeOrMoreDependents',
  'CoupleAndOneDependent',
  'CoupleAndTwoDependents',
  'CoupleAndThreeOrMoreDependents',
];

function rates({ medicalPlans }: ProfileContext): Collector {
  const ages = new Counter();
  const tobacco = new Counter();
  const tobaccoMedical = new Counter();
  const precision = new Counter();
  const tobaccoPrecision = new Counter();
  const familyRows = new Counter();
  const zero = new Counter();
  const effective = new Counter();
  const areas = new Map<string, Set<string>>();
  return {
    add(row) {
      const medical = medicalPlans.has(row.get('PlanId'));
      ages.add(row.get('Age'));
      tobacco.add(row.get('Tobacco'));
      if (medical) tobaccoMedical.add(row.get('Tobacco'));
      const rate = row.get('IndividualRate');
      precision.add(decimals(rate));
      if (!/[1-9]/.test(rate)) zero.add(medical ? 'individual medical' : 'other plans');
      if (row.get('IndividualTobaccoRate') !== '')
        tobaccoPrecision.add(decimals(row.get('IndividualTobaccoRate')));
      for (const column of familyColumns) if (row.get(column) !== '') familyRows.add(column);
      effective.add(
        `${row.get('RateEffectiveDate')} to ${row.get('RateExpirationDate') || '(blank)'}`,
      );
      const state = row.get('StateCode');
      areas.set(state, (areas.get(state) ?? new Set()).add(row.get('RatingAreaId')));
    },
    result: () => ({
      ages,
      tobacco,
      tobaccoMedical,
      decimalPlaces: precision,
      tobaccoDecimalPlaces: tobaccoPrecision,
      zeroRates: zero,
      familyTierColumns: familyRows,
      effectiveDates: effective,
      ratingAreas: Object.fromEntries(
        [...areas]
          .sort()
          .map(([state, set]) => [
            state,
            [...set].map((area) => Number(area.replace('Rating Area ', ''))).sort((a, b) => a - b),
          ]),
      ),
    }),
  };
}

export interface Pattern {
  network: string;
  pattern: string;
  outcome: string;
  count: number;
}

class PatternCounts {
  readonly #counts = new Map<string, Pattern>();

  add({ network, copay, coinsurance, result }: CostSharingEntry): void {
    const pattern = `${normalizePattern(copay)} | ${normalizePattern(coinsurance)}`;
    const outcome = result.status === 'supported' ? result.value.kind : result.reason;
    const key = [network, pattern, outcome].join('\n');
    const existing = this.#counts.get(key);
    if (existing) existing.count += 1;
    else this.#counts.set(key, { network, pattern, outcome, count: 1 });
  }

  toJSON(): Pattern[] {
    return [...this.#counts.values()].sort(
      (a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern),
    );
  }
}

const isSupported = (entry: CostSharingEntry) => entry.result.status === 'supported';

function benefits({ tiered, medicalPlans, slicePlans }: ProfileContext): Collector {
  const columns = networks.flatMap((network) => [network.copay, network.coinsurance]);
  const values = Object.fromEntries(columns.map((column) => [column, new Counter()]));
  const patterns = Object.fromEntries(columns.map((column) => [column, new Counter()]));
  const scopes = {
    all: new PatternCounts(),
    medical: new PatternCounts(),
    slice: new PatternCounts(),
  };
  const coverage = Object.fromEntries(Object.keys(scopes).map((scope) => [scope, new Counter()]));
  const pairs = new Counter();
  const flagColumns = [
    'IsCovered',
    'IsEHB',
    'QuantLimitOnSvc',
    'LimitUnit',
    'EHBVarReason',
    'IsExclFromInnMOOP',
    'IsExclFromOonMOOP',
  ];
  const flags = Object.fromEntries(flagColumns.map((column) => [column, new Counter()]));
  const text = new Counter();
  const uncovered = new Counter();
  return {
    add(row) {
      for (const column of columns) {
        const value = row.get(column);
        values[column]?.add(value);
        patterns[column]?.add(normalizePattern(value));
      }
      for (const column of flagColumns) flags[column]?.add(row.get(column) || '(blank)');
      for (const column of ['LimitQty', 'Exclusions', 'Explanation'])
        if (row.get(column) !== '') text.add(column);
      if (row.get('IsCovered') !== 'Covered') {
        uncovered.add(
          columns.every((column) => row.get(column) === '')
            ? 'blank cost sharing'
            : 'filed cost sharing',
        );
      }
      const plan = row.get('StandardComponentId');
      for (const entry of costSharingEntries(row, tiered.has(row.get('PlanId')))) {
        pairs.add(JSON.stringify([entry.network, entry.copay, entry.coinsurance]));
        const outcome = isSupported(entry) ? 'supported' : 'unsupported';
        for (const scope of [
          'all',
          ...(medicalPlans.has(plan) ? ['medical'] : []),
          ...(slicePlans.has(plan) ? ['slice'] : []),
        ] as const) {
          scopes[scope as keyof typeof scopes].add(entry);
          coverage[scope]?.add(outcome);
        }
      }
    },
    result: () => ({
      values,
      columnPatterns: patterns,
      pairPatterns: scopes,
      coverage,
      pairs,
      flags,
      textColumns: text,
      notCoveredRows: uncovered,
    }),
  };
}

function serviceAreas(): Collector {
  const counties = new Map<string, Set<string>>();
  const statewide = new Set<string>();
  const perState = new Counter();
  const partial = new Counter();
  let zipRows = 0;
  return {
    add(row) {
      const key = [
        row.get('IssuerId'),
        row.get('ServiceAreaId'),
        row.get('MarketCoverage'),
        row.get('DentalOnlyPlan'),
      ].join('/');
      if (row.get('CoverEntireState') === 'Yes') statewide.add(key);
      else counties.set(key, (counties.get(key) ?? new Set()).add(row.get('County')));
      perState.add(row.get('StateCode'));
      if (row.get('PartialCounty') === 'Yes') partial.add(row.get('StateCode'));
      if (row.get('ZipCodes') !== '') zipRows += 1;
    },
    result: () => {
      const sizes = [...counties.values()].map((set) => set.size).sort((a, b) => a - b);
      return {
        rowsByState: perState,
        statewideAreas: statewide.size,
        countyAreas: sizes.length,
        countiesPerArea: {
          min: sizes[0],
          median: sizes[Math.floor(sizes.length / 2)],
          max: sizes.at(-1),
        },
        partialCountyRows: partial,
        rowsWithZipCodes: zipRows,
      };
    },
  };
}

function businessRules(): Collector {
  const columns = [
    'MedicalDentalBoth',
    'MedicalDentalIndicator',
    'MaximumUnderageDependent',
    'DependentMaximumAgRule',
    'AgeDeterminationRule',
    'MinimumTobaccoFreeMonthsRule',
    'MarketCoverage',
    'DentalOnlyPlan',
  ];
  const counters = Object.fromEntries(columns.map((column) => [column, new Counter()]));
  const cohabitation = new Set<string>();
  return {
    add(row) {
      for (const column of columns) counters[column]?.add(row.get(column) || '(blank)');
      cohabitation.add(row.get('CohabitationRule'));
    },
    result: () => ({ ...counters, distinctCohabitationRules: cohabitation.size }),
  };
}

export async function profileFile(
  file: SourceName,
  path: string,
  dictionary: Dictionary,
  context: ProfileContext,
): Promise<FileProfile> {
  const header: string[] = [];
  const collector = { planAttributes, rates, benefits, serviceAreas, businessRules }[file](
    context,
    header,
  );
  const blank = new Counter();
  const notApplicable = new Counter();
  let rows = 0;
  let malformedRows = 0;
  for await (const batch of readCsv(path)) {
    if (header.length === 0) header.push(...batch.header);
    malformedRows += batch.malformed.length;
    rows += batch.rows.length;
    for (const row of batch.rows) {
      row.values.forEach((value, index) => {
        if (value === '') blank.add(header[index] ?? '');
        else if (/not applicable$/i.test(value)) notApplicable.add(header[index] ?? '');
      });
      collector.add(row);
    }
  }
  return {
    file,
    rows,
    malformedRows,
    header,
    columns: compareColumns(header, dictionary.variables),
    blank: blank.toJSON(),
    notApplicable: notApplicable.toJSON(),
    detail: collector.result(),
  };
}
