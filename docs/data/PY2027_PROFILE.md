# PY2027 Exchange PUF profile

Aggregate statistics about the public CMS files listed in [manifest-2027.json](manifest-2027.json).
`pnpm data:report` writes this file from the output of `pnpm data:profile`. These statistics are BenefitIQ's, not CMS's.
Source terms are in [DATA_SOURCES.md](../DATA_SOURCES.md).

## Files

| File                          | Rows      | Malformed rows | Columns | Peak RSS (MiB) | Seconds |
| ----------------------------- | --------- | -------------- | ------- | -------------- | ------- |
| Plan_Attributes_PUF.csv       | 20,076    | 0              | 153     | 220            | 13.9    |
| Rate_PUF.csv                  | 2,115,809 | 0              | 20      | 246            | 41.7    |
| Benefits_Cost_Sharing_PUF.csv | 1,321,238 | 0              | 24      | 254            | 54.8    |
| Service_Area_PUF.csv          | 7,759     | 0              | 14      | 220            | 14.1    |
| Business_Rules_PUF.csv        | 4,741     | 0              | 16      | 221            | 14.3    |

Peak memory and time are for the process at the moment the file finished. Files profiled in one run share a process.

## Columns compared with the PY2027 data dictionaries

**Plan Attributes PUF.** Documented but absent: `VersionNum`, `BenefitPackageId`, `IssuerId2`, `StateCode2`, `TIN`, `HPID`, `EHBPercentPremiumS4`, `MEHBInnTier1FamilyMOOP`, `MEHBInnTier2FamilyMOOP`, `MEHBOutOfNetFamilyMOOP`, `MEHBCombInnOonFamilyMOOP`, `DEHBInnTier1FamilyMOOP`, `DEHBInnTier2FamilyMOOP`, `DEHBOutOfNetFamilyMOOP`, `DEHBCombInnOonFamilyMOOP`, `TEHBInnTier1FamilyMOOP`, `TEHBInnTier2FamilyMOOP`, `TEHBOutOfNetFamilyMOOP`, `TEHBCombInnOonFamilyMOOP`, `MEHBDedInnTier1Family`, `MEHBDedInnTier2Family`, `MEHBDedOutOfNetFamily`, `MEHBDedCombInnOonFamily`, `DEHBDedInnTier1Family`, `DEHBDedInnTier2Family`, `DEHBDedOutofNetFamily`, `DEHBDedCombInnOonFamily`, `TEHBDedInnTier1Family`, `TEHBDedInnTier2Family`, `TEHBDedOutofNetFamily`, `TEHBDedCombInnOonFamily`, `RowNumber`. Present but undocumented: none. Different capitalization: `IssuerMarketplaceMarketingName -> IssuerMarketPlaceMarketingName`, `DEHBDedOutofNetFamilyPerPerson -> DEHBDedOutOfNetFamilyPerPerson`, `DEHBDedOutofNetFamilyPerGroup -> DEHBDedOutOfNetFamilyPerGroup`, `TEHBDedOutofNetFamilyPerPerson -> TEHBDedOutOfNetFamilyPerPerson`, `TEHBDedOutofNetFamilyPerGroup -> TEHBDedOutOfNetFamilyPerGroup`.

**Rate PUF.** Documented but absent: `VersionNum`, `IssuerId2`, `FederalTIN`, `RowNumber`. Present but undocumented: none. Different capitalization: none.

**Benefits and Cost Sharing PUF.** Documented but absent: `VersionNum`, `IssuerId2`, `StateCode2`, `IsStateMandate`, `MinimumStay`, `IsSubjToDedTier1`, `IsSubjToDedTier2`, `RowNumber`. Present but undocumented: none. Different capitalization: none.

**Service Area PUF.** Documented but absent: `VersionNum`, `IssuerId2`, `StateCode2`, `RowNumber`. Present but undocumented: none. Different capitalization: none.

**Business Rules PUF.** Documented but absent: `VersionNum`, `IssuerId2`, `TIN`, `EnrolleeContractRateDeterminationRule`, `TwoParentFamilyMaxDependentsRule`, `SingleParentFamilyMaxDependentsRule`, `ChildrenOnlyContractMaxChildrenRule`, `DomesticPartnerAsSpouseIndicator`, `SameSexPartnerAsSpouseIndicator`, `RowNumber`. Present but undocumented: none. Different capitalization: none.

## Blank and "Not Applicable" values

Every column with at least one such value, except the deductible and out-of-pocket columns, which are covered below.

### Plan Attributes PUF

| Column                                                       | Blank   | Not Applicable |
| ------------------------------------------------------------ | ------- | -------------- |
| FormularyId                                                  | 6.79%   | 0.00%          |
| DesignType                                                   | 7.07%   | 62.88%         |
| UniquePlanDesign                                             | 6.79%   | 0.00%          |
| IsNoticeRequiredForPregnancy                                 | 6.79%   | 0.00%          |
| IsReferralRequiredForSpecialist                              | 6.79%   | 0.00%          |
| SpecialistRequiringReferral                                  | 74.45%  | 0.00%          |
| PlanLevelExclusions                                          | 85.12%  | 0.00%          |
| IndianPlanVariationEstimatedAdvancedPaymentAmountPerEnrollee | 7.79%   | 0.00%          |
| ChildOnlyPlanId                                              | 100.00% | 0.00%          |
| WellnessProgramOffered                                       | 6.79%   | 0.00%          |
| DiseaseManagementProgramsOffered                             | 21.39%  | 0.00%          |
| EHBPercentTotalPremium                                       | 7.79%   | 0.00%          |
| EHBPediatricDentalApportionmentQuantity                      | 93.91%  | 0.00%          |
| IsGuaranteedRate                                             | 93.21%  | 0.00%          |
| AdultDentalServicesWaitingPeriod                             | 93.30%  | 0.00%          |
| WaitingPeriodDuration                                        | 95.45%  | 0.00%          |
| PlanExpirationDate                                           | 26.10%  | 0.00%          |
| OutOfCountryCoverageDescription                              | 30.91%  | 0.00%          |
| OutOfServiceAreaCoverageDescription                          | 16.72%  | 0.92%          |
| URLForEnrollmentPayment                                      | 3.71%   | 0.00%          |
| FormularyURL                                                 | 6.79%   | 0.00%          |
| IssuerActuarialValue                                         | 64.11%  | 0.00%          |
| AVCalculatorOutputNumber                                     | 22.73%  | 0.00%          |
| MedicalDrugDeductiblesIntegrated                             | 6.79%   | 0.00%          |
| MedicalDrugMaximumOutofPocketIntegrated                      | 6.79%   | 0.00%          |
| SecondTierUtilization                                        | 72.82%  | 0.00%          |
| SBCHavingaBabyDeductible                                     | 6.79%   | 0.00%          |
| SBCHavingaBabyCopayment                                      | 6.79%   | 0.00%          |
| SBCHavingaBabyCoinsurance                                    | 6.79%   | 0.00%          |
| SBCHavingaBabyLimit                                          | 6.79%   | 0.00%          |
| SBCHavingDiabetesDeductible                                  | 6.79%   | 0.00%          |
| SBCHavingDiabetesCopayment                                   | 6.79%   | 0.00%          |
| SBCHavingDiabetesCoinsurance                                 | 6.79%   | 0.00%          |
| SBCHavingDiabetesLimit                                       | 6.79%   | 0.00%          |
| SBCHavingSimplefractureDeductible                            | 6.79%   | 0.00%          |
| SBCHavingSimplefractureCopayment                             | 6.79%   | 0.00%          |
| SBCHavingSimplefractureCoinsurance                           | 6.79%   | 0.00%          |
| SBCHavingSimplefractureLimit                                 | 6.79%   | 0.00%          |
| SpecialtyDrugMaximumCoinsurance                              | 98.64%  | 0.00%          |
| IsHSAEligible                                                | 6.79%   | 0.00%          |
| HSAOrHRAEmployerContribution                                 | 99.00%  | 0.00%          |
| HSAOrHRAEmployerContributionAmount                           | 100.00% | 0.00%          |
| URLForSummaryofBenefitsCoverage                              | 6.20%   | 0.00%          |
| PlanBrochure                                                 | 2.26%   | 0.00%          |

