import { formatDate, monthsAfter, type CalendarDate } from '../dates.ts';
import { variantKind } from '../eligibility.ts';
import type { Cents } from '../numeric.ts';
import { ageBandFor, ageBands } from '../premium.ts';
import type { PlanRate, PlanSnapshot, ReasonCode } from '../types.ts';

/** `OTHER` covers the ZIP codes of a county that have no row of their own. */
export type ZipScope = 'ALL' | 'OTHER' | 'ONE';

export interface OfficialLcspRow {
  readonly countyFips: string;
  readonly zipScope: ZipScope;
  /** Only for the scope `ONE`. */
  readonly zipCode: string | null;
  readonly ratingArea: number;
  readonly planId: string;
  /** In the order of `ageBands`. */
  readonly monthly: readonly Cents[];
}

/** One version of the look-up table that CMS publishes for employers. */
export interface OfficialLcspTable {
  readonly versionId: string;
  readonly planYear: number;
  readonly ratesAsOf: string;
  readonly publishedOn: string;
  readonly contentSha256: string;
  readonly rows: readonly OfficialLcspRow[];
}

export type LcspSource =
  | {
      readonly kind: 'OFFICIAL_EMPLOYER_TABLE';
      readonly label: 'CMS employer lowest-cost silver plan look-up table';
      readonly tableVersionId: string;
      readonly planYear: number;
      readonly ratesAsOf: string;
      readonly publishedOn: string;
      readonly contentSha256: string;
      readonly planId: string;
    }
  | {
      readonly kind: 'DERIVED_FROM_PLAN_DATA';
      readonly label: 'derived from Exchange PUFs';
      readonly datasetVersionId: string;
      readonly planYear: number;
      readonly planId: string;
    };

export type LcspResult =
  | {
      readonly state: 'KNOWN';
      readonly monthly: Cents;
      readonly ratingArea: number;
      readonly source: LcspSource;
    }
  | { readonly state: 'UNKNOWN'; readonly reason: ReasonCode };

export interface Location {
  readonly countyFips: string;
  readonly zipCode: string | null;
}

const unknown = (reason: ReasonCode): LcspResult => ({ state: 'UNKNOWN', reason });

/**
 * Reads the official premium. Of the tables for the year, it takes the latest one published by the
 * cutoff, so a table that CMS corrects later does not change a result.
 */
export function officialLcsp(
  tables: readonly OfficialLcspTable[],
  planYear: number,
  publishedBy: string,
  { countyFips, zipCode }: Location,
  age: number,
): LcspResult {
  const table = tables
    .filter((item) => item.planYear === planYear && item.publishedOn <= publishedBy)
    .reduce<OfficialLcspTable | undefined>(
      (latest, item) => (latest && latest.publishedOn > item.publishedOn ? latest : item),
      undefined,
    );
  if (!table) return unknown('LCSP_TABLE_NOT_LOADED');
  const rows = table.rows.filter((row) => row.countyFips === countyFips);
  const whole = rows.find((row) => row.zipScope === 'ALL');
  if (rows.length > 0 && !whole && zipCode === null) return unknown('LCSP_ZIP_CODE_NEEDED');
  const row =
    whole ??
    rows.find((item) => item.zipCode === zipCode && item.zipScope === 'ONE') ??
    rows.find((item) => item.zipScope === 'OTHER');
  const monthly = row?.monthly[ageBands.indexOf(ageBandFor(age))];
  if (!row || monthly === undefined) return unknown('LCSP_LOCATION_NOT_IN_TABLE');
  return {
    state: 'KNOWN',
    monthly,
    ratingArea: row.ratingArea,
    source: {
      kind: 'OFFICIAL_EMPLOYER_TABLE',
      label: 'CMS employer lowest-cost silver plan look-up table',
      tableVersionId: table.versionId,
      planYear: table.planYear,
      ratesAsOf: table.ratesAsOf,
      publishedOn: table.publishedOn,
      contentSha256: table.contentSha256,
      planId: row.planId,
    },
  };
}

/** The table year and the month whose premium the look-back rule uses for a whole plan year. */
export function lookBackMonth(planYearStart: CalendarDate): CalendarDate {
  const calendarYear = planYearStart.month === 1;
  return { year: planYearStart.year - (calendarYear ? 1 : 0), month: 1, day: 1 };
}

/**
 * Finds the lowest premium of a standard Exchange silver plan in the snapshot's county, for one
 * person who does not use tobacco. A plan sold in only part of the county leaves the answer open
 * when it could be the cheapest one.
 */
export function derivedLcsp(
  snapshot: PlanSnapshot,
  age: number,
  monthStartsOn: string,
): LcspResult {
  const band = ageBandFor(age);
  let lowest: { planId: string; monthly: Cents } | undefined;
  const partial: Cents[] = [];
  let found = false;
  for (const variant of snapshot.variants) {
    if (variant.metalLevel !== 'Silver' || variantKind(variant) !== 'STANDARD_ON_EXCHANGE')
      continue;
    found = true;
    const inEffect = (rate: PlanRate) =>
      rate.effectiveOn <= monthStartsOn && rate.expiresOn >= monthStartsOn;
    const rate = variant.rates.find(
      (item) => item.ageBand === band && !item.tobacco && inEffect(item),
    );
    if (!rate) return unknown('RATE_NOT_FILED');
    if (variant.partialCounty) partial.push(rate.cents);
    else if (
      !lowest ||
      rate.cents < lowest.monthly ||
      (rate.cents === lowest.monthly && variant.planId < lowest.planId)
    )
      lowest = { planId: variant.planId, monthly: rate.cents };
  }
  if (!found) return unknown('NO_SILVER_PLAN');
  const { monthly, planId } = lowest ?? {};
  if (monthly === undefined || planId === undefined || partial.some((amount) => amount < monthly))
    return unknown('PARTIAL_COUNTY');
  return {
    state: 'KNOWN',
    monthly,
    ratingArea: snapshot.ratingArea,
    source: {
      kind: 'DERIVED_FROM_PLAN_DATA',
      label: 'derived from Exchange PUFs',
      datasetVersionId: snapshot.datasetVersionId,
      planYear: snapshot.planYear,
      planId,
    },
  };
}

/** The first day of the second calendar month after the month in which a new worksite began. */
export const worksiteChangeAppliesOn = (start: CalendarDate): string =>
  formatDate(monthsAfter(start, 2));
