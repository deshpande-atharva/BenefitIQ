import type { CostSharing, UnsupportedReason } from '@benefitiq/domain';
import type { AssumptionId } from './assumptions.ts';
import type { Cents } from './numeric.ts';
import type { ServiceCategory } from './services.ts';

export type BenefitScope = 'MEDICAL' | 'DRUG' | 'COMBINED';
export type LimitType = 'DEDUCTIBLE' | 'MOOP';
export type Coverage = 'INDIVIDUAL' | 'FAMILY_PER_PERSON' | 'FAMILY_PER_GROUP';

export interface PlanLimit {
  readonly limitType: LimitType;
  readonly scope: BenefitScope;
  readonly coverage: Coverage;
  /** Null when the source says the limit does not apply. */
  readonly cents: Cents | null;
}

export interface PlanRate {
  readonly ageBand: string;
  readonly tobacco: boolean;
  readonly effectiveOn: string;
  readonly expiresOn: string;
  readonly cents: Cents;
}

export type BenefitTerms =
  | { readonly status: 'supported'; readonly value: CostSharing }
  | { readonly status: 'unsupported'; readonly reason: UnsupportedReason };

export interface PlanBenefit {
  readonly name: string;
  readonly covered: boolean;
  /** Null when the source does not say. */
  readonly excludedFromMoop: boolean | null;
  readonly quantityLimit: { readonly quantity: string; readonly unit: string } | null;
  readonly hasExplanation: boolean;
  /** In-network tier 1 terms. Null when the benefit has none. */
  readonly terms: BenefitTerms | null;
}

/** Plan-level fields that change the cost of individual services. Zero means none. */
export interface PlanModifiers {
  readonly freePrimaryCareVisits: number;
  readonly primaryCareCopayVisits: number;
  readonly inpatientCopayMaximumDays: number;
  /** Null when the plan files no maximum. */
  readonly specialtyDrugMaximum: Cents | null;
}

export interface PlanVariant {
  readonly variantId: string;
  readonly planId: string;
  readonly issuerId: string;
  readonly name: string;
  readonly metalLevel: string;
  readonly csrVariation: string;
  readonly partialCounty: boolean;
  readonly deductiblesIntegrated: boolean;
  readonly moopIntegrated: boolean;
  /** In-network tier 1 only. */
  readonly limits: readonly PlanLimit[];
  readonly rates: readonly PlanRate[];
  readonly benefits: Readonly<Record<string, PlanBenefit>>;
  /** Null when the dataset version does not hold these fields. */
  readonly modifiers: PlanModifiers | null;
}

/** The published plans offered in one county, as one dataset version recorded them. */
export interface PlanSnapshot {
  readonly datasetVersionId: string;
  readonly planYear: number;
  readonly stateCode: string;
  readonly countyFips: string;
  readonly ratingArea: number;
  readonly variants: readonly PlanVariant[];
}

export interface Member {
  readonly id: string;
  readonly relationship: 'SELF' | 'SPOUSE' | 'CHILD';
  readonly dateOfBirth: string;
  readonly usesTobacco: boolean;
}

export interface Household {
  readonly members: readonly Member[];
  /** The first day of a month in the plan year. */
  readonly coverageEffectiveOn: string;
  /** Employer or other money available for the premium each month. It is never paid out as cash. */
  readonly monthlyContribution?: Cents;
}

export type Network = 'IN_TIER_1' | 'IN_TIER_2' | 'OUT_OF_NETWORK';

export interface Provenance {
  readonly kind: 'SOURCED' | 'ASSUMPTION';
  readonly reference: string;
}

export interface CareEvent {
  readonly id: string;
  readonly order: number;
  readonly memberId: string;
  readonly service: ServiceCategory;
  /** Days for a stay. Otherwise the number of visits, fills or items. */
  readonly units: number;
  /** For all units together. */
  readonly allowedAmount: Cents;
  readonly provenance: Provenance;
  readonly network: Network;
  /** Services with the same id belong to one stay or visit. Stays, emergency visits and ambulance trips share one copay. */
  readonly encounterId?: string;
}

/** Self-only care. The policyholder receives every service. */
export interface Scenario {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly label: string;
  readonly source: string;
  readonly events: readonly Omit<CareEvent, 'memberId'>[];
}

export type ReasonCode =
  | UnsupportedReason
  | 'ACCUMULATOR_UNCERTAIN'
  | 'BENEFIT_NOT_FILED'
  | 'COUNTY_NOT_IN_SNAPSHOT'
  | 'LCSP_LOCATION_NOT_IN_TABLE'
  | 'LCSP_TABLE_NOT_LOADED'
  | 'LCSP_ZIP_CODE_NEEDED'
  | 'ENCOUNTER_COPAY_UNCERTAIN'
  | 'PRIOR_USE_UNCERTAIN'
  | 'FAMILY_TIER_RATING'
  | 'LIMIT_NOT_FILED'
  | 'MODIFIERS_NOT_LOADED'
  | 'MOOP_TREATMENT_NOT_FILED'
  | 'NETWORK_NOT_MODELED'
  | 'NO_SILVER_PLAN'
  | 'PARAMETER_NOT_LOADED'
  | 'PARTIAL_COUNTY'
  | 'PLAN_DATA_NOT_LOADED'
  | 'PLAN_NOT_OFFERED_IN_COUNTY'
  | 'PRIMARY_CARE_COPAY_VISITS_NOT_MODELED'
  | 'POVERTY_GUIDELINE_NOT_IN_EFFECT'
  | 'PTC_ESTIMATE_NOT_MODELED'
  | 'QUANTITY_LIMIT_NOT_MODELED'
  | 'RATE_NOT_FILED'
  | 'RATE_NOT_IN_EFFECT'
  | 'SALARY_REDUCED'
  | 'SERVICE_NOT_MAPPED'
  | 'SPECIALTY_DRUG_MAXIMUM_NOT_MODELED'
  | 'VARIANT_NOT_ELIGIBLE'
  | 'W2_CONTRIBUTION_NOT_CONSISTENT'
  | 'W2_PLAN_YEAR_NOT_CALENDAR';

export interface Gap {
  /** The part of the result that has no amount, such as a service id or `premium`. */
  readonly component: string;
  readonly state: 'UNKNOWN' | 'UNSUPPORTED';
  readonly reason: ReasonCode;
}

/** An amount that says when it is incomplete. A partial amount is a lower bound. */
export type Amount =
  | { readonly state: 'KNOWN'; readonly cents: Cents }
  | { readonly state: 'PARTIAL'; readonly knownCents: Cents; readonly gaps: readonly Gap[] }
  | { readonly state: 'UNKNOWN' | 'UNSUPPORTED'; readonly gaps: readonly Gap[] };

export interface Stamp {
  readonly engineVersion: string;
  readonly datasetVersionId: string;
  readonly planYear: number;
  readonly parameterVersion: string;
  readonly mappingVersion: string;
  readonly scenarioId: string | null;
  readonly scenarioVersion: number | null;
  /** Applied to every allowed amount, as a fraction. */
  readonly allowedAmountMultiplier: string;
}

export interface Problem {
  readonly path: string;
  readonly message: string;
}

export type AssumptionList = readonly AssumptionId[];
