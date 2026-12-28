import type { Cadence } from '../parameters.ts';

/** A value that holds from a date until the next entry. Entries are in date order. */
export interface Dated<T> {
  readonly from: string;
  readonly value: T;
}

export interface Period {
  readonly planYearStartsOn: string;
  /** The first day of the month that a result is for. */
  readonly monthStartsOn: string;
}

/** When each input of the affordability tests and the class rules may change. */
export const inputCadence = {
  allowanceSchedule: 'PLAN_YEAR_LOCKED',
  classDefinitions: 'PLAN_YEAR_LOCKED',
  employerSize: 'PLAN_YEAR_LOCKED',
  exchangePlanData: 'PLAN_YEAR_LOCKED',
  officialLcspTable: 'PLAN_YEAR_LOCKED',
  povertyGuideline: 'PLAN_YEAR_LOCKED',
  requiredContributionPercentage: 'PLAN_YEAR_LOCKED',
  safeHarborAge: 'PLAN_YEAR_LOCKED',
  safeHarborLookBackMonth: 'PLAN_YEAR_LOCKED',
  employment: 'MONTHLY',
  rateOfPay: 'MONTHLY',
  residence: 'MONTHLY',
  worksite: 'MONTHLY',
  decision: 'EVENT_DRIVEN',
  dependents: 'EVENT_DRIVEN',
  householdIncome: 'EVENT_DRIVEN',
  namedPlan: 'EVENT_DRIVEN',
  w2Wages: 'EVENT_DRIVEN',
} as const satisfies Record<string, Cadence>;

export type InputName = keyof typeof inputCadence;

export const valueOn = <T>(history: readonly Dated<T>[], date: string): T | undefined =>
  history.findLast((entry) => entry.from <= date)?.value;

/**
 * Reads an input as its cadence allows. A locked input keeps the value of the first day of the plan
 * year. Any other input has the value of the first day of the month.
 */
export const resolveInput = <T>(
  name: InputName,
  history: readonly Dated<T>[],
  { planYearStartsOn, monthStartsOn }: Period,
): T | undefined =>
  valueOn(history, inputCadence[name] === 'PLAN_YEAR_LOCKED' ? planYearStartsOn : monthStartsOn);
