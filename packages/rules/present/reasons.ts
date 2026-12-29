import type { ReasonCode } from '../src/index.ts';

/** Reasons that arise before the engine runs, because there is nothing to give it. */
export type ServiceReason = 'NO_ICHRA_OFFER' | 'NO_PUBLISHED_POLICY' | 'RECORD_INCOMPLETE';

/** Plain-language reasons. The code stays next to them wherever they are shown. */
export const reasonTexts: Readonly<Record<ReasonCode | ServiceReason, string>> = {
  ACCUMULATOR_UNCERTAIN:
    'An earlier service has an unknown cost, so it is not known how much of the deductible or out-of-pocket maximum was left.',
  BENEFIT_NOT_FILED: 'The plan files do not say how the plan covers this service.',
  COMBINATION_UNDEFINED:
    'The plan files give both a copay and a coinsurance, and no source says how the two combine.',
  COPAY_DURATION_AMBIGUOUS: 'The plan files do not make clear what period the copay covers.',
  COUNTY_NOT_IN_SNAPSHOT: 'The plan data loaded here does not cover this county.',
  DEDUCTIBLE_CONFLICT: 'The plan files contradict themselves about the deductible.',
  ENCOUNTER_COPAY_UNCERTAIN:
    'An earlier service of the same visit has an unknown copay, so the rest of it is unknown too.',
  FAMILY_TIER_RATING: 'The plan sets premiums by family type, which is not modeled.',
  LCSP_LOCATION_NOT_IN_TABLE: 'The location is not in the CMS employer premium table.',
  LCSP_TABLE_NOT_LOADED: 'The CMS employer premium table for the year is not loaded.',
  LCSP_ZIP_CODE_NEEDED: 'The premium depends on the ZIP code, and none is on record.',
  LIMIT_NOT_FILED: 'The plan files leave out a deductible or out-of-pocket maximum.',
  MALFORMED_AMOUNT: 'The plan files give an amount that cannot be read.',
  MISSING_VALUE: 'The plan files leave a cost-sharing value out.',
  MODIFIERS_NOT_LOADED: 'Plan-level cost-sharing rules are not loaded for this plan.',
  MOOP_TREATMENT_NOT_FILED:
    'The plan files do not say whether the service counts toward the out-of-pocket maximum.',
  NETWORK_NOT_MODELED: 'Care outside the first network tier is not modeled.',
  NO_CHARGE_CONFLICT: 'The plan files say both that the service is free and that it has a charge.',
  NO_ICHRA_OFFER: 'No ICHRA is offered to you in this month.',
  NO_PUBLISHED_POLICY: 'The employer has published no ICHRA terms for this plan year.',
  NO_SILVER_PLAN: 'The plan data has no silver plan for the location.',
  PARAMETER_NOT_LOADED: 'An official value for the year is not loaded.',
  PARTIAL_COUNTY: 'The plan covers only part of the county.',
  PERCENT_OUT_OF_RANGE: 'The plan files give an impossible percentage.',
  PLAN_DATA_NOT_LOADED: 'No published plan data covers the county for this year.',
  PLAN_NOT_OFFERED_IN_COUNTY: 'The plan is not offered in the county.',
  POVERTY_GUIDELINE_NOT_IN_EFFECT:
    'The poverty guideline the employer chose was not in effect in the six months before the plan year.',
  PRIMARY_CARE_COPAY_VISITS_NOT_MODELED:
    'The plan charges a different copay for its first primary care visits, which is not modeled.',
  PRIOR_USE_UNCERTAIN: 'It is not known how much of a quantity limit was already used.',
  PTC_ESTIMATE_NOT_MODELED: 'The amount of a premium tax credit is not estimated.',
  QUANTITY_LIMIT_NOT_MODELED: 'The plan limits the quantity in a way that is not modeled.',
  RATE_NOT_FILED: 'The plan files have no premium for a person of this age.',
  RATE_NOT_IN_EFFECT: 'The filed premium is not in effect when coverage starts.',
  RECORD_INCOMPLETE: 'The record lacks a value that is needed for this month.',
  SALARY_REDUCED:
    'The salary fell during the plan year, so the rate-of-pay safe harbor cannot be used.',
  SERVICE_NOT_MAPPED: 'The service has no matching benefit in the plan files.',
  SPECIALTY_DRUG_MAXIMUM_NOT_MODELED:
    'The plan caps the coinsurance for specialty drugs, which is not modeled.',
  TOO_MANY_DECIMALS: 'The plan files give an amount with fractions of a cent.',
  UNRECOGNIZED_FORM: 'The cost-sharing text is not one that BenefitIQ can read.',
  VARIANT_NOT_ELIGIBLE: 'The household is not eligible for this variation of the plan.',
  W2_CONTRIBUTION_NOT_CONSISTENT:
    'The required contribution changes during the year, so the Form W-2 safe harbor cannot be used.',
  W2_PLAN_YEAR_NOT_CALENDAR:
    'The Form W-2 safe harbor is not modeled for a plan year that is not the calendar year.',
};