### Rate PUF

| Column                                    | Blank  | Not Applicable |
| ----------------------------------------- | ------ | -------------- |
| Tobacco                                   | 0.02%  | 0.00%          |
| IndividualTobaccoRate                     | 48.53% | 0.00%          |
| Couple                                    | 99.98% | 0.00%          |
| PrimarySubscriberAndOneDependent          | 99.98% | 0.00%          |
| PrimarySubscriberAndTwoDependents         | 99.98% | 0.00%          |
| PrimarySubscriberAndThreeOrMoreDependents | 99.98% | 0.00%          |
| CoupleAndOneDependent                     | 99.98% | 0.00%          |
| CoupleAndTwoDependents                    | 99.98% | 0.00%          |
| CoupleAndThreeOrMoreDependents            | 99.98% | 0.00%          |

### Benefits and Cost Sharing PUF

| Column            | Blank  | Not Applicable |
| ----------------- | ------ | -------------- |
| CopayInnTier1     | 22.84% | 41.21%         |
| CopayInnTier2     | 79.20% | 18.05%         |
| CopayOutofNet     | 22.84% | 72.38%         |
| CoinsInnTier1     | 22.84% | 25.72%         |
| CoinsInnTier2     | 79.20% | 17.54%         |
| CoinsOutofNet     | 22.84% | 1.57%          |
| IsEHB             | 25.29% | 0.00%          |
| QuantLimitOnSvc   | 58.17% | 0.00%          |
| LimitQty          | 85.98% | 0.00%          |
| LimitUnit         | 85.98% | 0.00%          |
| Exclusions        | 94.71% | 0.00%          |
| Explanation       | 67.04% | 0.00%          |
| EHBVarReason      | 78.29% | 0.00%          |
| IsExclFromInnMOOP | 22.84% | 0.00%          |
| IsExclFromOonMOOP | 22.84% | 0.00%          |

### Service Area PUF

| Column                     | Blank  | Not Applicable |
| -------------------------- | ------ | -------------- |
| County                     | 2.90%  | 0.00%          |
| PartialCounty              | 2.90%  | 0.00%          |
| ZipCodes                   | 99.92% | 0.00%          |
| PartialCountyJustification | 99.92% | 0.00%          |

### Business Rules PUF

| Column                       | Blank | Not Applicable |
| ---------------------------- | ----- | -------------- |
| MaximumUnderageDependent     | 0.00% | 1.79%          |
| DependentMaximumAgRule       | 0.00% | 5.25%          |
| MinimumTobaccoFreeMonthsRule | 0.00% | 25.25%         |

## Plan Attributes

4,741 plans, of which 3,817 are medical (not dental-only). The medical plans have 18,712 variant rows.

### StateCode

| StateCode | Rows  | Share  |
| --------- | ----- | ------ |
| TX        | 4,570 | 22.76% |
| FL        | 1,965 | 9.79%  |
| WI        | 1,465 | 7.30%  |
| NC        | 1,318 | 6.57%  |
| TN        | 939   | 4.68%  |
| OH        | 870   | 4.33%  |
| MI        | 831   | 4.14%  |
| OK        | 772   | 3.85%  |
| AZ        | 756   | 3.77%  |
| SC        | 720   | 3.59%  |
| NE        | 689   | 3.43%  |
| LA        | 584   | 2.91%  |
| MO        | 566   | 2.82%  |
| MT        | 394   | 1.96%  |
| IA        | 380   | 1.89%  |
| AL        | 369   | 1.84%  |
| IN        | 353   | 1.76%  |
| SD        | 316   | 1.57%  |
| KS        | 308   | 1.53%  |
| NH        | 300   | 1.49%  |
| UT        | 288   | 1.43%  |
| ND        | 253   | 1.26%  |
| MS        | 249   | 1.24%  |
| AR        | 204   | 1.02%  |
| WY        | 175   | 0.87%  |
| DE        | 155   | 0.77%  |
| HI        | 114   | 0.57%  |
| WV        | 90    | 0.45%  |
| AK        | 83    | 0.41%  |

### MarketCoverage

| MarketCoverage     | Rows   | Share  |
| ------------------ | ------ | ------ |
| Individual         | 19,735 | 98.30% |
| SHOP (Small Group) | 341    | 1.70%  |

### DentalOnlyPlan

| DentalOnlyPlan | Rows   | Share  |
| -------------- | ------ | ------ |
| No             | 18,712 | 93.21% |
| Yes            | 1,364  | 6.79%  |

### MetalLevel

| MetalLevel      | Rows  | Share  |
| --------------- | ----- | ------ |
| Silver          | 9,203 | 45.84% |
| Gold            | 4,489 | 22.36% |
| Expanded Bronze | 4,156 | 20.70% |
| Low             | 785   | 3.91%  |
| High            | 579   | 2.88%  |
| Bronze          | 472   | 2.35%  |
| Catastrophic    | 236   | 1.18%  |
| Platinum        | 156   | 0.78%  |

### PlanType

| PlanType  | Rows   | Share  |
| --------- | ------ | ------ |
| HMO       | 10,719 | 53.39% |
| EPO       | 4,657  | 23.20% |
| PPO       | 2,707  | 13.48% |
| POS       | 1,956  | 9.74%  |
| Indemnity | 37     | 0.18%  |

### CSRVariationType

| CSRVariationType                        | Rows  | Share  |
| --------------------------------------- | ----- | ------ |
| Limited Cost Sharing Plan Variation     | 3,599 | 17.93% |
| Zero Cost Sharing Plan Variation        | 3,599 | 17.93% |
| Standard Silver On Exchange Plan        | 1,351 | 6.73%  |
| Standard Silver Off Exchange Plan       | 1,337 | 6.66%  |
| 73% AV Level Silver Plan                | 1,303 | 6.49%  |
| 87% AV Level Silver Plan                | 1,303 | 6.49%  |
| 94% AV Level Silver Plan                | 1,303 | 6.49%  |
| Standard Bronze On Exchange Plan        | 1,166 | 5.81%  |
| Standard Bronze Off Exchange Plan       | 1,162 | 5.79%  |
| Standard Gold On Exchange Plan          | 1,141 | 5.68%  |
| Standard Gold Off Exchange Plan         | 1,130 | 5.63%  |
| Standard Low On Exchange Plan           | 418   | 2.08%  |
| Standard Low Off Exchange Plan          | 367   | 1.83%  |
| Standard High Off Exchange Plan         | 324   | 1.61%  |
| Standard High On Exchange Plan          | 255   | 1.27%  |
| Standard Catastrophic Off Exchange Plan | 118   | 0.59%  |
| Standard Catastrophic On Exchange Plan  | 118   | 0.59%  |
| Standard Platinum Off Exchange Plan     | 41    | 0.20%  |
| Standard Platinum On Exchange Plan      | 41    | 0.20%  |

### Medical variants

| MedicalDrugDeductiblesIntegrated | Rows   | Share  |
| -------------------------------- | ------ | ------ |
| Yes                              | 16,786 | 89.71% |
| No                               | 1,926  | 10.29% |

| MedicalDrugMaximumOutofPocketIntegrated | Rows   | Share   |
| --------------------------------------- | ------ | ------- |
| Yes                                     | 18,712 | 100.00% |

| MultipleInNetworkTiers | Rows   | Share  |
| ---------------------- | ------ | ------ |
| No                     | 13,353 | 71.36% |
| Yes                    | 5,359  | 28.64% |

| IsHSAEligible | Rows   | Share  |
| ------------- | ------ | ------ |
| No            | 13,712 | 73.28% |
| Yes           | 5,000  | 26.72% |

| DesignType     | Rows   | Share  |
| -------------- | ------ | ------ |
| Not Applicable | 12,613 | 67.41% |
| Design 1       | 5,773  | 30.85% |
| Design 2       | 260    | 1.39%  |
| (blank)        | 66     | 0.35%  |

### Summary of Benefits and Coverage

