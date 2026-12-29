import type { PolicyVersion } from '@benefitiq/database/runtime';
import { parseDate, type Problem } from '@benefitiq/rules';
import { GraphQLError } from 'graphql';
import type { Loaders } from './loaders.ts';

export const badInput = (problems: readonly Problem[]) =>
  new GraphQLError(problems.map(({ path, message }) => `${path} ${message}`).join('; '), {
    extensions: { code: 'BAD_USER_INPUT' },
  });

/** Reads the first day of a month and gives its calendar year. */
export function yearOfMonth(month: string, path = 'month'): number {
  const date = parseDate(month);
  if (date?.day !== 1)
    throw badInput([{ path, message: 'must be the first day of a month, written YYYY-MM-01' }]);
  return date.year;
}

export function checkPlanYear(planYear: number): number {
  if (planYear < 2000 || planYear > 2100)
    throw badInput([{ path: 'planYear', message: 'must be a year from 2000 to 2100' }]);
  return planYear;
}

/** The published terms whose plan year contains the month. */
export async function policyFor(loaders: Loaders, month: string): Promise<PolicyVersion | null> {
  const year = yearOfMonth(month);
  for (const startYear of [year, year - 1]) {
    const policy = await loaders.policies.load(startYear);
    const start = policy?.terms.planYearStartsOn ?? '';
    const next = `${String(startYear + 1)}${start.slice(4)}`;
    if (policy && start <= month && month < next) return policy;
  }
  return null;
}

export const stampOf = ({ version, planYearType, terms, publishedAt }: PolicyVersion) => ({
  version,
  planYearType,
  planYearStartsOn: terms.planYearStartsOn,
  publishedAt: publishedAt ?? '',
});
