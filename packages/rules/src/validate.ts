import { ageOn, parseDate } from './dates.ts';
import type { CareEvent, Household, Problem } from './types.ts';

const largestMemberCount = 20;
const largestAge = 130;
const largestUnits = 366;
const largestEventCount = 2_000;
/** Ten million dollars for one event. */
const largestEventAmount = 1_000_000_000n;

const isCents = (value: unknown, largest: bigint) =>
  typeof value === 'bigint' && value >= 0n && value <= largest;

function duplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

/** Input comes from files and later from requests, so nothing about its content is trusted. */
export function validateHousehold(household: Household, planYear: number): Problem[] {
  const problems: Problem[] = [];
  const report = (path: string, message: string) => problems.push({ path, message });
  const { members, coverageEffectiveOn, monthlyContribution } = household;
  const effective = parseDate(coverageEffectiveOn);
  if (!effective) report('coverageEffectiveOn', 'must be a real date written YYYY-MM-DD');
  else if (effective.year !== planYear || effective.day !== 1)
    report('coverageEffectiveOn', 'must be the first day of a month in the plan year');
  if (monthlyContribution !== undefined && !isCents(monthlyContribution, largestEventAmount))
    report('monthlyContribution', 'is out of range');
  if (members.length < 1 || members.length > largestMemberCount)
    report('members', `must list 1 to ${String(largestMemberCount)} people`);
  if (duplicates(members.map((member) => member.id))) report('members', 'must have unique ids');
  if (members.some((member) => member.id === '' || member.id === 'FAMILY'))
    report('members', 'cannot use an empty id or FAMILY');
  if (members.filter((member) => member.relationship === 'SELF').length !== 1)
    report('members', 'must have exactly one policyholder');
  if (members.filter((member) => member.relationship === 'SPOUSE').length > 1)
    report('members', 'can have only one spouse');
  members.forEach((member, index) => {
    const birth = parseDate(member.dateOfBirth);
    const path = `members.${String(index)}.dateOfBirth`;
    if (!birth) report(path, 'must be a real date written YYYY-MM-DD');
    else if (effective) {
      const age = ageOn(birth, effective);
      if (age < 0 || age > largestAge) report(path, 'gives an impossible age');
    }
  });
  return problems;
}

export function validateEvents(events: readonly CareEvent[], household: Household): Problem[] {
  const problems: Problem[] = [];
  if (events.length > largestEventCount)
    return [{ path: 'events', message: `cannot exceed ${String(largestEventCount)}` }];
  if (duplicates(events.map((event) => event.id)))
    problems.push({ path: 'events', message: 'must have unique ids' });
  const members = new Set(household.members.map((member) => member.id));
  events.forEach((event, index) => {
    const report = (field: string, message: string) =>
      problems.push({ path: `events.${String(index)}.${field}`, message });
    if (!members.has(event.memberId)) report('memberId', 'is not in the household');
    if (!Number.isSafeInteger(event.order)) report('order', 'must be an integer');
    if (!Number.isInteger(event.units) || event.units < 1 || event.units > largestUnits)
      report('units', `must be an integer from 1 to ${String(largestUnits)}`);
    if (!isCents(event.allowedAmount, largestEventAmount))
      report('allowedAmount', 'is out of range');
  });
  return problems;
}
