import type { RoundingRule } from './numeric.ts';

export interface Assumption {
  readonly statement: string;
  /** Why the choice is needed, or the text that comes closest to settling it. */
  readonly basis: string;
}

/** Choices that the sources leave open. A result lists the ids of those it relied on. */
export const assumptions = {
  AGE_ON_EFFECTIVE_DATE: {
    statement: 'The coverage effective date is the date the policy is issued or renewed.',
    basis: '45 CFR 147.102(a)(1)(iii) sets age on the date of issuance or renewal.',
  },
  LEAP_DAY_BIRTHDAY: {
    statement: 'A person born on February 29 turns a year older on March 1 of a common year.',
    basis: 'The rating rule does not address leap days.',
  },
  CHILD_LIMIT_RELATIONSHIP: {
    statement:
      'The three-child limit covers members listed as children. A policyholder or spouse under 21 is always counted.',
    basis: '45 CFR 147.102(c)(1) refers to the three oldest covered children under 21.',
  },
  TOBACCO_LEGAL_AGE: {
    statement: 'Tobacco rates apply from age 21.',
    basis:
      '45 CFR 147.102(a)(1)(iv) limits them to people who may legally use tobacco. Federal law sets a minimum age of sale, not of use. Issuers do file tobacco rates below 21, but in the PY2027 files each one equals the rate without tobacco, so the choice of age changes no premium.',
  },
  PREMIUM_MONTHS: {
    statement: 'Premiums are paid for each month from the effective date to December.',
    basis: 'Mid-year changes and early termination are not modelled.',
  },
  ONE_PERSON_USES_INDIVIDUAL_LIMITS: {
    statement:
      'One covered person uses the individual limits. Two or more use the per-person and per-group family limits.',
    basis: 'CMS PY2025 template instructions, section 4.12, define both sets of limits.',
  },
  DEDUCTIBLE_THEN_COPAY: {
    statement:
      'When one service meets the deductible partway, a copay after deductible applies to what is left of that service.',
    basis:
      'The instructions describe the copay after the deductible is met, not the crossing service.',
  },
  COPAY_NOT_IN_DEDUCTIBLE: {
    statement: 'A copay paid before the deductible does not itself count toward the deductible.',
    basis:
      'The instructions say the remaining allowed charge accrues, and are silent on the copay.',
  },
  COINSURANCE_ROUNDING: {
    statement: 'Coinsurance is rounded to the nearest cent, half up, for each service.',
    basis: 'No source states how insurers round.',
  },
  LIMIT_REACHED_MID_SERVICE: {
    statement:
      'When a service reaches the out-of-pocket maximum, amounts are counted in the order they are charged until it is met.',
    basis: 'The maximum fixes the total, not which component is reduced.',
  },
  EXCLUDED_BENEFIT_DEDUCTIBLE: {
    statement:
      'Cost sharing that a plan excludes from the out-of-pocket maximum still counts toward the deductible when the deductible applies.',
    basis: 'The plan files describe the exclusion for the maximum only.',
  },
  FREE_VISITS_PER_MEMBER: {
    statement: 'Fully covered primary care visits are counted for each member and plan year.',
    basis: 'The data dictionary does not say whose visits are counted.',
  },
  INPATIENT_DAY_MAXIMUM_SCOPE: {
    statement:
      'The maximum number of inpatient copay days applies to each stay, for every benefit that charges a copay per day.',
    basis: 'The data dictionary says it applies to an inpatient stay when copays are per day.',
  },
  ENCOUNTER_COPAY_ONCE: {
    statement: 'Services of one inpatient benefit within one stay share a single copay.',
    basis:
      'The CMS calculator instructions apply inpatient cost sharing once to all inpatient services of the childbirth example. Other stays are assumed to match.',
  },
  ONE_COPAY_PER_VISIT: {
    statement:
      'Emergency room services of one visit share a single copay, and so do ambulance services of one trip. Any other service outside a stay has its own copay.',
    basis:
      'No CMS instruction covers this. Summaries of benefits from three of the four sampled issuers with an emergency copay state it per visit, one also states the ambulance copay per transport, and the fourth states no unit. Inpatient cost sharing is applied once in the same way.',
  },
  QUANTITY_LIMIT_USE: {
    statement: 'Quantity limits apply to each member, with no use before the coverage year.',
    basis: 'The plan files do not say whose use is counted.',
  },
  QUANTITY_LIMIT_SPLIT: {
    statement: 'When a stay passes a day limit, its allowed amount is split evenly by day.',
    basis: 'Scenarios give one amount for a stay.',
  },
  UNIT_SPLIT: {
    statement: 'An amount given for several visits, fills or items is split evenly between them.',
    basis: 'Scenarios may give one amount for repeated services.',
  },
  MULTIPLIER_ROUNDING: {
    statement: 'Scaled allowed amounts are rounded to the nearest cent, half up.',
    basis: 'The sensitivity check is a BenefitIQ method.',
  },
  PTC_AGE_DATE: {
    statement:
      'The premium tax credit test uses the age on the date Exchange coverage starts: January 1 for a full year, and the first day of coverage for someone hired during the year.',
    basis:
      '26 CFR 1.36B-2(c)(5)(ii) names no date. The premium it refers to is an Exchange premium, and 45 CFR 147.102(a)(1)(iii) sets the age for that on the date the policy is issued or renewed. The engine takes the first day the ICHRA covers the employee as the start of coverage.',
  },
  PTC_LCSP_IN_COUNTY: {
    statement:
      'The lowest-cost silver plan for the premium tax credit test is the lowest one sold in the county of residence.',
    basis:
      '26 CFR 1.36B-2(c)(5)(ii) refers to the rating area. A plan of the area that is not sold where the employee lives is not one the employee can buy.',
  },
  RESIDENCE_ON_FIRST_OF_MONTH: {
    statement: 'A move during a month counts from the next month.',
    basis: 'The affordability rules are monthly and do not address a move within a month.',
  },
  WORKSITE_CHANGE_DATE: {
    statement:
      'A new primary worksite counts from the first day of the second calendar month after work there begins.',
    basis:
      'Proposed 26 CFR 54.4980H-5(f)(6) treats a permanent change as occurring no later than that day, so an earlier day would also be allowed.',
  },
  AGE_RATIO_OF_EMPLOYEES_OFFERED: {
    statement:
      'The three-to-one age limit compares the self-only amounts of the oldest and youngest employees who are offered the ICHRA in the class.',
    basis:
      '26 CFR 54.9802-4(c)(3)(iii)(B) compares participants, who are not known before employees enroll.',
  },
} as const satisfies Record<string, Assumption>;

export type AssumptionId = keyof typeof assumptions;

export const coinsuranceRounding: RoundingRule = {
  id: 'COINSURANCE_ROUNDING',
  mode: 'HALF_UP',
  unit: 1n,
  source: 'ASSUMPTION',
};

export const multiplierRounding: RoundingRule = {
  id: 'MULTIPLIER_ROUNDING',
  mode: 'HALF_UP',
  unit: 1n,
  source: 'ASSUMPTION',
};