| SBC URL | Rows   | Share  |
| ------- | ------ | ------ |
| present | 18,672 | 99.79% |
| blank   | 40     | 0.21%  |

The 12 SBC coverage-example columns are filled in on between 18,712 and 18,712 of the 18,712 medical variants.

### Filed in-network individual out-of-pocket maximum above $12,000

No medical variant files a higher amount.

### Deductible and out-of-pocket columns, medical variants

`M`, `D` and `T` mean medical, drug and combined. Columns that no medical variant fills in are left out.

| Column                            | Amount filed | Not applicable | Blank  |
| --------------------------------- | ------------ | -------------- | ------ |
| DEHBDedCombInnOonFamilyPerGroup   | 189          | 1,737          | 16,786 |
| DEHBDedCombInnOonFamilyPerPerson  | 258          | 1,668          | 16,786 |
| DEHBDedCombInnOonIndividual       | 258          | 1,668          | 16,786 |
| DEHBDedInnTier1Coinsurance        | 1,926        | 0              | 16,786 |
| DEHBDedInnTier1FamilyPerGroup     | 1,595        | 331            | 16,786 |
| DEHBDedInnTier1FamilyPerPerson    | 1,814        | 112            | 16,786 |
| DEHBDedInnTier1Individual         | 1,814        | 112            | 16,786 |
| DEHBDedInnTier2Coinsurance        | 465          | 0              | 18,247 |
| DEHBDedInnTier2FamilyPerGroup     | 437          | 28             | 18,247 |
| DEHBDedInnTier2FamilyPerPerson    | 449          | 16             | 18,247 |
| DEHBDedInnTier2Individual         | 449          | 16             | 18,247 |
| DEHBDedOutOfNetFamilyPerGroup     | 178          | 1,748          | 16,786 |
| DEHBDedOutOfNetFamilyPerPerson    | 193          | 1,733          | 16,786 |
| DEHBDedOutOfNetIndividual         | 199          | 1,727          | 16,786 |
| MEHBDedCombInnOonFamilyPerGroup   | 153          | 1,773          | 16,786 |
| MEHBDedCombInnOonFamilyPerPerson  | 153          | 1,773          | 16,786 |
| MEHBDedCombInnOonIndividual       | 153          | 1,773          | 16,786 |
| MEHBDedInnTier1Coinsurance        | 1,926        | 0              | 16,786 |
| MEHBDedInnTier1FamilyPerGroup     | 1,926        | 0              | 16,786 |
| MEHBDedInnTier1FamilyPerPerson    | 1,926        | 0              | 16,786 |
| MEHBDedInnTier1Individual         | 1,926        | 0              | 16,786 |
| MEHBDedInnTier2Coinsurance        | 465          | 0              | 18,247 |
| MEHBDedInnTier2FamilyPerGroup     | 465          | 0              | 18,247 |
| MEHBDedInnTier2FamilyPerPerson    | 465          | 0              | 18,247 |
| MEHBDedInnTier2Individual         | 465          | 0              | 18,247 |
| MEHBDedOutOfNetFamilyPerGroup     | 359          | 1,567          | 16,786 |
| MEHBDedOutOfNetFamilyPerPerson    | 377          | 1,549          | 16,786 |
| MEHBDedOutOfNetIndividual         | 377          | 1,549          | 16,786 |
| TEHBCombInnOonFamilyPerGroupMOOP  | 2,398        | 16,314         | 0      |
| TEHBCombInnOonFamilyPerPersonMOOP | 2,398        | 16,314         | 0      |
| TEHBCombInnOonIndividualMOOP      | 2,398        | 16,314         | 0      |
| TEHBDedCombInnOonFamilyPerGroup   | 2,406        | 14,380         | 1,926  |
| TEHBDedCombInnOonFamilyPerPerson  | 2,400        | 14,386         | 1,926  |
| TEHBDedCombInnOonIndividual       | 2,406        | 14,380         | 1,926  |
| TEHBDedInnTier1Coinsurance        | 16,786       | 0              | 1,926  |
| TEHBDedInnTier1FamilyPerGroup     | 16,786       | 0              | 1,926  |
| TEHBDedInnTier1FamilyPerPerson    | 16,780       | 6              | 1,926  |
| TEHBDedInnTier1Individual         | 16,786       | 0              | 1,926  |
| TEHBDedInnTier2Coinsurance        | 4,894        | 0              | 13,818 |
| TEHBDedInnTier2FamilyPerGroup     | 4,894        | 0              | 13,818 |
| TEHBDedInnTier2FamilyPerPerson    | 4,894        | 0              | 13,818 |
| TEHBDedInnTier2Individual         | 4,894        | 0              | 13,818 |
| TEHBDedOutOfNetFamilyPerGroup     | 3,947        | 12,839         | 1,926  |
| TEHBDedOutOfNetFamilyPerPerson    | 3,959        | 12,827         | 1,926  |
| TEHBDedOutOfNetIndividual         | 3,976        | 12,810         | 1,926  |
| TEHBInnTier1FamilyPerGroupMOOP    | 18,712       | 0              | 0      |
| TEHBInnTier1FamilyPerPersonMOOP   | 18,712       | 0              | 0      |
| TEHBInnTier1IndividualMOOP        | 18,712       | 0              | 0      |
| TEHBInnTier2FamilyPerGroupMOOP    | 5,359        | 0              | 13,353 |
| TEHBInnTier2FamilyPerPersonMOOP   | 5,359        | 0              | 13,353 |
| TEHBInnTier2IndividualMOOP        | 5,359        | 0              | 13,353 |
| TEHBOutOfNetFamilyPerGroupMOOP    | 2,835        | 15,877         | 0      |
| TEHBOutOfNetFamilyPerPersonMOOP   | 2,835        | 15,877         | 0      |
| TEHBOutOfNetIndividualMOOP        | 2,835        | 15,877         | 0      |

## Rate

Age values (52): 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 0-14, 64 and over, Family Option.

| Tobacco, all plans            | Rows      | Share  |
| ----------------------------- | --------- | ------ |
| Tobacco User/Non-Tobacco User | 1,088,952 | 51.47% |
| No Preference                 | 1,026,528 | 48.52% |
|                               | 329       | 0.02%  |

| Tobacco, individual medical plans | Rows      | Share  |
| --------------------------------- | --------- | ------ |
| Tobacco User/Non-Tobacco User     | 1,088,952 | 92.63% |
| No Preference                     | 86,700    | 7.37%  |

| Decimal places in IndividualRate | Rows      | Share  |
| -------------------------------- | --------- | ------ |
| 1                                | 335,573   | 15.86% |
| 2                                | 1,780,236 | 84.14% |

| Decimal places in IndividualTobaccoRate | Rows    | Share  |
| --------------------------------------- | ------- | ------ |
| 1                                       | 110,223 | 10.12% |
| 2                                       | 978,729 | 89.88% |

| Rates of zero | Rows   | Share   |
| ------------- | ------ | ------- |
| other plans   | 69,884 | 100.00% |

| Effective dates          | Rows      | Share  |
| ------------------------ | --------- | ------ |
| 2027-01-01 to 2027-12-31 | 1,863,709 | 88.08% |
| 2027-01-01 to 2027-03-31 | 63,025    | 2.98%  |
| 2027-04-01 to 2027-06-30 | 63,025    | 2.98%  |
| 2027-07-01 to 2027-09-30 | 63,025    | 2.98%  |
| 2027-10-01 to 2027-12-31 | 63,025    | 2.98%  |

Family-tier columns are filled in on 329 rows. Rows with the age value "Family Option" number 329.

### Rating areas

CMS's state pages compared with the areas used in the Rate PUF. Problems are counties or ZIP prefixes that could not be matched to Census counties; they are reported, not corrected.

