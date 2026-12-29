import type { ColumnType, Generated } from 'kysely';

export type TenantRole = 'EMPLOYER_ADMIN' | 'EMPLOYER_APPROVER' | 'EMPLOYER_VIEWER' | 'EMPLOYEE';
export type PlatformRole = 'PLATFORM_ADMIN' | 'DATA_STEWARD';

/** A value and the first day it applies. */
export interface Since<T> {
  readonly from: string;
  readonly value: T;
}

/** Written as JSON text and read back parsed. Amounts are integer cents as text. */
export type Json<T> = ColumnType<T, string, string>;

export interface EmploymentStatus {
  readonly fullTime: boolean;
  readonly salaried: boolean;
  readonly seasonal: boolean;
  readonly inWaitingPeriod: boolean;
  readonly nonResidentAlien: boolean;
  readonly temporaryPlacement: boolean;
  readonly bargainingUnit: string | null;
}

export interface WorksiteRecord {
  readonly name: string;
  readonly countyFips: string;
}

export interface AnnualWages {
  readonly cents: string;
  readonly monthsEmployed: number;
  readonly status: 'FINAL' | 'PROJECTED';
}

/** The employee's own date of birth is in the employer's record, so it is not repeated here. */
export type HouseholdMember =
  | { readonly relationship: 'SELF'; readonly usesTobacco: boolean }
  | {
      readonly relationship: 'SPOUSE' | 'CHILD';
      readonly dateOfBirth: string;
      readonly usesTobacco: boolean;
    };

export interface ResidenceRecord {
  readonly countyFips: string;
  readonly zipCode: string | null;
}

export interface EmployeeTable {
  tenant_id: string;
  id: Generated<string>;
  user_id: string | null;
  name: string;
  classes: string[];
  employment: Json<readonly Since<EmploymentStatus>[]>;
  /** Null for remote work with no site to report to. */
  worksites: Json<readonly Since<WorksiteRecord | null>[]>;
  pay_kind: 'HOURLY' | 'SALARIED';
  pay: Json<readonly Since<string>[]>;
  annual_wages: Json<AnnualWages>;
  date_of_birth: string;
  hired_on: string;
  /** The first day on which the ICHRA can take effect for the employee. */
  ichra_effective_on: string;
  /** How many, and never who. */
  dependent_count: Json<readonly Since<number>[]>;
  home_of_record: Json<readonly Since<ResidenceRecord>[]>;
}

export interface EmployeePrivateTable {
  tenant_id: string;
  employee_id: string;
  household_income: Json<readonly Since<string>[]>;
  household_members: Json<readonly Since<readonly HouseholdMember[]>[]>;
  residence: Json<readonly Since<ResidenceRecord>[]>;
}

export interface AuditEventTable {
  tenant_id: string;
  id: Generated<string>;
  actor_user_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  request_id: string;
  occurred_at: Generated<Date>;
}

export interface IdentityTables {
  'app.tenant': { id: Generated<string>; name: string; created_at: Generated<Date> };
  'app.app_user': {
    id: Generated<string>;
    issuer: string;
    subject: string;
    display_name: string;
    email: string;
  };
  'app.membership': { tenant_id: string; user_id: string; role: TenantRole };
  'app.platform_role': { user_id: string; role: PlatformRole };
  'app.employee': EmployeeTable;
  'app.employee_private': EmployeePrivateTable;
  'app.audit_event': AuditEventTable;
}
