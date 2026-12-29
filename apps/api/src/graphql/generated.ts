import type { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import type { ViolationSource, SafeHarborRowSource } from './employer-results.ts';
import type { EmployeeRow } from './employees.ts';
import type { RequestContext } from './context.ts';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string };
  String: { input: string; output: string };
  Boolean: { input: boolean; output: boolean };
  Int: { input: number; output: number };
  Float: { input: number; output: number };
  /** An amount in integer cents, written as text. */
  Cents: { input: string; output: string };
  /** A calendar date, such as 2027-01-31. */
  Date: { input: string; output: string };
};

export type Access =
  /** Any registered user. */
  | 'AUTHENTICATED'
  /** Holders of one of the listed platform roles. */
  | 'PLATFORM'
  /** Anyone, without signing in. */
  | 'PUBLIC'
  /** An employee, for their own record only. */
  | 'SELF'
  /** Members of an employer who hold one of the listed roles. */
  | 'TENANT';

export type Accumulator = {
  readonly __typename?: 'Accumulator';
  /** Differs from the next field after a service whose cost is not known. */
  readonly atLeastCents: Scalars['Cents']['output'];
  readonly atMostCents: Scalars['Cents']['output'];
  readonly limitCents: Scalars['Cents']['output'];
  readonly limitType: LimitType;
  readonly owner: AccumulatorOwner;
  readonly scope: BenefitScope;
};

export type AccumulatorOwner = 'FAMILY' | 'MEMBER';

export type AgeStamp = {
  readonly __typename?: 'AgeStamp';
  readonly age: Scalars['Int']['output'];
  readonly basis: Scalars['String']['output'];
  readonly on: Scalars['Date']['output'];
};

export type Allowance = {
  readonly __typename?: 'Allowance';
  /** The amount for this number of dependents, and for more until the next row. */
  readonly dependents: Scalars['Int']['output'];
  readonly fromAge: Scalars['Int']['output'];
  readonly monthlyCents: Scalars['Cents']['output'];
};

export type Amount = {
  readonly __typename?: 'Amount';
  /** Set only when the amount is partial. */
  readonly atLeastCents?: Maybe<Scalars['Cents']['output']>;
  /** Set only when the amount is known. */
  readonly cents?: Maybe<Scalars['Cents']['output']>;
  readonly gaps: ReadonlyArray<Gap>;
  readonly state: ResultState;
};

export type AmountPeriod = {
  readonly __typename?: 'AmountPeriod';
  readonly cents: Scalars['Cents']['output'];
  readonly from: Scalars['Date']['output'];
};

export type AnnualWages = {
  readonly __typename?: 'AnnualWages';
  readonly cents: Scalars['Cents']['output'];
  readonly monthsEmployed: Scalars['Int']['output'];
  readonly status: WagesStatus;
};

