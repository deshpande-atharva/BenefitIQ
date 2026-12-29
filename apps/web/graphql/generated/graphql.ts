/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> =
  T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type AccumulatorOwner = 'FAMILY' | 'MEMBER';

export type BenefitScope = 'COMBINED' | 'DRUG' | 'MEDICAL';

export type CoverageStatus = 'COVERED' | 'NOT_COVERED' | 'QUANTITY_LIMIT_EXCEEDED' | 'UNKNOWN';

export type DependentInput = {
  dateOfBirth: string;
  relationship: DependentRelationship;
  usesTobacco: boolean;
};

export type DependentRelationship = 'CHILD' | 'SPOUSE';

export type EmployeeDefinition = 'SECTION_105H' | 'SECTION_4980H';

export type IncomeProxy = 'FEDERAL_POVERTY_LINE' | 'FORM_W2_WAGES' | 'RATE_OF_PAY';

export type LimitBasis = 'FAMILY_PER_GROUP' | 'INDIVIDUAL';

export type LimitType = 'DEDUCTIBLE' | 'MOOP';

export type LocationBasis =
  /** Remote employees with no site to report to use their residence. */
  'PRIMARY_WORKSITE' | 'RESIDENCE';

export type LookBackBasis = 'CURRENT_MONTH' | 'LOOK_BACK_MONTH';

/** Choices only. The household, the allowance and the eligibility come from the server's records. */
export type MyComparisonInput = {
  decision?: OfferDecision;
  month: string;
  multiplier?: string;
  scenarioIds: Array<string | number>;
  variation?: PlanVariation | null | undefined;
};

/** Facts from a month on. The dependents replace those of later months too. */
export type MyHouseholdInput = {
  annualIncomeCents: string;
  dependents: Array<DependentInput>;
  /** The first day of a month. */
  from: string;
  /** Whether the employee uses tobacco. */
  usesTobacco: boolean;
};

export type MyNetCostInput = {
  decision?: OfferDecision;
  month: string;
  variantId: string | number;
  variation?: PlanVariation | null | undefined;
};

export type MyPlanDetailInput = {
  decision?: OfferDecision;
  month: string;
  multiplier?: string;
  scenarioId: string | number;
  variation?: PlanVariation | null | undefined;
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

/** A plan variation that an Exchange determined for the household. */
export type PlanVariation =
  'LIMITED_COST_SHARING' | 'SILVER_73' | 'SILVER_87' | 'SILVER_94' | 'ZERO_COST_SHARING';

export type PlanYearType = 'CALENDAR' | 'NON_CALENDAR';

export type PremiumBasis =
  | 'AFTER_ALLOWANCE'
  | 'WITHOUT_ALLOWANCE'
  /** A premium tax credit may apply. Its amount is not estimated, so it is left out. */
  | 'WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT';

export type Relationship = 'CHILD' | 'SELF' | 'SPOUSE';

/** How complete a result is. An amount that is not known is never shown as zero. */
export type ResultState =
  | 'KNOWN'
  /** Some parts have no amount. What is known is a lower bound. */
  | 'PARTIAL'
  /** The data or the inputs do not say. */
  | 'UNKNOWN'
  /** BenefitIQ does not calculate this case. */
  | 'UNSUPPORTED';

export type SafeHarborState =
  | 'MET'
  /** The rule does not cover the employee or the employer. */
  | 'NOT_APPLICABLE'
  | 'NOT_MET'
  | 'UNKNOWN'
  | 'UNSUPPORTED';

export type TenantRole = 'EMPLOYEE' | 'EMPLOYER_ADMIN' | 'EMPLOYER_APPROVER' | 'EMPLOYER_VIEWER';

export type WagesStatus = 'FINAL' | 'PROJECTED';

export type ViewerQueryVariables = Exact<{ [key: string]: never }>;

export type ViewerQuery = {
  viewer: {
    role: TenantRole | null;
    user: { displayName: string };
    tenant: { name: string } | null;
  };
};

export type OwnRecordQueryVariables = Exact<{ [key: string]: never }>;

export type OwnRecordQuery = {
  me: {
    employee: { name: string; classes: Array<string> };
    private: {
      householdIncome: Array<{ from: string; cents: string }>;
      householdMembers: Array<{
        from: string;
        members: Array<{ relationship: Relationship; dateOfBirth: string; usesTobacco: boolean }>;
      }>;
      residence: Array<{ from: string; countyFips: string; zipCode: string | null }>;
    };
  };
};

export type PrivateRecordFieldsFragment = {
  householdIncome: Array<{ from: string; cents: string }>;
  householdMembers: Array<{
    from: string;
    members: Array<{ relationship: Relationship; dateOfBirth: string; usesTobacco: boolean }>;
  }>;
  residence: Array<{ from: string; countyFips: string; zipCode: string | null }>;
};

export type RecordSignInMutationVariables = Exact<{ [key: string]: never }>;

export type RecordSignInMutation = { recordSignIn: boolean };

export type RecordSignOutMutationVariables = Exact<{ [key: string]: never }>;

export type RecordSignOutMutation = { recordSignOut: boolean };

export type GapFieldsFragment = {
  component: string;
  state: ResultState;
  reason: string;
  explanation: string;
};

export type AmountFieldsFragment = {
  state: ResultState;
  cents: string | null;
  atLeastCents: string | null;
  gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
};

export type AssumptionFieldsFragment = { id: string; statement: string; basis: string };

export type PolicyStampFieldsFragment = {
  version: number;
  planYearType: PlanYearType;
  planYearStartsOn: string;
  publishedAt: string;
};

export type OfferFieldsFragment = {
  state: OfferState;
  className: string | null;
  startsOn: string | null;
  selfOnlyMonthly: string | null;
  householdMonthly: string | null;
  age: number | null;
  dependentCount: number | null;
  policy: {
    version: number;
    planYearType: PlanYearType;
    planYearStartsOn: string;
    publishedAt: string;
  } | null;
};

export type AffordabilityFieldsFragment = {
  testType: string;
  label: string;
  state: ResultState;
  affordable: boolean | null;
  lcspMonthly: string | null;
  allowanceMonthly: string | null;
  requiredContributionMonthly: string | null;
  highestAffordableMonthly: string | null;
  gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  consequence: { id: string; statement: string; source: string } | null;
  premiumTaxCredit: {
    state: ResultState;
    cents: string | null;
    atLeastCents: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  };
  assumptions: Array<{ id: string; statement: string; basis: string }>;
  stamp: {
    engineVersion: string;
    parameterVersion: string;
    planYearStartsOn: string;
    effectiveFrom: string;
    effectiveTo: string;
    incomeMeasure: string;
    safeHarbor: string;
    source: string;
    lcsp: { label: string; datasetVersionId: string; planYear: number; planId: string } | null;
    percentage: { parameterId: string; value: string; source: string } | null;
    location: {
      basis: string;
      countyFips: string;
      zipCode: string | null;
      ratingArea: number | null;
    };
    age: { basis: string; on: string; age: number };
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    };
  } | null;
};