| State | Areas in Rate PUF | Areas on CMS page | Areas agree | Counties mapped | Problems |
| ----- | ----------------- | ----------------- | ----------- | --------------- | -------- |
| AK    | 3                 | 0                 | no          | 0               | 35       |
| AL    | 13                | 13                | yes         | 67              | 0        |
| AR    | 7                 | 7                 | yes         | 75              | 0        |
| AZ    | 7                 | 7                 | yes         | 15              | 0        |
| DE    | 1                 | 1                 | yes         | 3               | 0        |
| FL    | 67                | 67                | yes         | 67              | 0        |
| HI    | 1                 | 1                 | yes         | 5               | 0        |
| IA    | 7                 | 7                 | yes         | 99              | 0        |
| IN    | 17                | 17                | yes         | 88              | 8        |
| KS    | 7                 | 7                 | yes         | 104             | 2        |
| LA    | 8                 | 8                 | yes         | 63              | 2        |
| MI    | 16                | 16                | yes         | 83              | 0        |
| MO    | 10                | 10                | yes         | 115             | 0        |
| MS    | 6                 | 6                 | yes         | 82              | 0        |
| MT    | 4                 | 4                 | yes         | 56              | 0        |
| NC    | 16                | 16                | yes         | 100             | 0        |
| ND    | 4                 | 4                 | yes         | 52              | 2        |
| NE    | 4                 | 4                 | yes         | 93              | 13       |
| NH    | 1                 | 1                 | yes         | 10              | 0        |
| OH    | 17                | 17                | yes         | 87              | 2        |
| OK    | 5                 | 5                 | yes         | 77              | 0        |
| SC    | 46                | 46                | yes         | 46              | 0        |
| SD    | 4                 | 4                 | yes         | 66              | 0        |
| TN    | 8                 | 8                 | yes         | 95              | 0        |
| TX    | 27                | 27                | yes         | 254             | 0        |
| UT    | 6                 | 6                 | yes         | 29              | 0        |
| WI    | 16                | 16                | yes         | 72              | 0        |
| WV    | 11                | 11                | yes         | 55              | 0        |
| WY    | 3                 | 3                 | yes         | 23              | 0        |

## Benefits and Cost Sharing

An entry is one covered benefit in one network. Tier 2 counts only for plans with a second in-network tier. Benefits that are not covered: 301,831 rows with blank cost sharing.

### Grammar coverage

| Scope              | Entries   | Supported | Unsupported | Coverage |
| ------------------ | --------- | --------- | ----------- | -------- |
| All plans          | 2,313,677 | 2,302,498 | 11,179      | 99.52%   |
| Individual medical | 2,260,008 | 2,249,460 | 10,548      | 99.53%   |
| Slice              | 39,028    | 38,926    | 102         | 99.74%   |

### Patterns in each column

`N` stands for any number above zero and `0` for zero.

#### CopayInnTier1

326 distinct values.

| Pattern                            | Rows    | Share  |
| ---------------------------------- | ------- | ------ |
| Not Applicable                     | 544,435 | 41.21% |
| (blank)                            | 301,831 | 22.84% |
| $N                                 | 188,695 | 14.28% |
| $0                                 | 186,122 | 14.09% |
| No Charge                          | 61,339  | 4.64%  |
| $N Copay after deductible          | 21,400  | 1.62%  |
| No Charge after deductible         | 10,374  | 0.79%  |
| $N Copay per Day                   | 3,511   | 0.27%  |
| $N Copay per Stay after deductible | 1,281   | 0.10%  |
| $N Copay per Stay                  | 989     | 0.07%  |
| $N Copay with deductible           | 514     | 0.04%  |
| $N Copay per Day after deductible  | 329     | 0.02%  |
| $0 Copay after deductible          | 242     | 0.02%  |
| $N Copay per Stay with deductible  | 164     | 0.01%  |
| $0 Copay per Day after deductible  | 12      | 0.00%  |

#### CoinsInnTier1

56 distinct values.

| Pattern                         | Rows    | Share  |
| ------------------------------- | ------- | ------ |
| N% Coinsurance after deductible | 391,412 | 29.62% |
| Not Applicable                  | 339,789 | 25.72% |
| (blank)                         | 301,831 | 22.84% |
| 0%                              | 151,716 | 11.48% |
| N%                              | 68,737  | 5.20%  |
| No Charge after deductible      | 29,534  | 2.24%  |
| No Charge                       | 25,470  | 1.93%  |
| 0% Coinsurance after deductible | 12,749  | 0.96%  |

#### CopayInnTier2

75 distinct values.

| Pattern                    | Rows      | Share  |
| -------------------------- | --------- | ------ |
| (blank)                    | 1,046,375 | 79.20% |
| Not Applicable             | 238,490   | 18.05% |
| $0                         | 24,021    | 1.82%  |
| $N                         | 9,863     | 0.75%  |
| $N Copay after deductible  | 1,025     | 0.08%  |
| No Charge                  | 928       | 0.07%  |
| No Charge after deductible | 516       | 0.04%  |
| $N Copay per Day           | 20        | 0.00%  |

#### CoinsInnTier2

29 distinct values.

| Pattern                         | Rows      | Share  |
| ------------------------------- | --------- | ------ |
| (blank)                         | 1,046,375 | 79.20% |
| Not Applicable                  | 231,743   | 17.54% |
| 0%                              | 21,437    | 1.62%  |
| N% Coinsurance after deductible | 19,162    | 1.45%  |
| N%                              | 1,899     | 0.14%  |
| 0% Coinsurance after deductible | 256       | 0.02%  |
| No Charge after deductible      | 249       | 0.02%  |
| No Charge                       | 117       | 0.01%  |

#### CopayOutofNet

150 distinct values.

| Pattern                           | Rows    | Share  |
| --------------------------------- | ------- | ------ |
| Not Applicable                    | 956,317 | 72.38% |
| (blank)                           | 301,831 | 22.84% |
| $0                                | 36,638  | 2.77%  |
| $N                                | 11,973  | 0.91%  |
| $N Copay per Stay with deductible | 4,014   | 0.30%  |
| No Charge                         | 3,907   | 0.30%  |
| $N Copay with deductible          | 3,046   | 0.23%  |
| $N Copay after deductible         | 2,715   | 0.21%  |
| No Charge after deductible        | 762     | 0.06%  |
| $N Copay per Stay                 | 17      | 0.00%  |
| $0 Copay after deductible         | 16      | 0.00%  |
| $N Copay per Day                  | 2       | 0.00%  |

#### CoinsOutofNet

44 distinct values.

| Pattern                         | Rows    | Share  |
| ------------------------------- | ------- | ------ |
| N%                              | 799,182 | 60.49% |
| (blank)                         | 301,831 | 22.84% |
| N% Coinsurance after deductible | 153,821 | 11.64% |
| 0%                              | 37,477  | 2.84%  |
| Not Applicable                  | 20,779  | 1.57%  |
| No Charge after deductible      | 4,183   | 0.32%  |
| No Charge                       | 3,008   | 0.23%  |
| 0% Coinsurance after deductible | 957     | 0.07%  |

### Copay and coinsurance pairs, all plans

