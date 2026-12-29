import type {
  ClassCriterion,
  EmployeeDefinition,
  LookBackBasis,
  PovertyRegion,
} from '@benefitiq/rules';
import type { ColumnType, Generated } from 'kysely';
import type { Json } from './identity-tables.ts';

export interface PolicyTables {
  'app.worksite': {
    tenant_id: string;
    name: string;
    county_fips: string;
    zip_code: string;
    rating_area: string;
  };
  'app.ichra_policy_version': {
    tenant_id: string;
    id: Generated<string>;
    plan_year_type: 'CALENDAR' | 'NON_CALENDAR';
    plan_year_starts_on: string;
    version: number;
    full_time_definition: EmployeeDefinition;
    part_time_definition: EmployeeDefinition;
    seasonal_definition: EmployeeDefinition;
    look_back: LookBackBasis;
    preceding_year_full_time_equivalents: number;
    employees_expected: number;
    poverty_guideline_year: number;
    poverty_guideline_region: PovertyRegion;
    status: Generated<'DRAFT' | 'PUBLISHED'>;
    published_at: ColumnType<Date | null, undefined, Date>;
    published_by: ColumnType<string | null, undefined, string>;
  };
  'app.ichra_policy_class': {
    tenant_id: string;
    policy_id: string;
    class_key: string;
    position: number;
    name: string;
    criteria: Json<readonly ClassCriterion[]>;
    group_plan_offered: boolean;
    ichra_offered: boolean;
    ichra_for_hires_from: string | null;
  };
  'app.ichra_policy_allowance': {
    tenant_id: string;
    policy_id: string;
    class_key: string;
    from_age: number;
    dependents: number;
    monthly_cents: string;
  };
  'app.ichra_policy_individual_amount': {
    tenant_id: string;
    policy_id: string;
    class_key: string;
    employee_id: string;
    monthly_cents: string;
  };
}