export type WorstCaseFieldsFragment = {
  limitBasis: LimitBasis;
  bound: {
    state: ResultState;
    cents: string | null;
    atLeastCents: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  };
  netPremium: {
    state: ResultState;
    cents: string | null;
    atLeastCents: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  };
  outOfPocketMaximum: {
    state: ResultState;
    cents: string | null;
    atLeastCents: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  };
  exclusions: Array<{ id: string; statement: string; benefits: Array<string> }>;
};

export type ScenarioFieldsFragment = {
  id: string;
  version: number;
  title: string;
  label: string;
  source: string;
};

export type ResultStampFieldsFragment = {
  engineVersion: string;
  datasetVersionId: string;
  planYear: number;
  parameterVersion: string;
  mappingVersion: string;
  scenarioId: string;
  scenarioVersion: number;
  allowedAmountMultiplier: string;
};

export type OfferQueryVariables = Exact<{
  planYear: number;
  month: string;
}>;

export type OfferQuery = {
  myOffer: {
    state: OfferState;
    className: string | null;
    startsOn: string | null;
    selfOnlyMonthly: string | null;
    householdMonthly: string | null;
    age: number | null;
    dependentCount: number | null;
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    } | null;
  };
  myAffordability: {
    testType: string;
    label: string;
    state: ResultState;
    affordable: boolean | null;
    lcspMonthly: string | null;
    allowanceMonthly: string | null;
    requiredContributionMonthly: string | null;
    highestAffordableMonthly: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    consequence: { id: string; statement: string; source: string } | null;
    premiumTaxCredit: {
      state: ResultState;
      cents: string | null;
      atLeastCents: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    };
    assumptions: Array<{ id: string; statement: string; basis: string }>;
    stamp: {
      engineVersion: string;
      parameterVersion: string;
      planYearStartsOn: string;
      effectiveFrom: string;
      effectiveTo: string;
      incomeMeasure: string;
      safeHarbor: string;
      source: string;
      lcsp: { label: string; datasetVersionId: string; planYear: number; planId: string } | null;
      percentage: { parameterId: string; value: string; source: string } | null;
      location: {
        basis: string;
        countyFips: string;
        zipCode: string | null;
        ratingArea: number | null;
      };
      age: { basis: string; on: string; age: number };
      policy: {
        version: number;
        planYearType: PlanYearType;
        planYearStartsOn: string;
        publishedAt: string;
      };
    } | null;
  };
};

export type ComparisonOptionsQueryVariables = Exact<{ [key: string]: never }>;

export type ComparisonOptionsQuery = {
  comparisonOptions: {
    multipliers: Array<string>;
    scenarios: Array<{ id: string; version: number; title: string; label: string; source: string }>;
  };
};

export type ComparisonQueryVariables = Exact<{
  input: MyComparisonInput;
}>;