| Network        | Copay                              | Coinsurance                     | Outcome                  | Entries | Cumulative |
| -------------- | ---------------------------------- | ------------------------------- | ------------------------ | ------- | ---------- |
| OUT_OF_NETWORK | Not Applicable                     | N%                              | coinsurance              | 799,039 | 34.54%     |
| IN_TIER_1      | Not Applicable                     | N% Coinsurance after deductible | coinsurance              | 385,550 | 51.20%     |
| IN_TIER_2      | Not Applicable                     | Not Applicable                  | noSeparateTier           | 216,017 | 60.54%     |
| IN_TIER_1      | $N                                 | Not Applicable                  | copay                    | 188,071 | 68.66%     |
| OUT_OF_NETWORK | Not Applicable                     | N% Coinsurance after deductible | coinsurance              | 146,401 | 74.99%     |
| IN_TIER_1      | $0                                 | 0%                              | none                     | 123,437 | 80.33%     |
| IN_TIER_1      | Not Applicable                     | N%                              | coinsurance              | 68,306  | 83.28%     |
| IN_TIER_1      | $0                                 | Not Applicable                  | none                     | 62,616  | 85.99%     |
| IN_TIER_1      | No Charge                          | Not Applicable                  | none                     | 56,148  | 88.41%     |
| OUT_OF_NETWORK | $0                                 | 0%                              | none                     | 34,434  | 89.90%     |
| IN_TIER_1      | Not Applicable                     | No Charge after deductible      | none                     | 28,831  | 91.15%     |
| IN_TIER_1      | Not Applicable                     | 0%                              | none                     | 28,238  | 92.37%     |
| IN_TIER_1      | Not Applicable                     | No Charge                       | none                     | 20,790  | 93.27%     |
| IN_TIER_2      | $0                                 | 0%                              | none                     | 20,350  | 94.15%     |
| IN_TIER_1      | $N Copay after deductible          | Not Applicable                  | copay                    | 20,245  | 95.02%     |
| IN_TIER_2      | Not Applicable                     | N% Coinsurance after deductible | coinsurance              | 19,089  | 95.85%     |
| IN_TIER_1      | Not Applicable                     | 0% Coinsurance after deductible | none                     | 12,435  | 96.38%     |
| OUT_OF_NETWORK | $N                                 | Not Applicable                  | copay                    | 11,870  | 96.90%     |
| IN_TIER_2      | $N                                 | Not Applicable                  | copay                    | 9,863   | 97.32%     |
| IN_TIER_1      | No Charge after deductible         | Not Applicable                  | none                     | 6,685   | 97.61%     |
| IN_TIER_1      | No Charge                          | No Charge                       | none                     | 4,653   | 97.81%     |
| OUT_OF_NETWORK | Not Applicable                     | No Charge after deductible      | none                     | 4,046   | 97.99%     |
| OUT_OF_NETWORK | $N Copay per Stay with deductible  | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 3,945   | 98.16%     |
| IN_TIER_2      | $0                                 | Not Applicable                  | none                     | 3,670   | 98.32%     |
| IN_TIER_1      | $N Copay per Day                   | Not Applicable                  | copay                    | 3,511   | 98.47%     |
| OUT_OF_NETWORK | No Charge                          | Not Applicable                  | none                     | 3,297   | 98.61%     |
| IN_TIER_1      | No Charge after deductible         | N% Coinsurance after deductible | coinsurance              | 3,088   | 98.74%     |
| OUT_OF_NETWORK | Not Applicable                     | 0%                              | none                     | 2,963   | 98.87%     |
| OUT_OF_NETWORK | $N Copay with deductible           | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 2,911   | 99.00%     |
| OUT_OF_NETWORK | Not Applicable                     | No Charge                       | none                     | 2,564   | 99.11%     |
| OUT_OF_NETWORK | $N Copay after deductible          | Not Applicable                  | copay                    | 2,366   | 99.21%     |
| OUT_OF_NETWORK | $0                                 | Not Applicable                  | none                     | 2,092   | 99.30%     |
| IN_TIER_2      | Not Applicable                     | N%                              | coinsurance              | 1,866   | 99.38%     |
| IN_TIER_1      | $N Copay after deductible          | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 1,136   | 99.43%     |
| IN_TIER_2      | Not Applicable                     | 0%                              | none                     | 1,075   | 99.48%     |
| IN_TIER_2      | $N Copay after deductible          | Not Applicable                  | copay                    | 1,025   | 99.52%     |
| IN_TIER_1      | $N Copay per Stay                  | Not Applicable                  | copay                    | 953     | 99.56%     |
| OUT_OF_NETWORK | Not Applicable                     | 0% Coinsurance after deductible | none                     | 931     | 99.60%     |
| IN_TIER_2      | No Charge                          | Not Applicable                  | none                     | 752     | 99.64%     |
| IN_TIER_1      | $N Copay per Stay after deductible | Not Applicable                  | copay                    | 683     | 99.67%     |
| OUT_OF_NETWORK | No Charge after deductible         | Not Applicable                  | none                     | 664     | 99.69%     |
| IN_TIER_1      | $N Copay per Stay after deductible | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 598     | 99.72%     |
| IN_TIER_1      | $N Copay with deductible           | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 404     | 99.74%     |
| IN_TIER_2      | No Charge after deductible         | Not Applicable                  | none                     | 396     | 99.75%     |
| OUT_OF_NETWORK | No Charge                          | No Charge                       | none                     | 380     | 99.77%     |
| IN_TIER_1      | No Charge after deductible         | No Charge after deductible      | none                     | 377     | 99.79%     |
| OUT_OF_NETWORK | Not Applicable                     | Not Applicable                  | none                     | 373     | 99.80%     |
| OUT_OF_NETWORK | $N Copay after deductible          | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 342     | 99.82%     |
| IN_TIER_1      | $N Copay per Day after deductible  | Not Applicable                  | copay                    | 329     | 99.83%     |
| IN_TIER_1      | Not Applicable                     | Not Applicable                  | none                     | 285     | 99.84%     |
| IN_TIER_2      | Not Applicable                     | 0% Coinsurance after deductible | none                     | 246     | 99.86%     |
| IN_TIER_1      | No Charge                          | N%                              | NO_CHARGE_CONFLICT       | 239     | 99.87%     |
| IN_TIER_1      | $0 Copay after deductible          | Not Applicable                  | none                     | 238     | 99.88%     |
| IN_TIER_1      | $N                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 224     | 99.89%     |
| IN_TIER_1      | No Charge after deductible         | 0% Coinsurance after deductible | none                     | 224     | 99.90%     |
| IN_TIER_1      | $N                                 | No Charge after deductible      | DEDUCTIBLE_CONFLICT      | 195     | 99.90%     |
| IN_TIER_1      | No Charge                          | N% Coinsurance after deductible | NO_CHARGE_CONFLICT       | 192     | 99.91%     |
| IN_TIER_1      | $N Copay per Stay with deductible  | N% Coinsurance after deductible | COMBINATION_UNDEFINED    | 164     | 99.92%     |
| IN_TIER_1      | $N                                 | N%                              | COMBINATION_UNDEFINED    | 150     | 99.93%     |
| IN_TIER_2      | Not Applicable                     | No Charge after deductible      | none                     | 123     | 99.93%     |
| IN_TIER_2      | No Charge after deductible         | No Charge after deductible      | none                     | 120     | 99.94%     |
| OUT_OF_NETWORK | $N Copay with deductible           | No Charge after deductible      | copay                    | 112     | 99.94%     |
| IN_TIER_1      | $N Copay with deductible           | No Charge after deductible      | copay                    | 97      | 99.95%     |
| OUT_OF_NETWORK | No Charge                          | N% Coinsurance after deductible | NO_CHARGE_CONFLICT       | 89      | 99.95%     |
| IN_TIER_2      | Not Applicable                     | No Charge                       | none                     | 74      | 99.95%     |
| IN_TIER_2      | No Charge                          | N% Coinsurance after deductible | NO_CHARGE_CONFLICT       | 73      | 99.96%     |
| OUT_OF_NETWORK | No Charge                          | 0%                              | none                     | 70      | 99.96%     |
| OUT_OF_NETWORK | $N Copay per Stay with deductible  | Not Applicable                  | copay                    | 69      | 99.96%     |
| OUT_OF_NETWORK | No Charge after deductible         | N% Coinsurance after deductible | coinsurance              | 68      | 99.96%     |
| IN_TIER_1      | No Charge                          | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 66      | 99.97%     |
| OUT_OF_NETWORK | $0                                 | No Charge                       | none                     | 64      | 99.97%     |
| OUT_OF_NETWORK | No Charge                          | N%                              | NO_CHARGE_CONFLICT       | 61      | 99.97%     |
| IN_TIER_1      | $0                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 56      | 99.98%     |
| OUT_OF_NETWORK | $N                                 | N%                              | COMBINATION_UNDEFINED    | 48      | 99.98%     |
| OUT_OF_NETWORK | $N                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 45      | 99.98%     |
| IN_TIER_2      | No Charge                          | No Charge                       | none                     | 42      | 99.98%     |
| IN_TIER_1      | $N Copay per Stay                  | N%                              | COMBINATION_UNDEFINED    | 36      | 99.98%     |
| IN_TIER_2      | No Charge                          | N%                              | NO_CHARGE_CONFLICT       | 33      | 99.98%     |
| IN_TIER_1      | No Charge                          | 0%                              | none                     | 30      | 99.99%     |
| IN_TIER_1      | $N                                 | No Charge                       | NO_CHARGE_CONFLICT       | 26      | 99.99%     |
| OUT_OF_NETWORK | $0                                 | N%                              | COMBINATION_UNDEFINED    | 24      | 99.99%     |
| OUT_OF_NETWORK | $N Copay with deductible           | Not Applicable                  | copay                    | 23      | 99.99%     |
| OUT_OF_NETWORK | $0                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 20      | 99.99%     |
| IN_TIER_2      | $N Copay per Day                   | Not Applicable                  | copay                    | 20      | 99.99%     |
| IN_TIER_1      | $N Copay after deductible          | No Charge after deductible      | copay                    | 19      | 99.99%     |
| IN_TIER_1      | $N                                 | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 18      | 99.99%     |
| OUT_OF_NETWORK | No Charge after deductible         | No Charge after deductible      | none                     | 18      | 99.99%     |
| OUT_OF_NETWORK | $0 Copay after deductible          | Not Applicable                  | none                     | 16      | 99.99%     |
| IN_TIER_1      | $N Copay with deductible           | Not Applicable                  | copay                    | 13      | 99.99%     |
| IN_TIER_1      | $0 Copay per Day after deductible  | Not Applicable                  | none                     | 12      | 99.99%     |
| IN_TIER_2      | No Charge                          | 0%                              | none                     | 12      | 99.99%     |
| OUT_OF_NETWORK | No Charge after deductible         | 0% Coinsurance after deductible | none                     | 12      | 100.00%    |
| IN_TIER_1      | $N                                 | 0%                              | COPAY_DURATION_AMBIGUOUS | 11      | 100.00%    |
| IN_TIER_1      | No Charge                          | No Charge after deductible      | DEDUCTIBLE_CONFLICT      | 11      | 100.00%    |
| OUT_OF_NETWORK | $N                                 | 0%                              | COPAY_DURATION_AMBIGUOUS | 10      | 100.00%    |
| IN_TIER_2      | No Charge                          | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 10      | 100.00%    |
| OUT_OF_NETWORK | No Charge                          | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 10      | 100.00%    |
| OUT_OF_NETWORK | $N Copay per Stay                  | Not Applicable                  | copay                    | 9       | 100.00%    |
| OUT_OF_NETWORK | $N Copay per Stay                  | N%                              | COMBINATION_UNDEFINED    | 8       | 100.00%    |
| OUT_OF_NETWORK | $N Copay after deductible          | No Charge after deductible      | copay                    | 7       | 100.00%    |
| IN_TIER_1      | $0                                 | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 6       | 100.00%    |
| IN_TIER_1      | $0                                 | N%                              | COMBINATION_UNDEFINED    | 6       | 100.00%    |
| IN_TIER_2      | No Charge                          | No Charge after deductible      | DEDUCTIBLE_CONFLICT      | 6       | 100.00%    |
| OUT_OF_NETWORK | $0                                 | 0% Coinsurance after deductible | DEDUCTIBLE_CONFLICT      | 4       | 100.00%    |
| IN_TIER_1      | $0 Copay after deductible          | No Charge after deductible      | none                     | 4       | 100.00%    |
| OUT_OF_NETWORK | $N Copay per Day                   | N%                              | COMBINATION_UNDEFINED    | 2       | 100.00%    |
| IN_TIER_1      | $0                                 | No Charge                       | none                     | 1       | 100.00%    |
| IN_TIER_2      | $0                                 | No Charge                       | none                     | 1       | 100.00%    |

