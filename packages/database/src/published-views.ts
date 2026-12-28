import type { UnsupportedReason } from '@benefitiq/domain';
import type { BenefitScope, Coverage, LimitType, ZipScope } from '@benefitiq/rules';

/** Columns of the published views that the application reads. The driver returns bigint as text. */
export interface PublishedViews {
  'plan.published_dataset_version': {
    dataset_version_id: string;
    plan_year: number;
    state_code: string;
  };
  'plan.published_county_rating_area': {
    dataset_version_id: string;
    county_fips: string;
    rating_area: number;
  };
  'plan.published_county_service_area': {
    dataset_version_id: string;
    issuer_id: string;
    service_area_id: string;
    county_fips: string;
    is_partial_county: boolean;
  };
  'plan.published_plan': {
    dataset_version_id: string;
    plan_id: string;
    issuer_id: string;
    service_area_id: string;
    metal_level: string;
  };
  'plan.published_plan_variant': {
    dataset_version_id: string;
    variant_id: string;
    plan_id: string;
    name: string;
    csr_variation: string;
    medical_drug_deductibles_integrated: boolean;
    medical_drug_moop_integrated: boolean;
  };
  'plan.published_plan_variant_modifier': {
    dataset_version_id: string;
    variant_id: string;
    free_primary_care_visits: number;
    primary_care_copay_visits: number;
    inpatient_copay_maximum_days: number;
    specialty_drug_maximum_cents: string | null;
  };
  'plan.published_plan_variant_limit': {
    dataset_version_id: string;
    variant_id: string;
    limit_type: LimitType;
    benefit_scope: BenefitScope;
    network: string;
    coverage: Coverage;
    cents: string | null;
  };
  'plan.published_plan_rate': {
    dataset_version_id: string;
    plan_id: string;
    rating_area: number;
    age_band: string;
    tobacco: boolean;
    cents: string;
  };
  'plan.published_plan_benefit': {
    dataset_version_id: string;
    variant_id: string;
    benefit_name: string;
    is_covered: boolean;
    excluded_from_in_network_moop: boolean | null;
    has_quantity_limit: boolean;
    limit_quantity: string | null;
    limit_unit: string | null;
  };
  'plan.published_lcsp_table_version': {
    lcsp_table_version_id: string;
    plan_year: number;
    content_sha256: string;
  };
  'plan.published_lcsp_premium': {
    lcsp_table_version_id: string;
    county_fips: string;
    zip_scope: ZipScope;
    zip_code: string | null;
    rating_area: number;
    plan_id: string;
    monthly_cents: string[];
    source_row: string;
  };
  'plan.published_benefit_cost_sharing': {
    dataset_version_id: string;
    variant_id: string;
    benefit_name: string;
    network: string;
    parsed: unknown;
    reason_code: UnsupportedReason | null;
  };
}