export type ComparisonQuery = {
  myComparison: {
    state: ResultState;
    resultHash: string | null;
    premiumBasis: PremiumBasis | null;
    reversalCount: number;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    plans: Array<{
      variantId: string;
      planId: string;
      issuerId: string;
      name: string;
      metalLevel: string;
      variation: string;
      worstCase: {
        limitBasis: LimitBasis;
        bound: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        netPremium: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        outOfPocketMaximum: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        exclusions: Array<{ id: string; statement: string; benefits: Array<string> }>;
      };
    }>;
    scenarios: Array<{
      scenario: { id: string; version: number; title: string; label: string; source: string };
      ranked: Array<{ variantId: string; rank: number; totalCents: string }>;
      unranked: Array<{
        variantId: string;
        state: ResultState;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      }>;
      assumptions: Array<{ id: string; statement: string; basis: string }>;
      stamp: {
        engineVersion: string;
        datasetVersionId: string;
        planYear: number;
        parameterVersion: string;
        mappingVersion: string;
        scenarioId: string;
        scenarioVersion: number;
        allowedAmountMultiplier: string;
      };
    }>;
    excluded: Array<{
      variantId: string;
      planId: string;
      issuerId: string;
      name: string;
      metalLevel: string;
      variation: string;
      reason: string;
      statement: string;
      source: string;
    }>;
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    } | null;
  };
};

export type ComparisonHashQueryVariables = Exact<{
  input: MyComparisonInput;
}>;

export type ComparisonHashQuery = {
  myComparison: { state: ResultState; resultHash: string | null };
};

export type ReversalOfTwoQueryVariables = Exact<{
  input: MyComparisonInput;
  first: string | number;
  second: string | number;
}>;

export type ReversalOfTwoQuery = {
  myReversal: {
    first: string;
    second: string;
    reverses: boolean;
    firstCostsLessIn: Array<string>;
    secondCostsLessIn: Array<string>;
    notOrderedIn: Array<string>;
  } | null;
};

export type ComparisonDataQueryVariables = Exact<{
  month: string;
}>;

export type ComparisonDataQuery = {
  myComparisonData: {
    state: ResultState;
    data: string | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
  };
};

export type PlanDetailQueryVariables = Exact<{
  variantId: string | number;
  input: MyPlanDetailInput;
  netCost: MyNetCostInput;
}>;

export type PlanDetailQuery = {
  myPlanDetail: {
    state: ResultState;
    resultHash: string | null;
    premiumBasis: PremiumBasis | null;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    plan: {
      variantId: string;
      planId: string;
      issuerId: string;
      name: string;
      metalLevel: string;
      variation: string;
    };
    scenario: { id: string; version: number; title: string; label: string; source: string };
    excluded: { reason: string; statement: string; source: string } | null;
    evaluation: {
      allowedCents: string;
      premium: {
        months: number | null;
        grossMonthly: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        allowanceUsedMonthly: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        netMonthly: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        netAnnual: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
      };
      lines: Array<{
        id: string;
        service: string;
        benefit: string | null;
        units: number;
        unit: string;
        allowedCents: string;
        allowedAmountIsAssumed: boolean;
        allowedAmountSource: string;
        coverage: CoverageStatus;
        hasUnreadExplanation: boolean;
        deductible: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        copay: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        coinsurance: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        planPayment: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        qualifying: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        nonQualifying: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        nonCovered: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        accumulators: Array<{
          limitType: LimitType;
          scope: BenefitScope;
          owner: AccumulatorOwner;
          limitCents: string;
          atLeastCents: string;
          atMostCents: string;
        }>;
      }>;
      planPayment: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      deductible: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      copay: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      coinsurance: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      qualifyingCostSharing: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      nonQualifyingCostSharing: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      nonCoveredSpending: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      totalHouseholdExpenditure: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      worstCase: {
        limitBasis: LimitBasis;
        bound: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        netPremium: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        outOfPocketMaximum: {
          state: ResultState;
          cents: string | null;
          atLeastCents: string | null;
          gaps: Array<{
            component: string;
            state: ResultState;
            reason: string;
            explanation: string;
          }>;
        };
        exclusions: Array<{ id: string; statement: string; benefits: Array<string> }>;
      } | null;
      assumptions: Array<{ id: string; statement: string; basis: string }>;
      stamp: {
        engineVersion: string;
        datasetVersionId: string;
        planYear: number;
        parameterVersion: string;
        mappingVersion: string;
        scenarioId: string;
        scenarioVersion: number;
        allowedAmountMultiplier: string;
      };
    } | null;
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    } | null;
  } | null;
  myNetCost: {
    testType: string;
    label: string;
    variantId: string;
    decision: OfferDecision;
    monthsInAnnual: number | null;
    grossMonthly: {
      state: ResultState;
      cents: string | null;
      atLeastCents: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    };
    allowanceUsedMonthly: {
      state: ResultState;
      cents: string | null;
      atLeastCents: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    };
    netMonthly: {
      state: ResultState;
      cents: string | null;
      atLeastCents: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    };
    netAnnual: {
      state: ResultState;
      cents: string | null;
      atLeastCents: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    };
    assumptions: Array<{ id: string; statement: string; basis: string }>;
    stamp: {
      engineVersion: string;
      parameterVersion: string;
      planYearStartsOn: string;
      effectiveFrom: string;
      effectiveTo: string;
      datasetVersionId: string | null;
      dataLabel: string;
      countyFips: string | null;
      ratingArea: number | null;
      ageOn: string;
      lcsp: string;
      percentage: string;
      safeHarbor: string;
      policy: {
        version: number;
        planYearType: PlanYearType;
        planYearStartsOn: string;
        publishedAt: string;
      };
    } | null;
  };
};

export type UpdateHouseholdMutationVariables = Exact<{
  input: MyHouseholdInput;
}>;