### Copay and coinsurance pairs, slice

| Network        | Copay                              | Coinsurance                     | Outcome               | Entries | Cumulative |
| -------------- | ---------------------------------- | ------------------------------- | --------------------- | ------- | ---------- |
| OUT_OF_NETWORK | Not Applicable                     | N%                              | coinsurance           | 17,757  | 45.50%     |
| IN_TIER_1      | Not Applicable                     | N% Coinsurance after deductible | coinsurance           | 7,682   | 65.18%     |
| IN_TIER_1      | $N                                 | Not Applicable                  | copay                 | 3,424   | 73.95%     |
| IN_TIER_1      | $0                                 | 0%                              | none                  | 1,766   | 78.48%     |
| IN_TIER_1      | Not Applicable                     | 0%                              | none                  | 1,448   | 82.19%     |
| IN_TIER_1      | $0                                 | Not Applicable                  | none                  | 1,395   | 85.76%     |
| IN_TIER_1      | Not Applicable                     | N%                              | coinsurance           | 1,132   | 88.66%     |
| IN_TIER_2      | Not Applicable                     | Not Applicable                  | noSeparateTier        | 1,118   | 91.53%     |
| IN_TIER_1      | Not Applicable                     | No Charge after deductible      | none                  | 720     | 93.37%     |
| OUT_OF_NETWORK | Not Applicable                     | N% Coinsurance after deductible | coinsurance           | 454     | 94.54%     |
| IN_TIER_1      | Not Applicable                     | 0% Coinsurance after deductible | none                  | 362     | 95.46%     |
| IN_TIER_1      | No Charge                          | Not Applicable                  | none                  | 310     | 96.26%     |
| OUT_OF_NETWORK | $N                                 | Not Applicable                  | copay                 | 291     | 97.00%     |
| IN_TIER_1      | $N Copay after deductible          | Not Applicable                  | copay                 | 229     | 97.59%     |
| IN_TIER_1      | Not Applicable                     | No Charge                       | none                  | 225     | 98.17%     |
| OUT_OF_NETWORK | $0                                 | 0%                              | none                  | 105     | 98.44%     |
| OUT_OF_NETWORK | $0                                 | Not Applicable                  | none                  | 103     | 98.70%     |
| IN_TIER_1      | $N Copay per Day                   | Not Applicable                  | copay                 | 69      | 98.88%     |
| OUT_OF_NETWORK | Not Applicable                     | 0%                              | none                  | 61      | 99.03%     |
| IN_TIER_1      | $N Copay after deductible          | N% Coinsurance after deductible | COMBINATION_UNDEFINED | 51      | 99.16%     |
| IN_TIER_2      | Not Applicable                     | N% Coinsurance after deductible | coinsurance           | 46      | 99.28%     |
| OUT_OF_NETWORK | Not Applicable                     | No Charge after deductible      | none                  | 45      | 99.40%     |
| IN_TIER_2      | $N                                 | Not Applicable                  | copay                 | 33      | 99.48%     |
| OUT_OF_NETWORK | Not Applicable                     | Not Applicable                  | none                  | 33      | 99.57%     |
| IN_TIER_1      | $N Copay per Stay after deductible | N% Coinsurance after deductible | COMBINATION_UNDEFINED | 27      | 99.64%     |
| IN_TIER_1      | No Charge                          | No Charge                       | none                  | 27      | 99.71%     |
| OUT_OF_NETWORK | $N Copay after deductible          | Not Applicable                  | copay                 | 24      | 99.77%     |
| IN_TIER_1      | $N Copay per Stay                  | Not Applicable                  | copay                 | 21      | 99.82%     |
| OUT_OF_NETWORK | Not Applicable                     | 0% Coinsurance after deductible | none                  | 21      | 99.87%     |
| IN_TIER_2      | Not Applicable                     | 0%                              | none                  | 12      | 99.91%     |
| OUT_OF_NETWORK | $N Copay after deductible          | N% Coinsurance after deductible | COMBINATION_UNDEFINED | 9       | 99.93%     |
| IN_TIER_2      | $0                                 | Not Applicable                  | none                  | 8       | 99.95%     |
| IN_TIER_1      | $0                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT   | 6       | 99.96%     |
| IN_TIER_1      | $N                                 | N% Coinsurance after deductible | DEDUCTIBLE_CONFLICT   | 6       | 99.98%     |
| IN_TIER_2      | $N Copay after deductible          | Not Applicable                  | copay                 | 3       | 99.99%     |
| IN_TIER_1      | No Charge                          | N% Coinsurance after deductible | NO_CHARGE_CONFLICT    | 3       | 99.99%     |
| IN_TIER_2      | Not Applicable                     | N%                              | coinsurance           | 2       | 100.00%    |

