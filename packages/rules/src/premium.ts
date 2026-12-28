import type { AssumptionId } from './assumptions.ts';
import { ageOn, parseDate } from './dates.ts';
import { add, allocate, least, subtract, times, zero, type Cents } from './numeric.ts';
import { parameter } from './parameters.ts';
import type { Gap, Household, Member, PlanVariant, ReasonCode } from './types.ts';

export type CountedReason =
  | 'ADULT'
  | 'POLICYHOLDER_OR_SPOUSE_UNDER_21'
  | 'ONE_OF_THREE_OLDEST_CHILDREN_UNDER_21'
  | 'BEYOND_THREE_OLDEST_CHILDREN_UNDER_21';

export type RateReason =
  'NO_TOBACCO_USE' | 'TOBACCO_RATE' | 'BELOW_LEGAL_TOBACCO_AGE' | 'PLAN_HAS_NO_TOBACCO_RATE';

export interface MemberPremium {
  readonly memberId: string;
  readonly age: number;
  readonly ageBand: string;
  readonly counted: boolean;
  readonly countedReason: CountedReason;
  readonly rateReason: RateReason;
  /** Zero only when the rating rule leaves the member out of the total. */
  readonly grossMonthly: Cents;
  readonly contributionMonthly: Cents;
  readonly netMonthly: Cents;
}

export type Premium =
  | {
      readonly state: 'KNOWN';
      readonly members: readonly MemberPremium[];
      readonly months: number;
      readonly grossMonthly: Cents;
      readonly contributionMonthly: Cents;
      readonly unusedContributionMonthly: Cents;
      readonly netMonthly: Cents;
      readonly grossAnnual: Cents;
      readonly netAnnual: Cents;
    }
  | { readonly state: 'UNSUPPORTED'; readonly gaps: readonly Gap[] };

export const childLimit = 3;

/** The age bands of the plan files, youngest first. */
export const ageBands: readonly string[] = [
  '0-14',
  ...Array.from({ length: 49 }, (_, index) => String(index + 15)),
  '64 and over',
];

export const ageBandFor = (age: number): string =>
  age <= 14 ? '0-14' : age >= 64 ? '64 and over' : String(age);

interface Rated {
  readonly member: Member;
  readonly age: number;
}

function countedReasons(rated: readonly Rated[]): Map<string, CountedReason> {
  const children = rated
    .filter(({ member, age }) => member.relationship === 'CHILD' && age < 21)
    .toSorted((a, b) =>
      a.member.dateOfBirth === b.member.dateOfBirth
        ? a.member.id < b.member.id
          ? -1
          : 1
        : a.member.dateOfBirth < b.member.dateOfBirth
          ? -1
          : 1,
    )
    .map(({ member }) => member.id);
  return new Map(
    rated.map(({ member, age }) => {
      const place = children.indexOf(member.id);
      const reason: CountedReason =
        age >= 21
          ? 'ADULT'
          : place === -1
            ? 'POLICYHOLDER_OR_SPOUSE_UNDER_21'
            : place < childLimit
              ? 'ONE_OF_THREE_OLDEST_CHILDREN_UNDER_21'
              : 'BEYOND_THREE_OLDEST_CHILDREN_UNDER_21';
      return [member.id, reason];
    }),
  );
}

/** Expects a household that has passed validation. */
export function computePremium(
  variant: PlanVariant,
  household: Household,
  assume: (id: AssumptionId) => void,
): Premium {
  const effective = parseDate(household.coverageEffectiveOn);
  const fail = (reason: ReasonCode, component = 'premium'): Premium => ({
    state: 'UNSUPPORTED',
    gaps: [{ component, state: 'UNSUPPORTED', reason }],
  });
  if (!effective) throw new RangeError('The household was not validated');
  if (variant.partialCounty) return fail('PARTIAL_COUNTY');
  if (variant.rates.some((rate) => rate.ageBand === 'Family Option'))
    return fail('FAMILY_TIER_RATING');

  assume('AGE_ON_EFFECTIVE_DATE');
  assume('PREMIUM_MONTHS');
  const legalAge = parameter('tobacco-minimum-age', 'YEARS').years;
  const rated: Rated[] = household.members.map((member) => {
    const birth = parseDate(member.dateOfBirth);
    if (!birth) throw new RangeError('The household was not validated');
    if (birth.month === 2 && birth.day === 29) assume('LEAP_DAY_BIRTHDAY');
    return { member, age: ageOn(birth, effective) };
  });
  const reasons = countedReasons(rated);
  if (rated.some(({ age }) => age < 21)) assume('CHILD_LIMIT_RELATIONSHIP');

  const members: Omit<MemberPremium, 'contributionMonthly' | 'netMonthly'>[] = [];
  for (const { member, age } of rated) {
    const ageBand = ageBandFor(age);
    const filed = variant.rates.filter((rate) => rate.ageBand === ageBand);
    if (filed.length === 0) return fail('RATE_NOT_FILED', `premium:${member.id}`);
    const current = filed.filter(
      (rate) =>
        rate.effectiveOn <= household.coverageEffectiveOn &&
        rate.expiresOn >= household.coverageEffectiveOn,
    );
    const base = current.find((rate) => !rate.tobacco);
    if (!base) return fail('RATE_NOT_IN_EFFECT', `premium:${member.id}`);
    const tobacco = current.find((rate) => rate.tobacco);
    if (member.usesTobacco) assume('TOBACCO_LEGAL_AGE');
    const rateReason: RateReason = !member.usesTobacco
      ? 'NO_TOBACCO_USE'
      : age < legalAge
        ? 'BELOW_LEGAL_TOBACCO_AGE'
        : tobacco
          ? 'TOBACCO_RATE'
          : 'PLAN_HAS_NO_TOBACCO_RATE';
    const countedReason = reasons.get(member.id) ?? 'ADULT';
    const counted = countedReason !== 'BEYOND_THREE_OLDEST_CHILDREN_UNDER_21';
    const rate = rateReason === 'TOBACCO_RATE' && tobacco ? tobacco : base;
    members.push({
      memberId: member.id,
      age,
      ageBand,
      counted,
      countedReason,
      rateReason,
      grossMonthly: counted ? rate.cents : zero,
    });
  }

  const grossMonthly = add(...members.map((member) => member.grossMonthly));
  const available = household.monthlyContribution ?? zero;
  const contributionMonthly = least(available, grossMonthly);
  const parts = allocate(
    contributionMonthly,
    members.map((member) => member.grossMonthly),
  );
  const netMonthly = subtract(grossMonthly, contributionMonthly);
  const months = 13 - effective.month;
  return {
    state: 'KNOWN',
    members: members.map((member, index) => {
      const part = parts[index] ?? zero;
      return {
        ...member,
        contributionMonthly: part,
        netMonthly: subtract(member.grossMonthly, part),
      };
    }),
    months,
    grossMonthly,
    contributionMonthly,
    unusedContributionMonthly: subtract(available, contributionMonthly),
    netMonthly,
    grossAnnual: times(grossMonthly, BigInt(months)),
    netAnnual: times(netMonthly, BigInt(months)),
  };
}