/** A choice that the sources leave open and a result relies on. */
export type Assumption = {
  readonly __typename?: 'Assumption';
  readonly basis: Scalars['String']['output'];
  readonly id: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

export type BenefitScope = 'COMBINED' | 'DRUG' | 'MEDICAL';

export type ClassCounts = {
  readonly __typename?: 'ClassCounts';
  /** Null for employees whom no class fits. */
  readonly className?: Maybe<Scalars['String']['output']>;
  readonly counts: ReadonlyArray<SafeHarborCounts>;
  readonly employees: Scalars['Int']['output'];
  readonly offered: Scalars['Int']['output'];
};

export type ClassCriterion = {
  readonly __typename?: 'ClassCriterion';
  readonly description: Scalars['String']['output'];
  readonly kind: Scalars['String']['output'];
  /** Null for a criterion that the regulation does not permit. */
  readonly source?: Maybe<Scalars['String']['output']>;
};

export type ClassRule = {
  readonly __typename?: 'ClassRule';
  readonly id: Scalars['ID']['output'];
  readonly source: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

export type ClassSummary = {
  readonly __typename?: 'ClassSummary';
  readonly classes: ReadonlyArray<ClassCounts>;
  readonly gaps: ReadonlyArray<Gap>;
  readonly month: Scalars['Date']['output'];
  readonly notice: Scalars['String']['output'];
  readonly policy?: Maybe<PolicyStamp>;
  readonly state: ResultState;
};

/** The class rules, checked against the employees on the first day of the plan year. */
export type ClassValidation = {
  readonly __typename?: 'ClassValidation';
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly engineVersion: Scalars['String']['output'];
  readonly minimumClassSize?: Maybe<Scalars['Int']['output']>;
  readonly problems: ReadonlyArray<InputProblem>;
  readonly publishable: Scalars['Boolean']['output'];
  /** Every rule that was checked. */
  readonly rules: ReadonlyArray<ClassRule>;
  readonly state: ResultState;
  readonly violations: ReadonlyArray<ClassViolation>;
};

export type ClassViolation = {
  readonly __typename?: 'ClassViolation';
  readonly className?: Maybe<Scalars['String']['output']>;
  readonly detail: Scalars['String']['output'];
  readonly employees: ReadonlyArray<Employee>;
  readonly ruleId: Scalars['ID']['output'];
  readonly source: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

export type ComparedPlan = {
  readonly __typename?: 'ComparedPlan';
  readonly issuerId: Scalars['String']['output'];
  readonly metalLevel: Scalars['String']['output'];
  readonly name: Scalars['String']['output'];
  readonly planId: Scalars['String']['output'];
  readonly variantId: Scalars['ID']['output'];
  readonly variation: Scalars['String']['output'];
  readonly worstCase: WorstCase;
};

export type ComparisonOptions = {
  readonly __typename?: 'ComparisonOptions';
  /** Fractions such as 3/2. Each scales every price assumption. */
  readonly multipliers: ReadonlyArray<Scalars['String']['output']>;
  readonly scenarios: ReadonlyArray<Scenario>;
};

export type Consequence = {
  readonly __typename?: 'Consequence';
  readonly id: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

export type CountPeriod = {
  readonly __typename?: 'CountPeriod';
  readonly count: Scalars['Int']['output'];
  readonly from: Scalars['Date']['output'];
};

export type CoverageStatus = 'COVERED' | 'NOT_COVERED' | 'QUANTITY_LIMIT_EXCEEDED' | 'UNKNOWN';

export type DependentInput = {
  readonly dateOfBirth: Scalars['Date']['input'];
  readonly relationship: DependentRelationship;
  readonly usesTobacco: Scalars['Boolean']['input'];
};

export type DependentRelationship = 'CHILD' | 'SPOUSE';

export type DerivedPremiumStamp = {
  readonly __typename?: 'DerivedPremiumStamp';
  readonly datasetVersionId: Scalars['String']['output'];
  readonly label: Scalars['String']['output'];
  readonly planId: Scalars['String']['output'];
  readonly planYear: Scalars['Int']['output'];
};

/** What the employer holds about an employee. It never includes household data. */
export type Employee = {
  readonly __typename?: 'Employee';
  readonly annualWages: AnnualWages;
  readonly classes: ReadonlyArray<Scalars['String']['output']>;
  /** The employee's own. It fixes the age that allowances and the safe harbors use. */
  readonly dateOfBirth: Scalars['Date']['output'];
  /** How many dependents the employer has on record, and never who they are. */
  readonly dependentCount: ReadonlyArray<CountPeriod>;
  readonly employment: ReadonlyArray<EmploymentPeriod>;
  /** The county and ZIP code the employer has on record. */
  readonly homeOfRecord: ReadonlyArray<ResidencePeriod>;
  readonly id: Scalars['ID']['output'];
  readonly name: Scalars['String']['output'];
  /** Hourly rate or monthly salary, by the first day it applies. */
  readonly pay: ReadonlyArray<AmountPeriod>;
  readonly payKind: PayKind;
  readonly worksites: ReadonlyArray<WorksitePeriod>;
};

export type EmployeeDefinition = 'SECTION_105H' | 'SECTION_4980H';

export type EmployeeDefinitions = {
  readonly __typename?: 'EmployeeDefinitions';
  readonly fullTime: EmployeeDefinition;
  readonly partTime: EmployeeDefinition;
  readonly seasonal: EmployeeDefinition;
};

export type EmployeeTestStamp = {
  readonly __typename?: 'EmployeeTestStamp';
  readonly age: AgeStamp;
  readonly effectiveFrom: Scalars['Date']['output'];
  readonly effectiveTo: Scalars['Date']['output'];
  readonly engineVersion: Scalars['String']['output'];
  readonly incomeMeasure: Scalars['String']['output'];
  /** Null when no premium was found. */
  readonly lcsp?: Maybe<DerivedPremiumStamp>;
  readonly location: LocationStamp;
  readonly parameterVersion: Scalars['String']['output'];
  readonly percentage?: Maybe<PercentageStamp>;
  readonly planYearStartsOn: Scalars['Date']['output'];
  readonly policy: PolicyStamp;
  readonly safeHarbor: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
};

export type EmploymentPeriod = {
  readonly __typename?: 'EmploymentPeriod';
  readonly bargainingUnit?: Maybe<Scalars['String']['output']>;
  readonly from: Scalars['Date']['output'];
  readonly fullTime: Scalars['Boolean']['output'];
  readonly inWaitingPeriod: Scalars['Boolean']['output'];
  readonly nonResidentAlien: Scalars['Boolean']['output'];
  readonly salaried: Scalars['Boolean']['output'];
  readonly seasonal: Scalars['Boolean']['output'];
  readonly temporaryPlacement: Scalars['Boolean']['output'];
};

export type ExcludedPlan = {
  readonly __typename?: 'ExcludedPlan';
  readonly issuerId: Scalars['String']['output'];
  readonly metalLevel: Scalars['String']['output'];
  readonly name: Scalars['String']['output'];
  readonly planId: Scalars['String']['output'];
  readonly reason: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
  readonly variantId: Scalars['ID']['output'];
  readonly variation: Scalars['String']['output'];
};

export type Exclusion = {
  readonly __typename?: 'Exclusion';
  readonly reason: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

/** A part of a result that has no amount, and why. */
export type Gap = {
  readonly __typename?: 'Gap';
  readonly component: Scalars['String']['output'];
  readonly explanation: Scalars['String']['output'];
  readonly reason: Scalars['String']['output'];
  readonly state: ResultState;
};

export type HouseholdMember = {
  readonly __typename?: 'HouseholdMember';
  readonly dateOfBirth: Scalars['Date']['output'];
  readonly relationship: Relationship;
  readonly usesTobacco: Scalars['Boolean']['output'];
};

export type HouseholdPeriod = {
  readonly __typename?: 'HouseholdPeriod';
  readonly from: Scalars['Date']['output'];
  readonly members: ReadonlyArray<HouseholdMember>;
};

export type IncomeProxy = 'FEDERAL_POVERTY_LINE' | 'FORM_W2_WAGES' | 'RATE_OF_PAY';

export type InputProblem = {
  readonly __typename?: 'InputProblem';
  readonly message: Scalars['String']['output'];
  /** The field, such as dependents.0.dateOfBirth. */
  readonly path: Scalars['String']['output'];
};

export type LimitBasis = 'FAMILY_PER_GROUP' | 'INDIVIDUAL';

export type LimitType = 'DEDUCTIBLE' | 'MOOP';

export type LocationBasis =
  /** Remote employees with no site to report to use their residence. */
  'PRIMARY_WORKSITE' | 'RESIDENCE';

export type LocationStamp = {
  readonly __typename?: 'LocationStamp';
  readonly basis: Scalars['String']['output'];
  readonly countyFips: Scalars['String']['output'];
  /** Null when no premium was found for the location. */
  readonly ratingArea?: Maybe<Scalars['Int']['output']>;
  readonly zipCode?: Maybe<Scalars['String']['output']>;
};

export type LookBackBasis = 'CURRENT_MONTH' | 'LOOK_BACK_MONTH';

export type Me = {
  readonly __typename?: 'Me';
  readonly employee: Employee;
  readonly private: PrivateRecord;
};

export type Mutation = {
  readonly __typename?: 'Mutation';
  /** Records that a session began. False when the user has no employer to record it for. */
  readonly recordSignIn: Scalars['Boolean']['output'];
  /** Records that a session ended. False when the user has no employer to record it for. */
  readonly recordSignOut: Scalars['Boolean']['output'];
  /** Changes the employee's own household from a month on, and recalculates. */
  readonly updateMyHousehold: MyHouseholdUpdate;
};

export type MutationUpdateMyHouseholdArgs = {
  input: MyHouseholdInput;
};

/** The three tests are separate results. This one is about the employee's premium tax credit. */
export type MyAffordability = {
  readonly __typename?: 'MyAffordability';
  readonly affordable?: Maybe<Scalars['Boolean']['output']>;
  readonly allowanceMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly consequence?: Maybe<Consequence>;
  readonly gaps: ReadonlyArray<Gap>;
  /** The largest contribution that would still be affordable. */
  readonly highestAffordableMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly label: Scalars['String']['output'];
  /** The lowest-cost silver premium for the employee alone, where the employee lives. */
  readonly lcspMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly premiumTaxCredit: Amount;
  readonly requiredContributionMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly stamp?: Maybe<EmployeeTestStamp>;
  readonly state: ResultState;
  readonly testType: Scalars['String']['output'];
};

export type MyComparison = {
  readonly __typename?: 'MyComparison';
  /** Plans the household may not be shown. */
  readonly excluded: ReadonlyArray<ExcludedPlan>;
  readonly gaps: ReadonlyArray<Gap>;
  /** Every compared plan by name, with its worst case. */
  readonly plans: ReadonlyArray<ComparedPlan>;
  readonly policy?: Maybe<PolicyStamp>;
  readonly premiumBasis?: Maybe<PremiumBasis>;
  /** SHA-256 of the canonical engine result. The browser compares its own with it. */
  readonly resultHash?: Maybe<Scalars['String']['output']>;
  /** How many pairs of plans change places between the scenarios. */
  readonly reversalCount: Scalars['Int']['output'];
  readonly scenarios: ReadonlyArray<ScenarioRanking>;
  /** Unknown when there is no offer or no plan data. The lists are then empty. */
  readonly state: ResultState;
};

export type MyComparisonData = {
  readonly __typename?: 'MyComparisonData';
  /** JSON with exact integers: the county's public plan data and the employee's own inputs. */
  readonly data?: Maybe<Scalars['String']['output']>;
  readonly gaps: ReadonlyArray<Gap>;
  readonly state: ResultState;
};

/** Choices only. The household, the allowance and the eligibility come from the server's records. */
export type MyComparisonInput = {
  readonly decision: OfferDecision;
  readonly month: Scalars['Date']['input'];
  readonly multiplier: Scalars['String']['input'];
  readonly scenarioIds: ReadonlyArray<Scalars['ID']['input']>;
  readonly variation?: InputMaybe<PlanVariation>;
};

/** Facts from a month on. The dependents replace those of later months too. */
export type MyHouseholdInput = {
  readonly annualIncomeCents: Scalars['Cents']['input'];
  readonly dependents: ReadonlyArray<DependentInput>;
  /** The first day of a month. */
  readonly from: Scalars['Date']['input'];
  /** Whether the employee uses tobacco. */
  readonly usesTobacco: Scalars['Boolean']['input'];
};

export type MyHouseholdUpdate = {
  readonly __typename?: 'MyHouseholdUpdate';
  /** Recalculated for the month from which the change applies. */
  readonly affordability: MyAffordability;
  readonly offer: MyOffer;
  readonly private: PrivateRecord;
  readonly problems: ReadonlyArray<InputProblem>;
  /** False when a problem kept it from being saved. Nothing has then changed. */
  readonly saved: Scalars['Boolean']['output'];
};

/** The third test. It is an illustration and says nothing about affordability. */
export type MyNetCost = {
  readonly __typename?: 'MyNetCost';
  readonly allowanceUsedMonthly: Amount;
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly decision: OfferDecision;
  readonly grossMonthly: Amount;
  readonly label: Scalars['String']['output'];
  /** Months from the first day of coverage to December. */
  readonly monthsInAnnual?: Maybe<Scalars['Int']['output']>;
  readonly netAnnual: Amount;
  readonly netMonthly: Amount;
  readonly stamp?: Maybe<NetCostStamp>;
  readonly testType: Scalars['String']['output'];
  readonly variantId: Scalars['ID']['output'];
};

export type MyNetCostInput = {
  readonly decision: OfferDecision;
  readonly month: Scalars['Date']['input'];
  readonly variantId: Scalars['ID']['input'];
  readonly variation?: InputMaybe<PlanVariation>;
};

export type MyOffer = {
  readonly __typename?: 'MyOffer';
  /** Fixed for the plan year on the first day the offer covers. */
  readonly age?: Maybe<Scalars['Int']['output']>;
  readonly className?: Maybe<Scalars['String']['output']>;
  /** On the employer's record. The employee's own household may differ. */
  readonly dependentCount?: Maybe<Scalars['Int']['output']>;
  /** For the employee with the dependents on the employer's record. */
  readonly householdMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly policy?: Maybe<PolicyStamp>;
  /** For the employee alone. */
  readonly selfOnlyMonthly?: Maybe<Scalars['Cents']['output']>;
  /** The first month in the plan year that the offer covers. */
  readonly startsOn?: Maybe<Scalars['Date']['output']>;
  readonly state: OfferState;
};

export type MyPlanDetail = {
  readonly __typename?: 'MyPlanDetail';
  readonly evaluation?: Maybe<PlanEvaluation>;
  /** Set when the household may not be shown the plan. There is then no evaluation. */
  readonly excluded?: Maybe<Exclusion>;
  readonly gaps: ReadonlyArray<Gap>;
  readonly plan: Plan;
  readonly policy?: Maybe<PolicyStamp>;
  readonly premiumBasis?: Maybe<PremiumBasis>;
  readonly resultHash?: Maybe<Scalars['String']['output']>;
  readonly scenario: Scenario;
  readonly state: ResultState;
};

export type MyPlanDetailInput = {
  readonly decision: OfferDecision;
  readonly month: Scalars['Date']['input'];
  readonly multiplier: Scalars['String']['input'];
  readonly scenarioId: Scalars['ID']['input'];
  readonly variation?: InputMaybe<PlanVariation>;
};

export type NetCostStamp = {
  readonly __typename?: 'NetCostStamp';
  readonly ageOn: Scalars['Date']['output'];
  readonly countyFips?: Maybe<Scalars['String']['output']>;
  readonly dataLabel: Scalars['String']['output'];
  readonly datasetVersionId?: Maybe<Scalars['String']['output']>;
  readonly effectiveFrom: Scalars['Date']['output'];
  readonly effectiveTo: Scalars['Date']['output'];
  readonly engineVersion: Scalars['String']['output'];
  readonly lcsp: Scalars['String']['output'];
  readonly parameterVersion: Scalars['String']['output'];
  readonly percentage: Scalars['String']['output'];
  readonly planYearStartsOn: Scalars['Date']['output'];
  readonly policy: PolicyStamp;
  readonly ratingArea?: Maybe<Scalars['Int']['output']>;
  readonly safeHarbor: Scalars['String']['output'];
};

export type OfferDecision = 'ACCEPTED' | 'OPTED_OUT';

export type OfferState =
  /** The employee's class is not offered the ICHRA. */
  | 'NOT_OFFERED'
  /** No class of the terms fits the employee's record. */
  | 'NO_CLASS'
  /** The employer has published no terms for the plan year. */
  | 'NO_PUBLISHED_POLICY'
  | 'OFFERED';

export type OfficialPremiumStamp = {
  readonly __typename?: 'OfficialPremiumStamp';
  readonly label: Scalars['String']['output'];
  readonly planYear: Scalars['Int']['output'];
  readonly publishedOn: Scalars['Date']['output'];
  readonly ratesAsOf: Scalars['Date']['output'];
  readonly tableVersionId: Scalars['String']['output'];
};

export type PayKind = 'HOURLY' | 'SALARIED';

export type PercentageStamp = {
  readonly __typename?: 'PercentageStamp';
  readonly parameterId: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  /** An exact fraction. */
  readonly value: Scalars['String']['output'];
};

export type Plan = {
  readonly __typename?: 'Plan';
  readonly issuerId: Scalars['String']['output'];
  readonly metalLevel: Scalars['String']['output'];
  readonly name: Scalars['String']['output'];
  readonly planId: Scalars['String']['output'];
  readonly variantId: Scalars['ID']['output'];
  readonly variation: Scalars['String']['output'];
};

export type PlanEvaluation = {
  readonly __typename?: 'PlanEvaluation';
  readonly allowedCents: Scalars['Cents']['output'];
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly coinsurance: Amount;
  readonly copay: Amount;
  readonly deductible: Amount;
  readonly lines: ReadonlyArray<ServiceLine>;
  readonly nonCoveredSpending: Amount;
  readonly nonQualifyingCostSharing: Amount;
  readonly planPayment: Amount;
  readonly premium: PlanPremium;
  readonly qualifyingCostSharing: Amount;
  readonly stamp: ResultStamp;
  readonly totalHouseholdExpenditure: Amount;
  readonly worstCase?: Maybe<WorstCase>;
};

export type PlanPremium = {
  readonly __typename?: 'PlanPremium';
  readonly allowanceUsedMonthly: Amount;
  readonly grossMonthly: Amount;
  /** From the first month of coverage to December. */
  readonly months?: Maybe<Scalars['Int']['output']>;
  readonly netAnnual: Amount;
  readonly netMonthly: Amount;
};

/** A plan variation that an Exchange determined for the household. */
export type PlanVariation =
  'LIMITED_COST_SHARING' | 'SILVER_73' | 'SILVER_87' | 'SILVER_94' | 'ZERO_COST_SHARING';

export type PlanYearType = 'CALENDAR' | 'NON_CALENDAR';

export type PlatformRole = 'DATA_STEWARD' | 'PLATFORM_ADMIN';

export type PolicyClass = {
  readonly __typename?: 'PolicyClass';
  readonly allowances: ReadonlyArray<Allowance>;
  readonly criteria: ReadonlyArray<ClassCriterion>;
  readonly groupPlanOffered: Scalars['Boolean']['output'];
  /** Set when only employees hired from this date are offered the ICHRA. */
  readonly ichraForHiresFrom?: Maybe<Scalars['Date']['output']>;
  readonly ichraOffered: Scalars['Boolean']['output'];
  readonly id: Scalars['ID']['output'];
  /** How many employees were promised an amount outside the schedule. */
  readonly individualAmounts: Scalars['Int']['output'];
  readonly name: Scalars['String']['output'];
};

/** The version of an employer's ICHRA terms that a result used. */
export type PolicyStamp = {
  readonly __typename?: 'PolicyStamp';
  readonly planYearStartsOn: Scalars['Date']['output'];
  readonly planYearType: PlanYearType;
  readonly publishedAt: Scalars['String']['output'];
  readonly version: Scalars['Int']['output'];
};

export type PremiumBasis =
  | 'AFTER_ALLOWANCE'
  | 'WITHOUT_ALLOWANCE'
  /** A premium tax credit may apply. Its amount is not estimated, so it is left out. */
  | 'WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT';

/** Visible to the employee alone. No employer role can read it. */
export type PrivateRecord = {
  readonly __typename?: 'PrivateRecord';
  readonly householdIncome: ReadonlyArray<AmountPeriod>;
  readonly householdMembers: ReadonlyArray<HouseholdPeriod>;
  readonly residence: ReadonlyArray<ResidencePeriod>;
};

export type PublishedPolicy = {
  readonly __typename?: 'PublishedPolicy';
  readonly classes: ReadonlyArray<PolicyClass>;
  readonly definitions: EmployeeDefinitions;
  readonly employeesExpected: Scalars['Int']['output'];
  readonly lookBack: LookBackBasis;
  readonly povertyGuidelineYear: Scalars['Int']['output'];
  /** Full-time employees with equivalents in the calendar year before. */
  readonly precedingYearFullTimeEquivalents: Scalars['Int']['output'];
  readonly stamp: PolicyStamp;
  readonly validation: ClassValidation;
};

export type Query = {
  readonly __typename?: 'Query';
  /** How many employees of each class meet each safe harbor. */
  readonly classSummary: ClassSummary;
  /** Scenarios and price multipliers that a comparison can use. */
  readonly comparisonOptions: ComparisonOptions;
  /** One employee of the employer. Null when the id does not name one. */
  readonly employee?: Maybe<Employee>;
  /** The employer's employees, with payroll data only. */
  readonly employees: ReadonlyArray<Employee>;
  /** The signed-in employee's own record. */
  readonly me: Me;
  /** The premium tax credit test for one month. It uses household income, so only the employee sees it. */
  readonly myAffordability: MyAffordability;
  /** Plans in order of cost within each scenario. There is no order across scenarios. */
  readonly myComparison: MyComparison;
  /** Everything the browser needs to calculate the same comparison itself. */
  readonly myComparisonData: MyComparisonData;
  /** What a plan the employee names would cost after the allowance. It determines nothing. */
  readonly myNetCost: MyNetCost;
  /** What the published ICHRA terms offer the employee, as of the first month it covers in the year. */
  readonly myOffer: MyOffer;
  /** One plan in one scenario, service by service. Null when the county has no such plan. */
  readonly myPlanDetail?: Maybe<MyPlanDetail>;
  /** Whether two plans change places between scenarios. */
  readonly myReversal?: Maybe<Reversal>;
  /** The ICHRA terms in force for a plan year. Null when none are published. */
  readonly publishedPolicy?: Maybe<PublishedPolicy>;
  /** Identifies the running API build. */
  readonly serviceInfo: ServiceInfo;
  /** The signed-in user, with their employer and role if they have one. */
  readonly viewer: Viewer;
  /**
   * The safe-harbor test for every employee, for each requested proxy and location. The results stand
   * next to each other and are never combined.
   */
  readonly workforceSafeHarbors: WorkforceSafeHarbors;
};

export type QueryClassSummaryArgs = {
  month: Scalars['Date']['input'];
};

export type QueryEmployeeArgs = {
  id: Scalars['ID']['input'];
};

export type QueryMyAffordabilityArgs = {
  month: Scalars['Date']['input'];
};

export type QueryMyComparisonArgs = {
  input: MyComparisonInput;
};

export type QueryMyComparisonDataArgs = {
  month: Scalars['Date']['input'];
};

export type QueryMyNetCostArgs = {
  input: MyNetCostInput;
};

export type QueryMyOfferArgs = {
  planYear: Scalars['Int']['input'];
};

export type QueryMyPlanDetailArgs = {
  input: MyPlanDetailInput;
  variantId: Scalars['ID']['input'];
};

export type QueryMyReversalArgs = {
  first: Scalars['ID']['input'];
  input: MyComparisonInput;
  second: Scalars['ID']['input'];
};

export type QueryPublishedPolicyArgs = {
  planYear: Scalars['Int']['input'];
};

export type QueryWorkforceSafeHarborsArgs = {
  employeeIds?: InputMaybe<ReadonlyArray<Scalars['ID']['input']>>;
  locationBases: ReadonlyArray<LocationBasis>;
  month: Scalars['Date']['input'];
  proxies: ReadonlyArray<IncomeProxy>;
};

export type RankedPlan = {
  readonly __typename?: 'RankedPlan';
  /** Plans with equal totals share a rank. */
  readonly rank: Scalars['Int']['output'];
  readonly totalCents: Scalars['Cents']['output'];
  readonly variantId: Scalars['ID']['output'];
};

export type Relationship = 'CHILD' | 'SELF' | 'SPOUSE';

export type ResidencePeriod = {
  readonly __typename?: 'ResidencePeriod';
  readonly countyFips: Scalars['String']['output'];
  readonly from: Scalars['Date']['output'];
  readonly zipCode?: Maybe<Scalars['String']['output']>;
};

export type ResultStamp = {
  readonly __typename?: 'ResultStamp';
  readonly allowedAmountMultiplier: Scalars['String']['output'];
  readonly datasetVersionId: Scalars['String']['output'];
  readonly engineVersion: Scalars['String']['output'];
  readonly mappingVersion: Scalars['String']['output'];
  readonly parameterVersion: Scalars['String']['output'];
  readonly planYear: Scalars['Int']['output'];
  readonly scenarioId: Scalars['String']['output'];
  readonly scenarioVersion: Scalars['Int']['output'];
};

/** How complete a result is. An amount that is not known is never shown as zero. */
export type ResultState =
  | 'KNOWN'
  /** Some parts have no amount. What is known is a lower bound. */
  | 'PARTIAL'
  /** The data or the inputs do not say. */
  | 'UNKNOWN'
  /** BenefitIQ does not calculate this case. */
  | 'UNSUPPORTED';

export type Reversal = {
  readonly __typename?: 'Reversal';
  readonly first: Scalars['ID']['output'];
  readonly firstCostsLessIn: ReadonlyArray<Scalars['ID']['output']>;
  /** The two cost the same, or one of them has no complete total. */
  readonly notOrderedIn: ReadonlyArray<Scalars['ID']['output']>;
  readonly reverses: Scalars['Boolean']['output'];
  readonly second: Scalars['ID']['output'];
  readonly secondCostsLessIn: ReadonlyArray<Scalars['ID']['output']>;
};

/** Counts of employees offered the ICHRA. Each one is in exactly one of them. */
export type SafeHarborCounts = {
  readonly __typename?: 'SafeHarborCounts';
  readonly locationBasis: LocationBasis;
  readonly met: Scalars['Int']['output'];
  readonly notApplicable: Scalars['Int']['output'];
  readonly notMet: Scalars['Int']['output'];
  readonly proxy: IncomeProxy;
  /** Includes cases that are not calculated. */
  readonly unknown: Scalars['Int']['output'];
};

/** The second test. It is about one safe harbor of the employer, for one employee and month. */
export type SafeHarborResult = {
  readonly __typename?: 'SafeHarborResult';
  readonly allowanceMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly explanation?: Maybe<Scalars['String']['output']>;
  readonly gaps: ReadonlyArray<Gap>;
  /** The largest contribution that would still meet the safe harbor. */
  readonly highestPassingMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly label: Scalars['String']['output'];
  /** From the CMS look-up table for employers. */
  readonly lcspMonthly?: Maybe<Scalars['Cents']['output']>;
  readonly locationBasis: LocationBasis;
  readonly proxy: IncomeProxy;
  readonly requiredContributionMonthly?: Maybe<Scalars['Cents']['output']>;
  /** Null when the employee's record cannot be read. */
  readonly stamp?: Maybe<SafeHarborStamp>;
  readonly state: SafeHarborState;
  readonly testType: Scalars['String']['output'];
};

export type SafeHarborRow = {
  readonly __typename?: 'SafeHarborRow';
  readonly className?: Maybe<Scalars['String']['output']>;
  readonly employee: Employee;
  /** Empty when the employee is not offered the ICHRA in the month. */
  readonly results: ReadonlyArray<SafeHarborResult>;
  /** Null when the employee is not offered the ICHRA in the month. */
  readonly selfOnlyMonthly?: Maybe<Scalars['Cents']['output']>;
};

export type SafeHarborStamp = {
  readonly __typename?: 'SafeHarborStamp';
  readonly age: AgeStamp;
  readonly effectiveFrom: Scalars['Date']['output'];
  readonly effectiveTo: Scalars['Date']['output'];
  readonly engineVersion: Scalars['String']['output'];
  /** Null when no premium was found. */
  readonly lcsp?: Maybe<OfficialPremiumStamp>;
  readonly location: LocationStamp;
  readonly lookBackBasis: LookBackBasis;
  readonly parameterVersion: Scalars['String']['output'];
  readonly percentage?: Maybe<PercentageStamp>;
  readonly planYearStartsOn: Scalars['Date']['output'];
  readonly premiumMonth: Scalars['Date']['output'];
  readonly proxyParameterId?: Maybe<Scalars['String']['output']>;
  readonly proxySource: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  /** Final only after the year ends. Until then the wages are a projection. */
  readonly wages?: Maybe<WagesStatus>;
};

export type SafeHarborState =
  | 'MET'
  /** The rule does not cover the employee or the employer. */
  | 'NOT_APPLICABLE'
  | 'NOT_MET'
  | 'UNKNOWN'
  | 'UNSUPPORTED';

export type Scenario = {
  readonly __typename?: 'Scenario';
  readonly id: Scalars['ID']['output'];
  readonly label: Scalars['String']['output'];
  readonly source: Scalars['String']['output'];
  readonly title: Scalars['String']['output'];
  readonly version: Scalars['Int']['output'];
};

/** The order holds for this scenario only. */
export type ScenarioRanking = {
  readonly __typename?: 'ScenarioRanking';
  readonly assumptions: ReadonlyArray<Assumption>;
  readonly ranked: ReadonlyArray<RankedPlan>;
  readonly scenario: Scenario;
  readonly stamp: ResultStamp;
  /** Plans without a complete total. */
  readonly unranked: ReadonlyArray<UnrankedPlan>;
};

export type ServiceInfo = {
  readonly __typename?: 'ServiceInfo';
  readonly name: Scalars['String']['output'];
  readonly version: Scalars['String']['output'];
};

export type ServiceLine = {
  readonly __typename?: 'ServiceLine';
  /** The deductible and the out-of-pocket maximum after the service. */
  readonly accumulators: ReadonlyArray<Accumulator>;
  readonly allowedAmountIsAssumed: Scalars['Boolean']['output'];
  readonly allowedAmountSource: Scalars['String']['output'];
  /** An assumption about the price, and not a price of any provider. */
  readonly allowedCents: Scalars['Cents']['output'];
  /** The benefit in the plan files whose terms were used. */
  readonly benefit?: Maybe<Scalars['String']['output']>;
  readonly coinsurance: Amount;
  readonly copay: Amount;
  readonly coverage: CoverageStatus;
  readonly deductible: Amount;
  /** The plan filed text about this benefit that BenefitIQ does not read. */
  readonly hasUnreadExplanation: Scalars['Boolean']['output'];
  readonly id: Scalars['ID']['output'];
  readonly nonCovered: Amount;
  readonly nonQualifying: Amount;
  readonly planPayment: Amount;
  /** Counts toward the in-network out-of-pocket maximum. */
  readonly qualifying: Amount;
  readonly service: Scalars['String']['output'];
  readonly unit: Scalars['String']['output'];
  readonly units: Scalars['Int']['output'];
};

export type Tenant = {
  readonly __typename?: 'Tenant';
  readonly name: Scalars['String']['output'];
};

export type TenantRole = 'EMPLOYEE' | 'EMPLOYER_ADMIN' | 'EMPLOYER_APPROVER' | 'EMPLOYER_VIEWER';

export type UnrankedPlan = {
  readonly __typename?: 'UnrankedPlan';
  readonly gaps: ReadonlyArray<Gap>;
  readonly state: ResultState;
  readonly variantId: Scalars['ID']['output'];
};

export type User = {
  readonly __typename?: 'User';
  readonly displayName: Scalars['String']['output'];
};

export type Viewer = {
  readonly __typename?: 'Viewer';
  readonly role?: Maybe<TenantRole>;
  readonly tenant?: Maybe<Tenant>;
  readonly user: User;
};

export type WagesStatus = 'FINAL' | 'PROJECTED';

export type WorkforceSafeHarbors = {
  readonly __typename?: 'WorkforceSafeHarbors';
  readonly gaps: ReadonlyArray<Gap>;
  readonly month: Scalars['Date']['output'];
  /** What an unmet safe harbor does and does not mean. */
  readonly notice: Scalars['String']['output'];
  readonly policy?: Maybe<PolicyStamp>;
  readonly rows: ReadonlyArray<SafeHarborRow>;
  /** Unknown when there are no published terms. There are then no rows. */
  readonly state: ResultState;
};

export type WorksitePeriod = {
  readonly __typename?: 'WorksitePeriod';
  readonly countyFips?: Maybe<Scalars['String']['output']>;
  readonly from: Scalars['Date']['output'];
  /** Null for remote work with no site to report to. */
  readonly name?: Maybe<Scalars['String']['output']>;
};

/** Net premiums plus the in-network out-of-pocket maximum. It is not a cap on spending. */
export type WorstCase = {
  readonly __typename?: 'WorstCase';
  readonly bound: Amount;
  /** Costs that the amount leaves out. */
  readonly exclusions: ReadonlyArray<WorstCaseExclusion>;
  readonly limitBasis: LimitBasis;
  readonly netPremium: Amount;
  readonly outOfPocketMaximum: Amount;
};

export type WorstCaseExclusion = {
  readonly __typename?: 'WorstCaseExclusion';
  /** Benefits of the plan that it concerns, if it names any. */
  readonly benefits: ReadonlyArray<Scalars['String']['output']>;
  readonly id: Scalars['String']['output'];
  readonly statement: Scalars['String']['output'];
};

export type ResolverTypeWrapper<T> = Promise<T> | T;

export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<
  TResult,
  TParent = Record<PropertyKey, never>,
  TContext = Record<PropertyKey, never>,
  TArgs = Record<PropertyKey, never>,
> =
  | ResolverFn<TResult, TParent, TContext, TArgs>
  | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo,
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo,
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo,
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<
  TResult,
  TKey extends string,
  TParent,
  TContext,
  TArgs,
> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<
  TResult,
  TKey extends string,
  TParent = Record<PropertyKey, never>,
  TContext = Record<PropertyKey, never>,
  TArgs = Record<PropertyKey, never>,
> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<
  TTypes,
  TParent = Record<PropertyKey, never>,
  TContext = Record<PropertyKey, never>,
> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo,
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<
  T = Record<PropertyKey, never>,
  TContext = Record<PropertyKey, never>,
> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<
  TResult = Record<PropertyKey, never>,
  TParent = Record<PropertyKey, never>,
  TContext = Record<PropertyKey, never>,
  TArgs = Record<PropertyKey, never>,
> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo,
) => TResult | Promise<TResult>;

/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = {
  Access: Access;
  Accumulator: ResolverTypeWrapper<Accumulator>;
  AccumulatorOwner: AccumulatorOwner;
  AgeStamp: ResolverTypeWrapper<AgeStamp>;
  Allowance: ResolverTypeWrapper<Allowance>;
  Amount: ResolverTypeWrapper<Amount>;
  AmountPeriod: ResolverTypeWrapper<AmountPeriod>;
  AnnualWages: ResolverTypeWrapper<AnnualWages>;
  Assumption: ResolverTypeWrapper<Assumption>;
  BenefitScope: BenefitScope;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  Cents: ResolverTypeWrapper<Scalars['Cents']['output']>;
  ClassCounts: ResolverTypeWrapper<ClassCounts>;
  ClassCriterion: ResolverTypeWrapper<ClassCriterion>;
  ClassRule: ResolverTypeWrapper<ClassRule>;
  ClassSummary: ResolverTypeWrapper<ClassSummary>;
  ClassValidation: ResolverTypeWrapper<
    Omit<ClassValidation, 'violations'> & {
      violations: ReadonlyArray<ResolversTypes['ClassViolation']>;
    }
  >;
  ClassViolation: ResolverTypeWrapper<ViolationSource>;
  ComparedPlan: ResolverTypeWrapper<ComparedPlan>;
  ComparisonOptions: ResolverTypeWrapper<ComparisonOptions>;
  Consequence: ResolverTypeWrapper<Consequence>;
  CountPeriod: ResolverTypeWrapper<CountPeriod>;
  CoverageStatus: CoverageStatus;
  Date: ResolverTypeWrapper<Scalars['Date']['output']>;
  DependentInput: DependentInput;
  DependentRelationship: DependentRelationship;
  DerivedPremiumStamp: ResolverTypeWrapper<DerivedPremiumStamp>;
  Employee: ResolverTypeWrapper<EmployeeRow>;
  EmployeeDefinition: EmployeeDefinition;
  EmployeeDefinitions: ResolverTypeWrapper<EmployeeDefinitions>;
  EmployeeTestStamp: ResolverTypeWrapper<EmployeeTestStamp>;
  EmploymentPeriod: ResolverTypeWrapper<EmploymentPeriod>;
  ExcludedPlan: ResolverTypeWrapper<ExcludedPlan>;
  Exclusion: ResolverTypeWrapper<Exclusion>;
  Gap: ResolverTypeWrapper<Gap>;
  HouseholdMember: ResolverTypeWrapper<HouseholdMember>;
  HouseholdPeriod: ResolverTypeWrapper<HouseholdPeriod>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  IncomeProxy: IncomeProxy;
  InputProblem: ResolverTypeWrapper<InputProblem>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  LimitBasis: LimitBasis;
  LimitType: LimitType;
  LocationBasis: LocationBasis;
  LocationStamp: ResolverTypeWrapper<LocationStamp>;
  LookBackBasis: LookBackBasis;
  Me: ResolverTypeWrapper<Omit<Me, 'employee'> & { employee: ResolversTypes['Employee'] }>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  MyAffordability: ResolverTypeWrapper<MyAffordability>;
  MyComparison: ResolverTypeWrapper<MyComparison>;
  MyComparisonData: ResolverTypeWrapper<MyComparisonData>;
  MyComparisonInput: MyComparisonInput;
  MyHouseholdInput: MyHouseholdInput;
  MyHouseholdUpdate: ResolverTypeWrapper<MyHouseholdUpdate>;
  MyNetCost: ResolverTypeWrapper<MyNetCost>;
  MyNetCostInput: MyNetCostInput;
  MyOffer: ResolverTypeWrapper<MyOffer>;
  MyPlanDetail: ResolverTypeWrapper<MyPlanDetail>;
  MyPlanDetailInput: MyPlanDetailInput;
  NetCostStamp: ResolverTypeWrapper<NetCostStamp>;
  OfferDecision: OfferDecision;
  OfferState: OfferState;
  OfficialPremiumStamp: ResolverTypeWrapper<OfficialPremiumStamp>;
  PayKind: PayKind;
  PercentageStamp: ResolverTypeWrapper<PercentageStamp>;
  Plan: ResolverTypeWrapper<Plan>;
  PlanEvaluation: ResolverTypeWrapper<PlanEvaluation>;
  PlanPremium: ResolverTypeWrapper<PlanPremium>;
  PlanVariation: PlanVariation;
  PlanYearType: PlanYearType;
  PlatformRole: PlatformRole;
  PolicyClass: ResolverTypeWrapper<PolicyClass>;
  PolicyStamp: ResolverTypeWrapper<PolicyStamp>;
  PremiumBasis: PremiumBasis;
  PrivateRecord: ResolverTypeWrapper<PrivateRecord>;
  PublishedPolicy: ResolverTypeWrapper<
    Omit<PublishedPolicy, 'validation'> & { validation: ResolversTypes['ClassValidation'] }
  >;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  RankedPlan: ResolverTypeWrapper<RankedPlan>;
  Relationship: Relationship;
  ResidencePeriod: ResolverTypeWrapper<ResidencePeriod>;
  ResultStamp: ResolverTypeWrapper<ResultStamp>;
  ResultState: ResultState;
  Reversal: ResolverTypeWrapper<Reversal>;
  SafeHarborCounts: ResolverTypeWrapper<SafeHarborCounts>;
  SafeHarborResult: ResolverTypeWrapper<SafeHarborResult>;
  SafeHarborRow: ResolverTypeWrapper<SafeHarborRowSource>;
  SafeHarborStamp: ResolverTypeWrapper<SafeHarborStamp>;
  SafeHarborState: SafeHarborState;
  Scenario: ResolverTypeWrapper<Scenario>;
  ScenarioRanking: ResolverTypeWrapper<ScenarioRanking>;
  ServiceInfo: ResolverTypeWrapper<ServiceInfo>;
  ServiceLine: ResolverTypeWrapper<ServiceLine>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  Tenant: ResolverTypeWrapper<Tenant>;
  TenantRole: TenantRole;
  UnrankedPlan: ResolverTypeWrapper<UnrankedPlan>;
  User: ResolverTypeWrapper<User>;
  Viewer: ResolverTypeWrapper<Viewer>;
  WagesStatus: WagesStatus;
  WorkforceSafeHarbors: ResolverTypeWrapper<
    Omit<WorkforceSafeHarbors, 'rows'> & { rows: ReadonlyArray<ResolversTypes['SafeHarborRow']> }
  >;
  WorksitePeriod: ResolverTypeWrapper<WorksitePeriod>;
  WorstCase: ResolverTypeWrapper<WorstCase>;
  WorstCaseExclusion: ResolverTypeWrapper<WorstCaseExclusion>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  Accumulator: Accumulator;
  AgeStamp: AgeStamp;
  Allowance: Allowance;
  Amount: Amount;
  AmountPeriod: AmountPeriod;
  AnnualWages: AnnualWages;
  Assumption: Assumption;
  Boolean: Scalars['Boolean']['output'];
  Cents: Scalars['Cents']['output'];
  ClassCounts: ClassCounts;
  ClassCriterion: ClassCriterion;
  ClassRule: ClassRule;
  ClassSummary: ClassSummary;
  ClassValidation: Omit<ClassValidation, 'violations'> & {
    violations: ReadonlyArray<ResolversParentTypes['ClassViolation']>;
  };
  ClassViolation: ViolationSource;
  ComparedPlan: ComparedPlan;
  ComparisonOptions: ComparisonOptions;
  Consequence: Consequence;
  CountPeriod: CountPeriod;
  Date: Scalars['Date']['output'];
  DependentInput: DependentInput;
  DerivedPremiumStamp: DerivedPremiumStamp;
  Employee: EmployeeRow;
  EmployeeDefinitions: EmployeeDefinitions;
  EmployeeTestStamp: EmployeeTestStamp;
  EmploymentPeriod: EmploymentPeriod;
  ExcludedPlan: ExcludedPlan;
  Exclusion: Exclusion;
  Gap: Gap;
  HouseholdMember: HouseholdMember;
  HouseholdPeriod: HouseholdPeriod;
  ID: Scalars['ID']['output'];
  InputProblem: InputProblem;
  Int: Scalars['Int']['output'];
  LocationStamp: LocationStamp;
  Me: Omit<Me, 'employee'> & { employee: ResolversParentTypes['Employee'] };
  Mutation: Record<PropertyKey, never>;
  MyAffordability: MyAffordability;
  MyComparison: MyComparison;
  MyComparisonData: MyComparisonData;
  MyComparisonInput: MyComparisonInput;
  MyHouseholdInput: MyHouseholdInput;
  MyHouseholdUpdate: MyHouseholdUpdate;
  MyNetCost: MyNetCost;
  MyNetCostInput: MyNetCostInput;
  MyOffer: MyOffer;
  MyPlanDetail: MyPlanDetail;
  MyPlanDetailInput: MyPlanDetailInput;
  NetCostStamp: NetCostStamp;
  OfficialPremiumStamp: OfficialPremiumStamp;
  PercentageStamp: PercentageStamp;
  Plan: Plan;
  PlanEvaluation: PlanEvaluation;
  PlanPremium: PlanPremium;
  PolicyClass: PolicyClass;
  PolicyStamp: PolicyStamp;
  PrivateRecord: PrivateRecord;
  PublishedPolicy: Omit<PublishedPolicy, 'validation'> & {
    validation: ResolversParentTypes['ClassValidation'];
  };
  Query: Record<PropertyKey, never>;
  RankedPlan: RankedPlan;
  ResidencePeriod: ResidencePeriod;
  ResultStamp: ResultStamp;
  Reversal: Reversal;
  SafeHarborCounts: SafeHarborCounts;
  SafeHarborResult: SafeHarborResult;
  SafeHarborRow: SafeHarborRowSource;
  SafeHarborStamp: SafeHarborStamp;
  Scenario: Scenario;
  ScenarioRanking: ScenarioRanking;
  ServiceInfo: ServiceInfo;
  ServiceLine: ServiceLine;
  String: Scalars['String']['output'];
  Tenant: Tenant;
  UnrankedPlan: UnrankedPlan;
  User: User;
  Viewer: Viewer;
  WorkforceSafeHarbors: Omit<WorkforceSafeHarbors, 'rows'> & {
    rows: ReadonlyArray<ResolversParentTypes['SafeHarborRow']>;
  };
  WorksitePeriod: WorksitePeriod;
  WorstCase: WorstCase;
  WorstCaseExclusion: WorstCaseExclusion;
};

export type AccessDirectiveArgs = {
  allow: Access;
  platformRoles?: Maybe<ReadonlyArray<PlatformRole>>;
  roles?: Maybe<ReadonlyArray<TenantRole>>;
};

export type AccessDirectiveResolver<
  Result,
  Parent,
  ContextType = RequestContext,
  Args = AccessDirectiveArgs,
> = DirectiveResolverFn<Result, Parent, ContextType, Args>;

export type AccumulatorResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Accumulator'] = ResolversParentTypes['Accumulator'],
> = {
  atLeastCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  atMostCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  limitCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  limitType?: Resolver<ResolversTypes['LimitType'], ParentType, ContextType>;
  owner?: Resolver<ResolversTypes['AccumulatorOwner'], ParentType, ContextType>;
  scope?: Resolver<ResolversTypes['BenefitScope'], ParentType, ContextType>;
};

export type AgeStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['AgeStamp'] = ResolversParentTypes['AgeStamp'],
> = {
  age?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  basis?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  on?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
};

export type AllowanceResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Allowance'] = ResolversParentTypes['Allowance'],
> = {
  dependents?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  fromAge?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  monthlyCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
};

export type AmountResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Amount'] = ResolversParentTypes['Amount'],
> = {
  atLeastCents?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  cents?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type AmountPeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['AmountPeriod'] = ResolversParentTypes['AmountPeriod'],
> = {
  cents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
};

export type AnnualWagesResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['AnnualWages'] = ResolversParentTypes['AnnualWages'],
> = {
  cents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  monthsEmployed?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['WagesStatus'], ParentType, ContextType>;
};

export type AssumptionResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Assumption'] = ResolversParentTypes['Assumption'],
> = {
  basis?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export interface CentsScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['Cents'], any> {
  name: 'Cents';
}

export type ClassCountsResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassCounts'] = ResolversParentTypes['ClassCounts'],
> = {
  className?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  counts?: Resolver<ReadonlyArray<ResolversTypes['SafeHarborCounts']>, ParentType, ContextType>;
  employees?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  offered?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type ClassCriterionResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassCriterion'] =
    ResolversParentTypes['ClassCriterion'],
> = {
  description?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type ClassRuleResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassRule'] = ResolversParentTypes['ClassRule'],
> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ClassSummaryResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassSummary'] = ResolversParentTypes['ClassSummary'],
> = {
  classes?: Resolver<ReadonlyArray<ResolversTypes['ClassCounts']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  month?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  notice?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  policy?: Resolver<Maybe<ResolversTypes['PolicyStamp']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type ClassValidationResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassValidation'] =
    ResolversParentTypes['ClassValidation'],
> = {
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  engineVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  minimumClassSize?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  problems?: Resolver<ReadonlyArray<ResolversTypes['InputProblem']>, ParentType, ContextType>;
  publishable?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  rules?: Resolver<ReadonlyArray<ResolversTypes['ClassRule']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
  violations?: Resolver<ReadonlyArray<ResolversTypes['ClassViolation']>, ParentType, ContextType>;
};

export type ClassViolationResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ClassViolation'] =
    ResolversParentTypes['ClassViolation'],
> = {
  className?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  detail?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  employees?: Resolver<ReadonlyArray<ResolversTypes['Employee']>, ParentType, ContextType>;
  ruleId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ComparedPlanResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ComparedPlan'] = ResolversParentTypes['ComparedPlan'],
> = {
  issuerId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  metalLevel?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  variation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  worstCase?: Resolver<ResolversTypes['WorstCase'], ParentType, ContextType>;
};

export type ComparisonOptionsResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ComparisonOptions'] =
    ResolversParentTypes['ComparisonOptions'],
> = {
  multipliers?: Resolver<ReadonlyArray<ResolversTypes['String']>, ParentType, ContextType>;
  scenarios?: Resolver<ReadonlyArray<ResolversTypes['Scenario']>, ParentType, ContextType>;
};

export type ConsequenceResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Consequence'] = ResolversParentTypes['Consequence'],
> = {
  id?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type CountPeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['CountPeriod'] = ResolversParentTypes['CountPeriod'],
> = {
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
};

export interface DateScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['Date'], any> {
  name: 'Date';
}

export type DerivedPremiumStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['DerivedPremiumStamp'] =
    ResolversParentTypes['DerivedPremiumStamp'],
> = {
  datasetVersionId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planYear?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type EmployeeResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Employee'] = ResolversParentTypes['Employee'],
> = {
  annualWages?: Resolver<ResolversTypes['AnnualWages'], ParentType, ContextType>;
  classes?: Resolver<ReadonlyArray<ResolversTypes['String']>, ParentType, ContextType>;
  dateOfBirth?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  dependentCount?: Resolver<ReadonlyArray<ResolversTypes['CountPeriod']>, ParentType, ContextType>;
  employment?: Resolver<ReadonlyArray<ResolversTypes['EmploymentPeriod']>, ParentType, ContextType>;
  homeOfRecord?: Resolver<
    ReadonlyArray<ResolversTypes['ResidencePeriod']>,
    ParentType,
    ContextType
  >;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  pay?: Resolver<ReadonlyArray<ResolversTypes['AmountPeriod']>, ParentType, ContextType>;
  payKind?: Resolver<ResolversTypes['PayKind'], ParentType, ContextType>;
  worksites?: Resolver<ReadonlyArray<ResolversTypes['WorksitePeriod']>, ParentType, ContextType>;
};

export type EmployeeDefinitionsResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['EmployeeDefinitions'] =
    ResolversParentTypes['EmployeeDefinitions'],
> = {
  fullTime?: Resolver<ResolversTypes['EmployeeDefinition'], ParentType, ContextType>;
  partTime?: Resolver<ResolversTypes['EmployeeDefinition'], ParentType, ContextType>;
  seasonal?: Resolver<ResolversTypes['EmployeeDefinition'], ParentType, ContextType>;
};

export type EmployeeTestStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['EmployeeTestStamp'] =
    ResolversParentTypes['EmployeeTestStamp'],
> = {
  age?: Resolver<ResolversTypes['AgeStamp'], ParentType, ContextType>;
  effectiveFrom?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  effectiveTo?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  engineVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  incomeMeasure?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lcsp?: Resolver<Maybe<ResolversTypes['DerivedPremiumStamp']>, ParentType, ContextType>;
  location?: Resolver<ResolversTypes['LocationStamp'], ParentType, ContextType>;
  parameterVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  percentage?: Resolver<Maybe<ResolversTypes['PercentageStamp']>, ParentType, ContextType>;
  planYearStartsOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  policy?: Resolver<ResolversTypes['PolicyStamp'], ParentType, ContextType>;
  safeHarbor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type EmploymentPeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['EmploymentPeriod'] =
    ResolversParentTypes['EmploymentPeriod'],
> = {
  bargainingUnit?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  fullTime?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  inWaitingPeriod?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  nonResidentAlien?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  salaried?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  seasonal?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  temporaryPlacement?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type ExcludedPlanResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ExcludedPlan'] = ResolversParentTypes['ExcludedPlan'],
> = {
  issuerId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  metalLevel?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  variation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ExclusionResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Exclusion'] = ResolversParentTypes['Exclusion'],
> = {
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type GapResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Gap'] = ResolversParentTypes['Gap'],
> = {
  component?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  explanation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type HouseholdMemberResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['HouseholdMember'] =
    ResolversParentTypes['HouseholdMember'],
> = {
  dateOfBirth?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  relationship?: Resolver<ResolversTypes['Relationship'], ParentType, ContextType>;
  usesTobacco?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type HouseholdPeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['HouseholdPeriod'] =
    ResolversParentTypes['HouseholdPeriod'],
> = {
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  members?: Resolver<ReadonlyArray<ResolversTypes['HouseholdMember']>, ParentType, ContextType>;
};

export type InputProblemResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['InputProblem'] = ResolversParentTypes['InputProblem'],
> = {
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  path?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type LocationStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['LocationStamp'] = ResolversParentTypes['LocationStamp'],
> = {
  basis?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  countyFips?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  ratingArea?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  zipCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type MeResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Me'] = ResolversParentTypes['Me'],
> = {
  employee?: Resolver<ResolversTypes['Employee'], ParentType, ContextType>;
  private?: Resolver<ResolversTypes['PrivateRecord'], ParentType, ContextType>;
};

export type MutationResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation'],
> = {
  recordSignIn?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  recordSignOut?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  updateMyHousehold?: Resolver<
    ResolversTypes['MyHouseholdUpdate'],
    ParentType,
    ContextType,
    RequireFields<MutationUpdateMyHouseholdArgs, 'input'>
  >;
};

export type MyAffordabilityResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyAffordability'] =
    ResolversParentTypes['MyAffordability'],
> = {
  affordable?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  allowanceMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  consequence?: Resolver<Maybe<ResolversTypes['Consequence']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  highestAffordableMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lcspMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  premiumTaxCredit?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  requiredContributionMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  stamp?: Resolver<Maybe<ResolversTypes['EmployeeTestStamp']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
  testType?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type MyComparisonResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyComparison'] = ResolversParentTypes['MyComparison'],
> = {
  excluded?: Resolver<ReadonlyArray<ResolversTypes['ExcludedPlan']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  plans?: Resolver<ReadonlyArray<ResolversTypes['ComparedPlan']>, ParentType, ContextType>;
  policy?: Resolver<Maybe<ResolversTypes['PolicyStamp']>, ParentType, ContextType>;
  premiumBasis?: Resolver<Maybe<ResolversTypes['PremiumBasis']>, ParentType, ContextType>;
  resultHash?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  reversalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  scenarios?: Resolver<ReadonlyArray<ResolversTypes['ScenarioRanking']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type MyComparisonDataResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyComparisonData'] =
    ResolversParentTypes['MyComparisonData'],
> = {
  data?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type MyHouseholdUpdateResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyHouseholdUpdate'] =
    ResolversParentTypes['MyHouseholdUpdate'],
> = {
  affordability?: Resolver<ResolversTypes['MyAffordability'], ParentType, ContextType>;
  offer?: Resolver<ResolversTypes['MyOffer'], ParentType, ContextType>;
  private?: Resolver<ResolversTypes['PrivateRecord'], ParentType, ContextType>;
  problems?: Resolver<ReadonlyArray<ResolversTypes['InputProblem']>, ParentType, ContextType>;
  saved?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type MyNetCostResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyNetCost'] = ResolversParentTypes['MyNetCost'],
> = {
  allowanceUsedMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  decision?: Resolver<ResolversTypes['OfferDecision'], ParentType, ContextType>;
  grossMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  monthsInAnnual?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  netAnnual?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  netMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  stamp?: Resolver<Maybe<ResolversTypes['NetCostStamp']>, ParentType, ContextType>;
  testType?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
};

export type MyOfferResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyOffer'] = ResolversParentTypes['MyOffer'],
> = {
  age?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  className?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  dependentCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  householdMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  policy?: Resolver<Maybe<ResolversTypes['PolicyStamp']>, ParentType, ContextType>;
  selfOnlyMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  startsOn?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['OfferState'], ParentType, ContextType>;
};

export type MyPlanDetailResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['MyPlanDetail'] = ResolversParentTypes['MyPlanDetail'],
> = {
  evaluation?: Resolver<Maybe<ResolversTypes['PlanEvaluation']>, ParentType, ContextType>;
  excluded?: Resolver<Maybe<ResolversTypes['Exclusion']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  plan?: Resolver<ResolversTypes['Plan'], ParentType, ContextType>;
  policy?: Resolver<Maybe<ResolversTypes['PolicyStamp']>, ParentType, ContextType>;
  premiumBasis?: Resolver<Maybe<ResolversTypes['PremiumBasis']>, ParentType, ContextType>;
  resultHash?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  scenario?: Resolver<ResolversTypes['Scenario'], ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type NetCostStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['NetCostStamp'] = ResolversParentTypes['NetCostStamp'],
> = {
  ageOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  countyFips?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  dataLabel?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  datasetVersionId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  effectiveFrom?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  effectiveTo?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  engineVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lcsp?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  parameterVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  percentage?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planYearStartsOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  policy?: Resolver<ResolversTypes['PolicyStamp'], ParentType, ContextType>;
  ratingArea?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  safeHarbor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type OfficialPremiumStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['OfficialPremiumStamp'] =
    ResolversParentTypes['OfficialPremiumStamp'],
> = {
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planYear?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  publishedOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  ratesAsOf?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  tableVersionId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type PercentageStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PercentageStamp'] =
    ResolversParentTypes['PercentageStamp'],
> = {
  parameterId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  value?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type PlanResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Plan'] = ResolversParentTypes['Plan'],
> = {
  issuerId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  metalLevel?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  variation?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type PlanEvaluationResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PlanEvaluation'] =
    ResolversParentTypes['PlanEvaluation'],
> = {
  allowedCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  coinsurance?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  copay?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  deductible?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  lines?: Resolver<ReadonlyArray<ResolversTypes['ServiceLine']>, ParentType, ContextType>;
  nonCoveredSpending?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  nonQualifyingCostSharing?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  planPayment?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  premium?: Resolver<ResolversTypes['PlanPremium'], ParentType, ContextType>;
  qualifyingCostSharing?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  stamp?: Resolver<ResolversTypes['ResultStamp'], ParentType, ContextType>;
  totalHouseholdExpenditure?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  worstCase?: Resolver<Maybe<ResolversTypes['WorstCase']>, ParentType, ContextType>;
};

export type PlanPremiumResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PlanPremium'] = ResolversParentTypes['PlanPremium'],
> = {
  allowanceUsedMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  grossMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  months?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  netAnnual?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  netMonthly?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
};

export type PolicyClassResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PolicyClass'] = ResolversParentTypes['PolicyClass'],
> = {
  allowances?: Resolver<ReadonlyArray<ResolversTypes['Allowance']>, ParentType, ContextType>;
  criteria?: Resolver<ReadonlyArray<ResolversTypes['ClassCriterion']>, ParentType, ContextType>;
  groupPlanOffered?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  ichraForHiresFrom?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  ichraOffered?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  individualAmounts?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type PolicyStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PolicyStamp'] = ResolversParentTypes['PolicyStamp'],
> = {
  planYearStartsOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  planYearType?: Resolver<ResolversTypes['PlanYearType'], ParentType, ContextType>;
  publishedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  version?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type PrivateRecordResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PrivateRecord'] = ResolversParentTypes['PrivateRecord'],
> = {
  householdIncome?: Resolver<
    ReadonlyArray<ResolversTypes['AmountPeriod']>,
    ParentType,
    ContextType
  >;
  householdMembers?: Resolver<
    ReadonlyArray<ResolversTypes['HouseholdPeriod']>,
    ParentType,
    ContextType
  >;
  residence?: Resolver<ReadonlyArray<ResolversTypes['ResidencePeriod']>, ParentType, ContextType>;
};

export type PublishedPolicyResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['PublishedPolicy'] =
    ResolversParentTypes['PublishedPolicy'],
> = {
  classes?: Resolver<ReadonlyArray<ResolversTypes['PolicyClass']>, ParentType, ContextType>;
  definitions?: Resolver<ResolversTypes['EmployeeDefinitions'], ParentType, ContextType>;
  employeesExpected?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  lookBack?: Resolver<ResolversTypes['LookBackBasis'], ParentType, ContextType>;
  povertyGuidelineYear?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  precedingYearFullTimeEquivalents?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  stamp?: Resolver<ResolversTypes['PolicyStamp'], ParentType, ContextType>;
  validation?: Resolver<ResolversTypes['ClassValidation'], ParentType, ContextType>;
};

export type QueryResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query'],
> = {
  classSummary?: Resolver<
    ResolversTypes['ClassSummary'],
    ParentType,
    ContextType,
    RequireFields<QueryClassSummaryArgs, 'month'>
  >;
  comparisonOptions?: Resolver<ResolversTypes['ComparisonOptions'], ParentType, ContextType>;
  employee?: Resolver<
    Maybe<ResolversTypes['Employee']>,
    ParentType,
    ContextType,
    RequireFields<QueryEmployeeArgs, 'id'>
  >;
  employees?: Resolver<ReadonlyArray<ResolversTypes['Employee']>, ParentType, ContextType>;
  me?: Resolver<ResolversTypes['Me'], ParentType, ContextType>;
  myAffordability?: Resolver<
    ResolversTypes['MyAffordability'],
    ParentType,
    ContextType,
    RequireFields<QueryMyAffordabilityArgs, 'month'>
  >;
  myComparison?: Resolver<
    ResolversTypes['MyComparison'],
    ParentType,
    ContextType,
    RequireFields<QueryMyComparisonArgs, 'input'>
  >;
  myComparisonData?: Resolver<
    ResolversTypes['MyComparisonData'],
    ParentType,
    ContextType,
    RequireFields<QueryMyComparisonDataArgs, 'month'>
  >;
  myNetCost?: Resolver<
    ResolversTypes['MyNetCost'],
    ParentType,
    ContextType,
    RequireFields<QueryMyNetCostArgs, 'input'>
  >;
  myOffer?: Resolver<
    ResolversTypes['MyOffer'],
    ParentType,
    ContextType,
    RequireFields<QueryMyOfferArgs, 'planYear'>
  >;
  myPlanDetail?: Resolver<
    Maybe<ResolversTypes['MyPlanDetail']>,
    ParentType,
    ContextType,
    RequireFields<QueryMyPlanDetailArgs, 'input' | 'variantId'>
  >;
  myReversal?: Resolver<
    Maybe<ResolversTypes['Reversal']>,
    ParentType,
    ContextType,
    RequireFields<QueryMyReversalArgs, 'first' | 'input' | 'second'>
  >;
  publishedPolicy?: Resolver<
    Maybe<ResolversTypes['PublishedPolicy']>,
    ParentType,
    ContextType,
    RequireFields<QueryPublishedPolicyArgs, 'planYear'>
  >;
  serviceInfo?: Resolver<ResolversTypes['ServiceInfo'], ParentType, ContextType>;
  viewer?: Resolver<ResolversTypes['Viewer'], ParentType, ContextType>;
  workforceSafeHarbors?: Resolver<
    ResolversTypes['WorkforceSafeHarbors'],
    ParentType,
    ContextType,
    RequireFields<QueryWorkforceSafeHarborsArgs, 'locationBases' | 'month' | 'proxies'>
  >;
};

export type RankedPlanResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['RankedPlan'] = ResolversParentTypes['RankedPlan'],
> = {
  rank?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  totalCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
};

export type ResidencePeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ResidencePeriod'] =
    ResolversParentTypes['ResidencePeriod'],
> = {
  countyFips?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  zipCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type ResultStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ResultStamp'] = ResolversParentTypes['ResultStamp'],
> = {
  allowedAmountMultiplier?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  datasetVersionId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  engineVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  mappingVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  parameterVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  planYear?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  scenarioId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  scenarioVersion?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type ReversalResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Reversal'] = ResolversParentTypes['Reversal'],
> = {
  first?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  firstCostsLessIn?: Resolver<ReadonlyArray<ResolversTypes['ID']>, ParentType, ContextType>;
  notOrderedIn?: Resolver<ReadonlyArray<ResolversTypes['ID']>, ParentType, ContextType>;
  reverses?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  second?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  secondCostsLessIn?: Resolver<ReadonlyArray<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type SafeHarborCountsResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['SafeHarborCounts'] =
    ResolversParentTypes['SafeHarborCounts'],
> = {
  locationBasis?: Resolver<ResolversTypes['LocationBasis'], ParentType, ContextType>;
  met?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  notApplicable?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  notMet?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  proxy?: Resolver<ResolversTypes['IncomeProxy'], ParentType, ContextType>;
  unknown?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type SafeHarborResultResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['SafeHarborResult'] =
    ResolversParentTypes['SafeHarborResult'],
> = {
  allowanceMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  explanation?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  highestPassingMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lcspMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  locationBasis?: Resolver<ResolversTypes['LocationBasis'], ParentType, ContextType>;
  proxy?: Resolver<ResolversTypes['IncomeProxy'], ParentType, ContextType>;
  requiredContributionMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
  stamp?: Resolver<Maybe<ResolversTypes['SafeHarborStamp']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['SafeHarborState'], ParentType, ContextType>;
  testType?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type SafeHarborRowResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['SafeHarborRow'] = ResolversParentTypes['SafeHarborRow'],
> = {
  className?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  employee?: Resolver<ResolversTypes['Employee'], ParentType, ContextType>;
  results?: Resolver<ReadonlyArray<ResolversTypes['SafeHarborResult']>, ParentType, ContextType>;
  selfOnlyMonthly?: Resolver<Maybe<ResolversTypes['Cents']>, ParentType, ContextType>;
};

export type SafeHarborStampResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['SafeHarborStamp'] =
    ResolversParentTypes['SafeHarborStamp'],
> = {
  age?: Resolver<ResolversTypes['AgeStamp'], ParentType, ContextType>;
  effectiveFrom?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  effectiveTo?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  engineVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lcsp?: Resolver<Maybe<ResolversTypes['OfficialPremiumStamp']>, ParentType, ContextType>;
  location?: Resolver<ResolversTypes['LocationStamp'], ParentType, ContextType>;
  lookBackBasis?: Resolver<ResolversTypes['LookBackBasis'], ParentType, ContextType>;
  parameterVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  percentage?: Resolver<Maybe<ResolversTypes['PercentageStamp']>, ParentType, ContextType>;
  planYearStartsOn?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  premiumMonth?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  proxyParameterId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  proxySource?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  wages?: Resolver<Maybe<ResolversTypes['WagesStatus']>, ParentType, ContextType>;
};

export type ScenarioResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Scenario'] = ResolversParentTypes['Scenario'],
> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  title?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  version?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type ScenarioRankingResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ScenarioRanking'] =
    ResolversParentTypes['ScenarioRanking'],
> = {
  assumptions?: Resolver<ReadonlyArray<ResolversTypes['Assumption']>, ParentType, ContextType>;
  ranked?: Resolver<ReadonlyArray<ResolversTypes['RankedPlan']>, ParentType, ContextType>;
  scenario?: Resolver<ResolversTypes['Scenario'], ParentType, ContextType>;
  stamp?: Resolver<ResolversTypes['ResultStamp'], ParentType, ContextType>;
  unranked?: Resolver<ReadonlyArray<ResolversTypes['UnrankedPlan']>, ParentType, ContextType>;
};

export type ServiceInfoResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ServiceInfo'] = ResolversParentTypes['ServiceInfo'],
> = {
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  version?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ServiceLineResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['ServiceLine'] = ResolversParentTypes['ServiceLine'],
> = {
  accumulators?: Resolver<ReadonlyArray<ResolversTypes['Accumulator']>, ParentType, ContextType>;
  allowedAmountIsAssumed?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  allowedAmountSource?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  allowedCents?: Resolver<ResolversTypes['Cents'], ParentType, ContextType>;
  benefit?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  coinsurance?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  copay?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  coverage?: Resolver<ResolversTypes['CoverageStatus'], ParentType, ContextType>;
  deductible?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  hasUnreadExplanation?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  nonCovered?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  nonQualifying?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  planPayment?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  qualifying?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  service?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  unit?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  units?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type TenantResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Tenant'] = ResolversParentTypes['Tenant'],
> = {
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type UnrankedPlanResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['UnrankedPlan'] = ResolversParentTypes['UnrankedPlan'],
> = {
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
  variantId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
};

export type UserResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['User'] = ResolversParentTypes['User'],
> = {
  displayName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ViewerResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['Viewer'] = ResolversParentTypes['Viewer'],
> = {
  role?: Resolver<Maybe<ResolversTypes['TenantRole']>, ParentType, ContextType>;
  tenant?: Resolver<Maybe<ResolversTypes['Tenant']>, ParentType, ContextType>;
  user?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
};

export type WorkforceSafeHarborsResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['WorkforceSafeHarbors'] =
    ResolversParentTypes['WorkforceSafeHarbors'],
> = {
  gaps?: Resolver<ReadonlyArray<ResolversTypes['Gap']>, ParentType, ContextType>;
  month?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  notice?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  policy?: Resolver<Maybe<ResolversTypes['PolicyStamp']>, ParentType, ContextType>;
  rows?: Resolver<ReadonlyArray<ResolversTypes['SafeHarborRow']>, ParentType, ContextType>;
  state?: Resolver<ResolversTypes['ResultState'], ParentType, ContextType>;
};

export type WorksitePeriodResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['WorksitePeriod'] =
    ResolversParentTypes['WorksitePeriod'],
> = {
  countyFips?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  from?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type WorstCaseResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['WorstCase'] = ResolversParentTypes['WorstCase'],
> = {
  bound?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  exclusions?: Resolver<
    ReadonlyArray<ResolversTypes['WorstCaseExclusion']>,
    ParentType,
    ContextType
  >;
  limitBasis?: Resolver<ResolversTypes['LimitBasis'], ParentType, ContextType>;
  netPremium?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
  outOfPocketMaximum?: Resolver<ResolversTypes['Amount'], ParentType, ContextType>;
};

export type WorstCaseExclusionResolvers<
  ContextType = RequestContext,
  ParentType extends ResolversParentTypes['WorstCaseExclusion'] =
    ResolversParentTypes['WorstCaseExclusion'],
> = {
  benefits?: Resolver<ReadonlyArray<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type Resolvers<ContextType = RequestContext> = {
  Accumulator?: AccumulatorResolvers<ContextType>;
  AgeStamp?: AgeStampResolvers<ContextType>;
  Allowance?: AllowanceResolvers<ContextType>;
  Amount?: AmountResolvers<ContextType>;
  AmountPeriod?: AmountPeriodResolvers<ContextType>;
  AnnualWages?: AnnualWagesResolvers<ContextType>;
  Assumption?: AssumptionResolvers<ContextType>;
  Cents?: GraphQLScalarType;
  ClassCounts?: ClassCountsResolvers<ContextType>;
  ClassCriterion?: ClassCriterionResolvers<ContextType>;
  ClassRule?: ClassRuleResolvers<ContextType>;
  ClassSummary?: ClassSummaryResolvers<ContextType>;
  ClassValidation?: ClassValidationResolvers<ContextType>;
  ClassViolation?: ClassViolationResolvers<ContextType>;
  ComparedPlan?: ComparedPlanResolvers<ContextType>;
  ComparisonOptions?: ComparisonOptionsResolvers<ContextType>;
  Consequence?: ConsequenceResolvers<ContextType>;
  CountPeriod?: CountPeriodResolvers<ContextType>;
  Date?: GraphQLScalarType;
  DerivedPremiumStamp?: DerivedPremiumStampResolvers<ContextType>;
  Employee?: EmployeeResolvers<ContextType>;
  EmployeeDefinitions?: EmployeeDefinitionsResolvers<ContextType>;
  EmployeeTestStamp?: EmployeeTestStampResolvers<ContextType>;
  EmploymentPeriod?: EmploymentPeriodResolvers<ContextType>;
  ExcludedPlan?: ExcludedPlanResolvers<ContextType>;
  Exclusion?: ExclusionResolvers<ContextType>;
  Gap?: GapResolvers<ContextType>;
  HouseholdMember?: HouseholdMemberResolvers<ContextType>;
  HouseholdPeriod?: HouseholdPeriodResolvers<ContextType>;
  InputProblem?: InputProblemResolvers<ContextType>;
  LocationStamp?: LocationStampResolvers<ContextType>;
  Me?: MeResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  MyAffordability?: MyAffordabilityResolvers<ContextType>;
  MyComparison?: MyComparisonResolvers<ContextType>;
  MyComparisonData?: MyComparisonDataResolvers<ContextType>;
  MyHouseholdUpdate?: MyHouseholdUpdateResolvers<ContextType>;
  MyNetCost?: MyNetCostResolvers<ContextType>;
  MyOffer?: MyOfferResolvers<ContextType>;
  MyPlanDetail?: MyPlanDetailResolvers<ContextType>;
  NetCostStamp?: NetCostStampResolvers<ContextType>;
  OfficialPremiumStamp?: OfficialPremiumStampResolvers<ContextType>;
  PercentageStamp?: PercentageStampResolvers<ContextType>;
  Plan?: PlanResolvers<ContextType>;
  PlanEvaluation?: PlanEvaluationResolvers<ContextType>;
  PlanPremium?: PlanPremiumResolvers<ContextType>;
  PolicyClass?: PolicyClassResolvers<ContextType>;
  PolicyStamp?: PolicyStampResolvers<ContextType>;
  PrivateRecord?: PrivateRecordResolvers<ContextType>;
  PublishedPolicy?: PublishedPolicyResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  RankedPlan?: RankedPlanResolvers<ContextType>;
  ResidencePeriod?: ResidencePeriodResolvers<ContextType>;
  ResultStamp?: ResultStampResolvers<ContextType>;
  Reversal?: ReversalResolvers<ContextType>;
  SafeHarborCounts?: SafeHarborCountsResolvers<ContextType>;
  SafeHarborResult?: SafeHarborResultResolvers<ContextType>;
  SafeHarborRow?: SafeHarborRowResolvers<ContextType>;
  SafeHarborStamp?: SafeHarborStampResolvers<ContextType>;
  Scenario?: ScenarioResolvers<ContextType>;
  ScenarioRanking?: ScenarioRankingResolvers<ContextType>;
  ServiceInfo?: ServiceInfoResolvers<ContextType>;
  ServiceLine?: ServiceLineResolvers<ContextType>;
  Tenant?: TenantResolvers<ContextType>;
  UnrankedPlan?: UnrankedPlanResolvers<ContextType>;
  User?: UserResolvers<ContextType>;
  Viewer?: ViewerResolvers<ContextType>;
  WorkforceSafeHarbors?: WorkforceSafeHarborsResolvers<ContextType>;
  WorksitePeriod?: WorksitePeriodResolvers<ContextType>;
  WorstCase?: WorstCaseResolvers<ContextType>;
  WorstCaseExclusion?: WorstCaseExclusionResolvers<ContextType>;
};

export type DirectiveResolvers<ContextType = RequestContext> = {
  access?: AccessDirectiveResolver<any, any, ContextType>;
};