### Coverage, limit and exclusion columns

| IsCovered   | Rows      | Share  |
| ----------- | --------- | ------ |
| Covered     | 1,019,407 | 77.16% |
| Not Covered | 301,831   | 22.84% |

| IsEHB   | Rows    | Share  |
| ------- | ------- | ------ |
| Yes     | 987,158 | 74.71% |
| (blank) | 334,080 | 25.29% |

| QuantLimitOnSvc | Rows    | Share  |
| --------------- | ------- | ------ |
| (blank)         | 768,624 | 58.17% |
| No              | 367,412 | 27.81% |
| Yes             | 185,202 | 14.02% |

| LimitUnit                       | Rows      | Share  |
| ------------------------------- | --------- | ------ |
| (blank)                         | 1,136,036 | 85.98% |
| Visit(s) per Year               | 55,054    | 4.17%  |
| Visit(s) per Benefit Period     | 45,225    | 3.42%  |
| Exam(s) per Year                | 12,086    | 0.91%  |
| Item(s) per Year                | 10,309    | 0.78%  |
| Days per Benefit Period         | 8,855     | 0.67%  |
| Item(s) per 3 Years             | 8,738     | 0.66%  |
| Days per Year                   | 7,773     | 0.59%  |
| Item(s) per Benefit Period      | 7,332     | 0.55%  |
| Days per Month                  | 6,688     | 0.51%  |
| Dollars per Year                | 4,641     | 0.35%  |
| Exam(s) per Benefit Period      | 4,234     | 0.32%  |
| Treatment(s) per Lifetime       | 1,472     | 0.11%  |
| Visit(s) per 6 Months           | 1,465     | 0.11%  |
| Dollars per Episode             | 1,328     | 0.10%  |
| Procedure(s) per Lifetime       | 1,285     | 0.10%  |
| Days per Stay                   | 1,218     | 0.09%  |
| Exam(s) per 6 Months            | 907       | 0.07%  |
| Item(s) per Month               | 873       | 0.07%  |
| Treatment(s) per Week           | 817       | 0.06%  |
| Dollars per Benefit Period      | 592       | 0.04%  |
| Months per Episode              | 511       | 0.04%  |
| Procedure(s) per Benefit Period | 497       | 0.04%  |
| Days per Admission              | 471       | 0.04%  |
| Procedure(s) per 3 Years        | 379       | 0.03%  |
| Procedure(s) per Year           | 317       | 0.02%  |
| Treatment(s) per Year           | 284       | 0.02%  |
| Months per 3 Years              | 152       | 0.01%  |
| Exam(s) per Transplant          | 151       | 0.01%  |
| Procedure(s) per 2 Years        | 151       | 0.01%  |
| Treatment(s) per Benefit Period | 144       | 0.01%  |
| Visit(s) per 3 Years            | 138       | 0.01%  |
| Hours per Benefit Period        | 132       | 0.01%  |
| Item(s) per 2 Years             | 122       | 0.01%  |
| Item(s) per 6 Months            | 118       | 0.01%  |
| Days per Episode                | 115       | 0.01%  |
| Hours per Year                  | 111       | 0.01%  |
| Item(s) per Procedure           | 74        | 0.01%  |
| Treatment(s) per Episode        | 54        | 0.00%  |
| Procedure(s) per 6 Months       | 52        | 0.00%  |
| Dollars per Procedure           | 49        | 0.00%  |
| Months per Lifetime             | 49        | 0.00%  |
| Visit(s) per 2 Years            | 49        | 0.00%  |
| Dollars per Lifetime            | 46        | 0.00%  |
| Exam(s) per 2 Years             | 45        | 0.00%  |
| Treatment(s) per 2 Years        | 44        | 0.00%  |
| Months per Procedure            | 26        | 0.00%  |
| Treatment(s) per 6 Months       | 12        | 0.00%  |
| Days per Lifetime               | 11        | 0.00%  |
| Treatment(s) per Procedure      | 6         | 0.00%  |

| EHBVarReason                   | Rows      | Share  |
| ------------------------------ | --------- | ------ |
| (blank)                        | 1,034,424 | 78.29% |
| Substantially Equal            | 138,596   | 10.49% |
| Additional EHB Benefit         | 58,019    | 4.39%  |
| Dental Only Plan Available     | 51,429    | 3.89%  |
| Not EHB                        | 18,087    | 1.37%  |
| Other Law/Regulation           | 16,991    | 1.29%  |
| Not EHB - Defrayed to Issuer   | 2,781     | 0.21%  |
| Not EHB - Defrayed to Enrollee | 524       | 0.04%  |
| Substituted                    | 387       | 0.03%  |

| IsExclFromInnMOOP | Rows      | Share  |
| ----------------- | --------- | ------ |
| No                | 1,006,623 | 76.19% |
| (blank)           | 301,831   | 22.84% |
| Yes               | 12,784    | 0.97%  |

| IsExclFromOonMOOP | Rows    | Share  |
| ----------------- | ------- | ------ |
| Yes               | 551,245 | 41.72% |
| No                | 468,162 | 35.43% |
| (blank)           | 301,831 | 22.84% |

Free-text and quantity columns with a value: `Explanation` 435,520, `LimitQty` 185,202, `Exclusions` 69,923.

## Service Area

225 service areas cover a whole state and 351 list counties. An area here is one combination of issuer, area, market and dental flag. County lists have 1 to 238 counties, with a median of 8.

6 rows are for part of a county (MI 4, TX 2), and 6 rows list ZIP codes.

| State | Rows  | Share  |
| ----- | ----- | ------ |
| TX    | 1,856 | 23.92% |
| MI    | 1,004 | 12.94% |
| FL    | 599   | 7.72%  |
| NC    | 415   | 5.35%  |
| OH    | 404   | 5.21%  |
| MO    | 386   | 4.97%  |
| KS    | 343   | 4.42%  |
| NE    | 292   | 3.76%  |
| IA    | 281   | 3.62%  |
| LA    | 261   | 3.36%  |
| OK    | 257   | 3.31%  |
| WI    | 251   | 3.23%  |
| TN    | 209   | 2.69%  |
| AL    | 140   | 1.80%  |
| IN    | 140   | 1.80%  |
| SD    | 124   | 1.60%  |
| SC    | 117   | 1.51%  |
| ND    | 114   | 1.47%  |
| MS    | 108   | 1.39%  |
| UT    | 103   | 1.33%  |
| MT    | 82    | 1.06%  |
| AZ    | 77    | 0.99%  |
| AR    | 57    | 0.73%  |
| WV    | 47    | 0.61%  |
| AK    | 42    | 0.54%  |
| WY    | 26    | 0.34%  |
| NH    | 12    | 0.15%  |
| HI    | 7     | 0.09%  |
| DE    | 5     | 0.06%  |

## Business Rules

| MedicalDentalBoth | Rows  | Share  |
| ----------------- | ----- | ------ |
| Medical           | 2,902 | 61.21% |
| Both              | 1,060 | 22.36% |
| Dental            | 779   | 16.43% |

| MedicalDentalIndicator | Rows  | Share  |
| ---------------------- | ----- | ------ |
| Medical                | 3,820 | 80.57% |
| Dental                 | 921   | 19.43% |

| MaximumUnderageDependent | Rows  | Share  |
| ------------------------ | ----- | ------ |
| 2                        | 4     | 0.08%  |
| 3                        | 4,652 | 98.12% |
| Not Applicable           | 85    | 1.79%  |

| DependentMaximumAgRule | Rows  | Share  |
| ---------------------- | ----- | ------ |
| 18                     | 9     | 0.19%  |
| 19                     | 10    | 0.21%  |
| 21                     | 20    | 0.42%  |
| 25                     | 3,900 | 82.26% |
| 26                     | 284   | 5.99%  |
| 29                     | 186   | 3.92%  |
| 30                     | 83    | 1.75%  |
| Not Applicable         | 249   | 5.25%  |

| AgeDeterminationRule  | Rows  | Share   |
| --------------------- | ----- | ------- |
| Age on effective date | 4,741 | 100.00% |

