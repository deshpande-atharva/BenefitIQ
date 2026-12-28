import { rational, type Rational } from '@benefitiq/domain';
import { formatDate, lastDayOfMonth, parseDate, type CalendarDate } from '../dates.ts';
import { cents, round, type Cents, type RoundingRule } from '../numeric.ts';
import { parameters, type Parameter } from '../parameters.ts';
import type { Gap, Problem, ReasonCode } from '../types.ts';
import type { LcspSource } from './lcsp.ts';

export interface PercentageStamp {
  readonly parameterId: string;
  /** An exact fraction. */
  readonly value: string;
  readonly source: string;
}

export interface LocationStamp<Basis extends string> {
  readonly basis: Basis;
  readonly countyFips: string;
  readonly zipCode: string | null;
  /** Null when no premium was found for the location. */
  readonly ratingArea: number | null;
}

export interface AgeStamp<Basis extends string> {
  readonly basis: Basis;
  readonly on: string;
  readonly age: number;
}

/** What each of the two affordability determinations records about its inputs. */
export interface DeterminationStamp {
  readonly engineVersion: string;
  readonly parameterVersion: string;
  readonly planYearStartsOn: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string;
  /** Null when no premium was found. The reason is then in the outcome. */
  readonly lcsp: LcspSource | null;
  /** Null when no percentage is loaded for the plan year. */
  readonly percentage: PercentageStamp | null;
}

export const gap = (
  component: string,
  reason: ReasonCode,
  state: Gap['state'] = 'UNKNOWN',
): Gap => ({
  component,
  state,
  reason,
});

/** The percentage goes by the calendar year in which the plan year begins. */
export function requiredContributionPercentage(
  planYearStart: CalendarDate,
): { rate: Rational; stamp: PercentageStamp } | null {
  const id = `required-contribution-${String(planYearStart.year)}`;
  const entry = parameters.find((item) => item.id === id && item.supersededBy === null);
  if (entry?.value.unit !== 'RATE') return null;
  const { rate } = entry.value;
  return {
    rate,
    stamp: {
      parameterId: id,
      value: `${String(rate.numerator)}/${String(rate.denominator)}`,
      source: sourceOf(entry),
    },
  };
}

export const sourceOf = ({ source, sourceUrl }: Parameter): string => `${source}, ${sourceUrl}`;

/** Only shown. The tests compare exact fractions and never this amount. */
export const highestPassingRounding: RoundingRule = {
  id: 'HIGHEST_PASSING_CONTRIBUTION',
  mode: 'FLOOR',
  unit: 1n,
  source: 'The largest whole number of cents that does not exceed the exact limit',
};

export const highestPassing = (limit: Rational): Cents =>
  cents(round(limit, highestPassingRounding.mode, highestPassingRounding.unit));

/** A monthly amount times the percentage, exactly. */
export const limitOf = (monthly: Rational, percentage: Rational): Rational =>
  rational(monthly.numerator * percentage.numerator, monthly.denominator * percentage.denominator);

export interface MonthInput {
  /** The first day of a month. */
  readonly planYearStartsOn: string;
  /** The first day of a month in the twelve months of the plan year. */
  readonly monthStartsOn: string;
}

export interface ReadMonth {
  readonly start: CalendarDate;
  readonly month: CalendarDate;
  readonly effectiveTo: string;
}

export function readMonth({ planYearStartsOn, monthStartsOn }: MonthInput): ReadMonth | Problem[] {
  const start = parseDate(planYearStartsOn);
  if (start?.day !== 1)
    return [{ path: 'planYearStartsOn', message: 'must be the first day of a month' }];
  const month = parseDate(monthStartsOn);
  if (month?.day !== 1)
    return [{ path: 'monthStartsOn', message: 'must be the first day of a month' }];
  const offset = (month.year - start.year) * 12 + month.month - start.month;
  if (offset < 0 || offset > 11)
    return [{ path: 'monthStartsOn', message: 'is outside the plan year' }];
  return { start, month, effectiveTo: formatDate(lastDayOfMonth(month)) };
}

/** Ten million dollars. A larger wage or allowance is an input error. */
const largestInput = 1_000_000_000n;

export const amountProblems = (amounts: Readonly<Record<string, bigint>>): Problem[] =>
  Object.entries(amounts)
    .filter(([, amount]) => typeof amount !== 'bigint' || amount < 0n || amount > largestInput)
    .map(([path]) => ({ path, message: 'is out of range' }));