export type UpdateHouseholdMutation = {
  updateMyHousehold: {
    saved: boolean;
    problems: Array<{ path: string; message: string }>;
    private: {
      householdIncome: Array<{ from: string; cents: string }>;
      householdMembers: Array<{
        from: string;
        members: Array<{ relationship: Relationship; dateOfBirth: string; usesTobacco: boolean }>;
      }>;
      residence: Array<{ from: string; countyFips: string; zipCode: string | null }>;
    };
    affordability: {
      testType: string;
      label: string;
      state: ResultState;
      affordable: boolean | null;
      lcspMonthly: string | null;
      allowanceMonthly: string | null;
      requiredContributionMonthly: string | null;
      highestAffordableMonthly: string | null;
      gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      consequence: { id: string; statement: string; source: string } | null;
      premiumTaxCredit: {
        state: ResultState;
        cents: string | null;
        atLeastCents: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
      };
      assumptions: Array<{ id: string; statement: string; basis: string }>;
      stamp: {
        engineVersion: string;
        parameterVersion: string;
        planYearStartsOn: string;
        effectiveFrom: string;
        effectiveTo: string;
        incomeMeasure: string;
        safeHarbor: string;
        source: string;
        lcsp: { label: string; datasetVersionId: string; planYear: number; planId: string } | null;
        percentage: { parameterId: string; value: string; source: string } | null;
        location: {
          basis: string;
          countyFips: string;
          zipCode: string | null;
          ratingArea: number | null;
        };
        age: { basis: string; on: string; age: number };
        policy: {
          version: number;
          planYearType: PlanYearType;
          planYearStartsOn: string;
          publishedAt: string;
        };
      } | null;
    };
    offer: {
      state: OfferState;
      className: string | null;
      startsOn: string | null;
      selfOnlyMonthly: string | null;
      householdMonthly: string | null;
      age: number | null;
      dependentCount: number | null;
      policy: {
        version: number;
        planYearType: PlanYearType;
        planYearStartsOn: string;
        publishedAt: string;
      } | null;
    };
  };
};

export type PublishedPolicyQueryVariables = Exact<{
  planYear: number;
}>;

export type PublishedPolicyQuery = {
  publishedPolicy: {
    employeesExpected: number;
    precedingYearFullTimeEquivalents: number;
    lookBack: LookBackBasis;
    povertyGuidelineYear: number;
    stamp: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    };
    definitions: {
      fullTime: EmployeeDefinition;
      partTime: EmployeeDefinition;
      seasonal: EmployeeDefinition;
    };
    classes: Array<{
      id: string;
      name: string;
      groupPlanOffered: boolean;
      ichraOffered: boolean;
      ichraForHiresFrom: string | null;
      individualAmounts: number;
      criteria: Array<{ kind: string; description: string; source: string | null }>;
      allowances: Array<{ fromAge: number; dependents: number; monthlyCents: string }>;
    }>;
    validation: {
      state: ResultState;
      publishable: boolean;
      minimumClassSize: number | null;
      engineVersion: string;
      rules: Array<{ id: string; statement: string; source: string }>;
      violations: Array<{
        ruleId: string;
        className: string | null;
        statement: string;
        source: string;
        detail: string;
        employees: Array<{ id: string; name: string }>;
      }>;
      problems: Array<{ path: string; message: string }>;
      assumptions: Array<{ id: string; statement: string; basis: string }>;
    };
  } | null;
};

export type SafeHarborsQueryVariables = Exact<{
  month: string;
  locationBases: Array<LocationBasis> | LocationBasis;
  proxies: Array<IncomeProxy> | IncomeProxy;
}>;

export type SafeHarborsQuery = {
  workforceSafeHarbors: {
    state: ResultState;
    notice: string;
    month: string;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    rows: Array<{
      className: string | null;
      selfOnlyMonthly: string | null;
      employee: { id: string; name: string };
      results: Array<{
        testType: string;
        label: string;
        proxy: IncomeProxy;
        locationBasis: LocationBasis;
        state: SafeHarborState;
        explanation: string | null;
        lcspMonthly: string | null;
        allowanceMonthly: string | null;
        requiredContributionMonthly: string | null;
        highestPassingMonthly: string | null;
        gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
        assumptions: Array<{ id: string; statement: string; basis: string }>;
        stamp: {
          engineVersion: string;
          parameterVersion: string;
          planYearStartsOn: string;
          effectiveFrom: string;
          effectiveTo: string;
          lookBackBasis: LookBackBasis;
          premiumMonth: string;
          proxySource: string;
          proxyParameterId: string | null;
          wages: WagesStatus | null;
          source: string;
          lcsp: {
            label: string;
            tableVersionId: string;
            planYear: number;
            ratesAsOf: string;
            publishedOn: string;
          } | null;
          percentage: { parameterId: string; value: string; source: string } | null;
          location: {
            basis: string;
            countyFips: string;
            zipCode: string | null;
            ratingArea: number | null;
          };
          age: { basis: string; on: string; age: number };
        } | null;
      }>;
    }>;
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    } | null;
  };
};

export type ClassSummaryQueryVariables = Exact<{
  month: string;
}>;