| MinimumTobaccoFreeMonthsRule | Rows  | Share  |
| ---------------------------- | ----- | ------ |
| 6                            | 3,544 | 74.75% |
| Not Applicable               | 1,197 | 25.25% |

| MarketCoverage     | Rows  | Share  |
| ------------------ | ----- | ------ |
| Individual         | 4,502 | 94.96% |
| SHOP (Small Group) | 239   | 5.04%  |

| DentalOnlyPlan | Rows  | Share  |
| -------------- | ----- | ------ |
| No             | 3,817 | 80.51% |
| Yes            | 924   | 19.49% |

## Slice selection

Each row is the best group of 2 to 4 adjacent counties in a state. Groups are ordered by criteria met, then by number of issuers, number of rating areas, fewest counties and lowest county codes.

- `issuers`: At least 3 issuers
- `metals`: Bronze, silver, gold, platinum and catastrophic plans, and all three silver CSR variants
- `hsa`: HSA-eligible plans
- `unsupported`: At least one plan with unsupported cost sharing
- `ratingAreas`: At least 2 rating areas in 2-4 adjacent counties
- `sbc`: SBC URLs for most plan variants
- `size`: 30-80 plans

| State | Met | Missed                                  | Issuers | Plans | Metal levels                                 | Full CSR silver | HSA | Unsupported | Rating areas   | SBC URL | Counties                   |
| ----- | --- | --------------------------------------- | ------- | ----- | -------------------------------------------- | --------------- | --- | ----------- | -------------- | ------- | -------------------------- |
| WI    | 7/7 | -                                       | 6       | 74    | Bronze, Silver, Gold, Platinum, Catastrophic | 24              | 32  | 2           | 2, 11, 14, 15  | 100.0%  | 55025, 55027, 55047, 55105 |
| UT    | 7/7 | -                                       | 5       | 43    | Bronze, Silver, Gold, Platinum, Catastrophic | 14              | 12  | 2           | 1, 2, 3, 4     | 90.1%   | 49003, 49005, 49045, 49049 |
| FL    | 6/7 | size                                    | 10      | 276   | Bronze, Silver, Gold, Platinum, Catastrophic | 97              | 96  | 14          | 1, 34, 41, 64  | 100.0%  | 12001, 12069, 12083, 12127 |
| MI    | 6/7 | metals                                  | 6       | 69    | Bronze, Silver, Gold, Catastrophic           | 23              | 25  | 2           | 6, 8, 13, 15   | 100.0%  | 26011, 26051, 26063, 26129 |
| MO    | 6/7 | metals                                  | 6       | 72    | Bronze, Silver, Gold, Catastrophic           | 27              | 27  | 5           | 3, 4, 7        | 100.0%  | 29011, 29013, 29037, 29217 |
| OH    | 6/7 | metals                                  | 5       | 78    | Bronze, Silver, Gold, Catastrophic           | 29              | 30  | 6           | 6, 7, 9, 12    | 100.0%  | 39005, 39033, 39077, 39083 |
| SC    | 6/7 | metals                                  | 5       | 70    | Bronze, Silver, Gold, Catastrophic           | 22              | 26  | 3           | 2, 3, 6, 15    | 100.0%  | 45003, 45005, 45011, 45029 |
| AZ    | 6/7 | metals                                  | 5       | 71    | Bronze, Silver, Gold                         | 26              | 24  | 6           | 1, 6, 7        | 100.0%  | 04001, 04003, 04009, 04023 |
| KS    | 6/7 | metals                                  | 5       | 57    | Bronze, Silver, Gold                         | 17              | 24  | 8           | 1, 2, 7        | 100.0%  | 20001, 20003, 20059, 20091 |
| OK    | 6/7 | metals                                  | 5       | 78    | Bronze, Silver, Gold, Catastrophic           | 30              | 27  | 18          | 2, 5           | 100.0%  | 40011, 40015, 40031, 40073 |
| AR    | 6/7 | unsupported                             | 4       | 38    | Bronze, Silver, Gold, Platinum, Catastrophic | 9               | 15  | 0           | 1, 4, 5, 6     | 100.0%  | 05013, 05019, 05039, 05053 |
| IN    | 6/7 | metals                                  | 4       | 55    | Bronze, Silver, Gold, Catastrophic           | 19              | 21  | 6           | 10, 11, 12, 13 | 100.0%  | 18005, 18013, 18059, 18145 |
| TN    | 6/7 | metals                                  | 4       | 73    | Bronze, Silver, Gold, Platinum               | 26              | 24  | 8           | 3, 7           | 100.0%  | 47007, 47035               |
| TX    | 6/7 | metals                                  | 4       | 80    | Bronze, Silver, Gold, Catastrophic           | 26              | 28  | 20          | 12, 18         | 100.0%  | 48013, 48311               |
| SD    | 6/7 | metals                                  | 3       | 42    | Bronze, Silver, Gold                         | 15              | 15  | 2           | 1, 3, 4        | 100.0%  | 46031, 46117, 46137        |
| LA    | 5/7 | metals, unsupported                     | 6       | 74    | Bronze, Silver, Gold                         | 24              | 27  | 0           | 3, 4, 6        | 100.0%  | 22001, 22003, 22053, 22079 |
| NE    | 5/7 | metals, unsupported                     | 5       | 49    | Bronze, Silver, Gold                         | 18              | 16  | 0           | 3, 4           | 100.0%  | 31009, 31017               |
| NC    | 5/7 | metals, unsupported                     | 5       | 73    | Bronze, Silver, Gold                         | 27              | 27  | 0           | 11, 13         | 100.0%  | 37001, 37037, 37183        |
| AL    | 5/7 | metals, unsupported                     | 4       | 60    | Bronze, Silver, Gold, Catastrophic           | 24              | 21  | 0           | 3, 11, 12, 13  | 100.0%  | 01001, 01021, 01065, 01105 |
| IA    | 5/7 | metals, unsupported                     | 4       | 61    | Bronze, Silver, Gold                         | 18              | 24  | 0           | 1, 2, 3, 4     | 100.0%  | 19027, 19047, 19049, 19077 |
| MS    | 5/7 | metals, unsupported                     | 3       | 43    | Bronze, Silver, Gold                         | 16              | 15  | 0           | 3, 4, 5, 6     | 100.0%  | 28031, 28035, 28127, 28131 |
| ND    | 5/7 | metals, unsupported                     | 3       | 44    | Bronze, Silver, Gold, Catastrophic           | 16              | 20  | 0           | 2, 3, 4        | 100.0%  | 38017, 38035, 38091        |
| MT    | 5/7 | issuers, metals                         | 2       | 73    | Bronze, Silver, Gold, Catastrophic           | 19              | 29  | 57          | 1, 2, 3, 4     | 100.0%  | 30029, 30049, 30059, 30097 |
| NH    | 4/7 | metals, ratingAreas, size               | 3       | 28    | Bronze, Silver, Gold, Catastrophic           | 10              | 12  | 1           | 1              | 100.0%  | 33001, 33003               |
| WV    | 3/7 | issuers, metals, unsupported, size      | 2       | 20    | Bronze, Silver, Gold, Catastrophic           | 4               | 9   | 0           | 1, 2, 3, 10    | 100.0%  | 54005, 54015, 54035, 54039 |
| WY    | 3/7 | issuers, metals, unsupported, size      | 2       | 29    | Bronze, Silver, Gold                         | 11              | 10  | 0           | 1, 2, 3        | 100.0%  | 56001, 56007, 56021, 56025 |
| DE    | 3/7 | issuers, unsupported, ratingAreas, size | 2       | 29    | Bronze, Silver, Gold, Platinum, Catastrophic | 6               | 11  | 0           | 1              | 100.0%  | 10001, 10003               |
| HI    | 3/7 | issuers, metals, ratingAreas, size      | 2       | 16    | Bronze, Silver, Gold, Platinum               | 4               | 4   | 15          | 1              | 96.1%   | 15005, 15009               |

Chosen: WI, Dane County (55025, rating area 2), Dodge County (55027, rating area 11), Green Lake County (55047, rating area 15), Rock County (55105, rating area 14).