export type ClassSummaryQuery = {
  classSummary: {
    state: ResultState;
    notice: string;
    month: string;
    gaps: Array<{ component: string; state: ResultState; reason: string; explanation: string }>;
    classes: Array<{
      className: string | null;
      employees: number;
      offered: number;
      counts: Array<{
        proxy: IncomeProxy;
        locationBasis: LocationBasis;
        met: number;
        notMet: number;
        notApplicable: number;
        unknown: number;
      }>;
    }>;
    policy: {
      version: number;
      planYearType: PlanYearType;
      planYearStartsOn: string;
      publishedAt: string;
    } | null;
  };
};

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const PrivateRecordFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment PrivateRecordFields on PrivateRecord {
  householdIncome {
    from
    cents
  }
  householdMembers {
    from
    members {
      relationship
      dateOfBirth
      usesTobacco
    }
  }
  residence {
    from
    countyFips
    zipCode
  }
}
    `,
  { fragmentName: 'PrivateRecordFields' },
) as unknown as TypedDocumentString<PrivateRecordFieldsFragment, unknown>;
export const PolicyStampFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}
    `,
  { fragmentName: 'PolicyStampFields' },
) as unknown as TypedDocumentString<PolicyStampFieldsFragment, unknown>;
export const OfferFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment OfferFields on MyOffer {
  state
  className
  startsOn
  selfOnlyMonthly
  householdMonthly
  age
  dependentCount
  policy {
    ...PolicyStampFields
  }
}
    fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}`,
  { fragmentName: 'OfferFields' },
) as unknown as TypedDocumentString<OfferFieldsFragment, unknown>;
export const GapFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
    `,
  { fragmentName: 'GapFields' },
) as unknown as TypedDocumentString<GapFieldsFragment, unknown>;
export const AmountFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}`,
  { fragmentName: 'AmountFields' },
) as unknown as TypedDocumentString<AmountFieldsFragment, unknown>;
export const AssumptionFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
    `,
  { fragmentName: 'AssumptionFields' },
) as unknown as TypedDocumentString<AssumptionFieldsFragment, unknown>;
export const AffordabilityFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment AffordabilityFields on MyAffordability {
  testType
  label
  state
  gaps {
    ...GapFields
  }
  affordable
  lcspMonthly
  allowanceMonthly
  requiredContributionMonthly
  highestAffordableMonthly
  consequence {
    id
    statement
    source
  }
  premiumTaxCredit {
    ...AmountFields
  }
  assumptions {
    ...AssumptionFields
  }
  stamp {
    engineVersion
    parameterVersion
    planYearStartsOn
    effectiveFrom
    effectiveTo
    lcsp {
      label
      datasetVersionId
      planYear
      planId
    }
    percentage {
      parameterId
      value
      source
    }
    location {
      basis
      countyFips
      zipCode
      ratingArea
    }
    age {
      basis
      on
      age
    }
    incomeMeasure
    safeHarbor
    source
    policy {
      ...PolicyStampFields
    }
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}`,
  { fragmentName: 'AffordabilityFields' },
) as unknown as TypedDocumentString<AffordabilityFieldsFragment, unknown>;
export const WorstCaseFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment WorstCaseFields on WorstCase {
  bound {
    ...AmountFields
  }
  netPremium {
    ...AmountFields
  }
  outOfPocketMaximum {
    ...AmountFields
  }
  limitBasis
  exclusions {
    id
    statement
    benefits
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}`,
  { fragmentName: 'WorstCaseFields' },
) as unknown as TypedDocumentString<WorstCaseFieldsFragment, unknown>;
export const ScenarioFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment ScenarioFields on Scenario {
  id
  version
  title
  label
  source
}
    `,
  { fragmentName: 'ScenarioFields' },
) as unknown as TypedDocumentString<ScenarioFieldsFragment, unknown>;
export const ResultStampFieldsFragmentDoc = new TypedDocumentString(
  `
    fragment ResultStampFields on ResultStamp {
  engineVersion
  datasetVersionId
  planYear
  parameterVersion
  mappingVersion
  scenarioId
  scenarioVersion
  allowedAmountMultiplier
}
    `,
  { fragmentName: 'ResultStampFields' },
) as unknown as TypedDocumentString<ResultStampFieldsFragment, unknown>;
export const ViewerDocument = new TypedDocumentString(
  `
    query Viewer {
  viewer {
    user {
      displayName
    }
    tenant {
      name
    }
    role
  }
}
    `,
  { hash: 'sha256:a85ee9638bcf3e98b7a3514269c24fed3f4e42eaa6d626ebd3f152a987f2924e' },
) as unknown as TypedDocumentString<ViewerQuery, ViewerQueryVariables>;
export const OwnRecordDocument = new TypedDocumentString(
  `
    query OwnRecord {
  me {
    employee {
      name
      classes
    }
    private {
      ...PrivateRecordFields
    }
  }
}
    fragment PrivateRecordFields on PrivateRecord {
  householdIncome {
    from
    cents
  }
  householdMembers {
    from
    members {
      relationship
      dateOfBirth
      usesTobacco
    }
  }
  residence {
    from
    countyFips
    zipCode
  }
}`,
  { hash: 'sha256:71a10bbdfb5d26f61d4408039ef0c5b2a9a2705663853387eb43d1219a6abac4' },
) as unknown as TypedDocumentString<OwnRecordQuery, OwnRecordQueryVariables>;
export const RecordSignInDocument = new TypedDocumentString(
  `
    mutation RecordSignIn {
  recordSignIn
}
    `,
  { hash: 'sha256:793fa9b84fbc198fcbf724daba1bd47e4800a779eaa3f41503ad00ca063eab18' },
) as unknown as TypedDocumentString<RecordSignInMutation, RecordSignInMutationVariables>;
export const RecordSignOutDocument = new TypedDocumentString(
  `
    mutation RecordSignOut {
  recordSignOut
}
    `,
  { hash: 'sha256:d6d7dc161d4031a202f0b8bf81e44e5366c7963e291b540963dfbf09919d3eff' },
) as unknown as TypedDocumentString<RecordSignOutMutation, RecordSignOutMutationVariables>;
export const OfferDocument = new TypedDocumentString(
  `
    query Offer($planYear: Int!, $month: Date!) {
  myOffer(planYear: $planYear) {
    ...OfferFields
  }
  myAffordability(month: $month) {
    ...AffordabilityFields
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}
fragment OfferFields on MyOffer {
  state
  className
  startsOn
  selfOnlyMonthly
  householdMonthly
  age
  dependentCount
  policy {
    ...PolicyStampFields
  }
}
fragment AffordabilityFields on MyAffordability {
  testType
  label
  state
  gaps {
    ...GapFields
  }
  affordable
  lcspMonthly
  allowanceMonthly
  requiredContributionMonthly
  highestAffordableMonthly
  consequence {
    id
    statement
    source
  }
  premiumTaxCredit {
    ...AmountFields
  }
  assumptions {
    ...AssumptionFields
  }
  stamp {
    engineVersion
    parameterVersion
    planYearStartsOn
    effectiveFrom
    effectiveTo
    lcsp {
      label
      datasetVersionId
      planYear
      planId
    }
    percentage {
      parameterId
      value
      source
    }
    location {
      basis
      countyFips
      zipCode
      ratingArea
    }
    age {
      basis
      on
      age
    }
    incomeMeasure
    safeHarbor
    source
    policy {
      ...PolicyStampFields
    }
  }
}`,
  { hash: 'sha256:e186785fbbd08a4c6c0892a3c0bcd7f7a924c674413628339fe32edf25a6d294' },
) as unknown as TypedDocumentString<OfferQuery, OfferQueryVariables>;
export const ComparisonOptionsDocument = new TypedDocumentString(
  `
    query ComparisonOptions {
  comparisonOptions {
    scenarios {
      ...ScenarioFields
    }
    multipliers
  }
}
    fragment ScenarioFields on Scenario {
  id
  version
  title
  label
  source
}`,
  { hash: 'sha256:79e802ece400784f047471e89e69c2529dbfe471f3f3a87a6cac985be1b5c1f7' },
) as unknown as TypedDocumentString<ComparisonOptionsQuery, ComparisonOptionsQueryVariables>;
export const ComparisonDocument = new TypedDocumentString(
  `
    query Comparison($input: MyComparisonInput!) {
  myComparison(input: $input) {
    state
    gaps {
      ...GapFields
    }
    resultHash
    premiumBasis
    plans {
      variantId
      planId
      issuerId
      name
      metalLevel
      variation
      worstCase {
        ...WorstCaseFields
      }
    }
    scenarios {
      scenario {
        ...ScenarioFields
      }
      ranked {
        variantId
        rank
        totalCents
      }
      unranked {
        variantId
        state
        gaps {
          ...GapFields
        }
      }
      assumptions {
        ...AssumptionFields
      }
      stamp {
        ...ResultStampFields
      }
    }
    excluded {
      variantId
      planId
      issuerId
      name
      metalLevel
      variation
      reason
      statement
      source
    }
    reversalCount
    policy {
      ...PolicyStampFields
    }
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}
fragment WorstCaseFields on WorstCase {
  bound {
    ...AmountFields
  }
  netPremium {
    ...AmountFields
  }
  outOfPocketMaximum {
    ...AmountFields
  }
  limitBasis
  exclusions {
    id
    statement
    benefits
  }
}
fragment ScenarioFields on Scenario {
  id
  version
  title
  label
  source
}
fragment ResultStampFields on ResultStamp {
  engineVersion
  datasetVersionId
  planYear
  parameterVersion
  mappingVersion
  scenarioId
  scenarioVersion
  allowedAmountMultiplier
}`,
  { hash: 'sha256:a09ed126882c4c2fe595c2211d93e77ba0b34bfe8486263be2ff870965350c1f' },
) as unknown as TypedDocumentString<ComparisonQuery, ComparisonQueryVariables>;
export const ComparisonHashDocument = new TypedDocumentString(
  `
    query ComparisonHash($input: MyComparisonInput!) {
  myComparison(input: $input) {
    state
    resultHash
  }
}
    `,
  { hash: 'sha256:0e061810d1f021e9b20d1b44535da77289441ace077cbf28b91b03e60399feae' },
) as unknown as TypedDocumentString<ComparisonHashQuery, ComparisonHashQueryVariables>;
export const ReversalOfTwoDocument = new TypedDocumentString(
  `
    query ReversalOfTwo($input: MyComparisonInput!, $first: ID!, $second: ID!) {
  myReversal(input: $input, first: $first, second: $second) {
    first
    second
    reverses
    firstCostsLessIn
    secondCostsLessIn
    notOrderedIn
  }
}
    `,
  { hash: 'sha256:25655385618e180e322940d5bc4a308f2cb46d933cffabef196cbc976fc1fc31' },
) as unknown as TypedDocumentString<ReversalOfTwoQuery, ReversalOfTwoQueryVariables>;
export const ComparisonDataDocument = new TypedDocumentString(
  `
    query ComparisonData($month: Date!) {
  myComparisonData(month: $month) {
    state
    gaps {
      ...GapFields
    }
    data
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}`,
  { hash: 'sha256:91ea0116a75dea2faf656ce766af8aa79c9253e8c3ed7b13f4dff7e3ab9d37d3' },
) as unknown as TypedDocumentString<ComparisonDataQuery, ComparisonDataQueryVariables>;
export const PlanDetailDocument = new TypedDocumentString(
  `
    query PlanDetail($variantId: ID!, $input: MyPlanDetailInput!, $netCost: MyNetCostInput!) {
  myPlanDetail(variantId: $variantId, input: $input) {
    state
    gaps {
      ...GapFields
    }
    resultHash
    premiumBasis
    plan {
      variantId
      planId
      issuerId
      name
      metalLevel
      variation
    }
    scenario {
      ...ScenarioFields
    }
    excluded {
      reason
      statement
      source
    }
    evaluation {
      premium {
        months
        grossMonthly {
          ...AmountFields
        }
        allowanceUsedMonthly {
          ...AmountFields
        }
        netMonthly {
          ...AmountFields
        }
        netAnnual {
          ...AmountFields
        }
      }
      lines {
        id
        service
        benefit
        units
        unit
        allowedCents
        allowedAmountIsAssumed
        allowedAmountSource
        coverage
        deductible {
          ...AmountFields
        }
        copay {
          ...AmountFields
        }
        coinsurance {
          ...AmountFields
        }
        planPayment {
          ...AmountFields
        }
        qualifying {
          ...AmountFields
        }
        nonQualifying {
          ...AmountFields
        }
        nonCovered {
          ...AmountFields
        }
        hasUnreadExplanation
        accumulators {
          limitType
          scope
          owner
          limitCents
          atLeastCents
          atMostCents
        }
      }
      allowedCents
      planPayment {
        ...AmountFields
      }
      deductible {
        ...AmountFields
      }
      copay {
        ...AmountFields
      }
      coinsurance {
        ...AmountFields
      }
      qualifyingCostSharing {
        ...AmountFields
      }
      nonQualifyingCostSharing {
        ...AmountFields
      }
      nonCoveredSpending {
        ...AmountFields
      }
      totalHouseholdExpenditure {
        ...AmountFields
      }
      worstCase {
        ...WorstCaseFields
      }
      assumptions {
        ...AssumptionFields
      }
      stamp {
        ...ResultStampFields
      }
    }
    policy {
      ...PolicyStampFields
    }
  }
  myNetCost(input: $netCost) {
    testType
    label
    variantId
    decision
    grossMonthly {
      ...AmountFields
    }
    allowanceUsedMonthly {
      ...AmountFields
    }
    netMonthly {
      ...AmountFields
    }
    netAnnual {
      ...AmountFields
    }
    monthsInAnnual
    assumptions {
      ...AssumptionFields
    }
    stamp {
      engineVersion
      parameterVersion
      planYearStartsOn
      effectiveFrom
      effectiveTo
      datasetVersionId
      dataLabel
      countyFips
      ratingArea
      ageOn
      lcsp
      percentage
      safeHarbor
      policy {
        ...PolicyStampFields
      }
    }
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}
fragment WorstCaseFields on WorstCase {
  bound {
    ...AmountFields
  }
  netPremium {
    ...AmountFields
  }
  outOfPocketMaximum {
    ...AmountFields
  }
  limitBasis
  exclusions {
    id
    statement
    benefits
  }
}
fragment ScenarioFields on Scenario {
  id
  version
  title
  label
  source
}
fragment ResultStampFields on ResultStamp {
  engineVersion
  datasetVersionId
  planYear
  parameterVersion
  mappingVersion
  scenarioId
  scenarioVersion
  allowedAmountMultiplier
}`,
  { hash: 'sha256:8b83e23b7ad72fe33c6bc128b806c35d121e48aad3714d6b2655500f4fdfb612' },
) as unknown as TypedDocumentString<PlanDetailQuery, PlanDetailQueryVariables>;
export const UpdateHouseholdDocument = new TypedDocumentString(
  `
    mutation UpdateHousehold($input: MyHouseholdInput!) {
  updateMyHousehold(input: $input) {
    saved
    problems {
      path
      message
    }
    private {
      ...PrivateRecordFields
    }
    affordability {
      ...AffordabilityFields
    }
    offer {
      ...OfferFields
    }
  }
}
    fragment PrivateRecordFields on PrivateRecord {
  householdIncome {
    from
    cents
  }
  householdMembers {
    from
    members {
      relationship
      dateOfBirth
      usesTobacco
    }
  }
  residence {
    from
    countyFips
    zipCode
  }
}
fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AmountFields on Amount {
  state
  cents
  atLeastCents
  gaps {
    ...GapFields
  }
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}
fragment OfferFields on MyOffer {
  state
  className
  startsOn
  selfOnlyMonthly
  householdMonthly
  age
  dependentCount
  policy {
    ...PolicyStampFields
  }
}
fragment AffordabilityFields on MyAffordability {
  testType
  label
  state
  gaps {
    ...GapFields
  }
  affordable
  lcspMonthly
  allowanceMonthly
  requiredContributionMonthly
  highestAffordableMonthly
  consequence {
    id
    statement
    source
  }
  premiumTaxCredit {
    ...AmountFields
  }
  assumptions {
    ...AssumptionFields
  }
  stamp {
    engineVersion
    parameterVersion
    planYearStartsOn
    effectiveFrom
    effectiveTo
    lcsp {
      label
      datasetVersionId
      planYear
      planId
    }
    percentage {
      parameterId
      value
      source
    }
    location {
      basis
      countyFips
      zipCode
      ratingArea
    }
    age {
      basis
      on
      age
    }
    incomeMeasure
    safeHarbor
    source
    policy {
      ...PolicyStampFields
    }
  }
}`,
  { hash: 'sha256:ceda5b3c0dbbe868e0e16ed20366c821e1c4201a57add7c6ff571360c795882d' },
) as unknown as TypedDocumentString<UpdateHouseholdMutation, UpdateHouseholdMutationVariables>;
export const PublishedPolicyDocument = new TypedDocumentString(
  `
    query PublishedPolicy($planYear: Int!) {
  publishedPolicy(planYear: $planYear) {
    stamp {
      ...PolicyStampFields
    }
    definitions {
      fullTime
      partTime
      seasonal
    }
    employeesExpected
    precedingYearFullTimeEquivalents
    lookBack
    povertyGuidelineYear
    classes {
      id
      name
      criteria {
        kind
        description
        source
      }
      groupPlanOffered
      ichraOffered
      ichraForHiresFrom
      allowances {
        fromAge
        dependents
        monthlyCents
      }
      individualAmounts
    }
    validation {
      state
      publishable
      minimumClassSize
      rules {
        id
        statement
        source
      }
      violations {
        ruleId
        className
        statement
        source
        detail
        employees {
          id
          name
        }
      }
      problems {
        path
        message
      }
      assumptions {
        ...AssumptionFields
      }
      engineVersion
    }
  }
}
    fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}`,
  { hash: 'sha256:b03e4fcde0cbec50cd45be1afc0574864aaf83c659b45e79e1598cfcdf3423c5' },
) as unknown as TypedDocumentString<PublishedPolicyQuery, PublishedPolicyQueryVariables>;
export const SafeHarborsDocument = new TypedDocumentString(
  `
    query SafeHarbors($month: Date!, $locationBases: [LocationBasis!]!, $proxies: [IncomeProxy!]!) {
  workforceSafeHarbors(
    month: $month
    locationBases: $locationBases
    proxies: $proxies
  ) {
    state
    gaps {
      ...GapFields
    }
    notice
    month
    rows {
      employee {
        id
        name
      }
      className
      selfOnlyMonthly
      results {
        testType
        label
        proxy
        locationBasis
        state
        explanation
        gaps {
          ...GapFields
        }
        lcspMonthly
        allowanceMonthly
        requiredContributionMonthly
        highestPassingMonthly
        assumptions {
          ...AssumptionFields
        }
        stamp {
          engineVersion
          parameterVersion
          planYearStartsOn
          effectiveFrom
          effectiveTo
          lcsp {
            label
            tableVersionId
            planYear
            ratesAsOf
            publishedOn
          }
          percentage {
            parameterId
            value
            source
          }
          location {
            basis
            countyFips
            zipCode
            ratingArea
          }
          age {
            basis
            on
            age
          }
          lookBackBasis
          premiumMonth
          proxySource
          proxyParameterId
          wages
          source
        }
      }
    }
    policy {
      ...PolicyStampFields
    }
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment AssumptionFields on Assumption {
  id
  statement
  basis
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}`,
  { hash: 'sha256:b34b51080c73d2ade4977b825ca13014d7fffbce093161a7ad74c44893dcef22' },
) as unknown as TypedDocumentString<SafeHarborsQuery, SafeHarborsQueryVariables>;
export const ClassSummaryDocument = new TypedDocumentString(
  `
    query ClassSummary($month: Date!) {
  classSummary(month: $month) {
    state
    gaps {
      ...GapFields
    }
    notice
    month
    classes {
      className
      employees
      offered
      counts {
        proxy
        locationBasis
        met
        notMet
        notApplicable
        unknown
      }
    }
    policy {
      ...PolicyStampFields
    }
  }
}
    fragment GapFields on Gap {
  component
  state
  reason
  explanation
}
fragment PolicyStampFields on PolicyStamp {
  version
  planYearType
  planYearStartsOn
  publishedAt
}`,
  { hash: 'sha256:e59492ed8227fa6be8cf73b068b419d31425d426cd1c41c4e65e2a804a172023' },
) as unknown as TypedDocumentString<ClassSummaryQuery, ClassSummaryQueryVariables>;
