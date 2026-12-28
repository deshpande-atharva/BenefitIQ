# Supported-rule boundary, engine 1.3.0

The engine calculates only what is listed as supported. Anything else gives an Unknown or Unsupported result with a reason code, never a zero and never a guess. "Unknown" means a value is missing. "Unsupported" means the value exists but the engine does not model it.

## Premiums

| Supported                                                                              | Rule                     |
| -------------------------------------------------------------------------------------- | ------------------------ |
| Rate by age band and rating area                                                       | 45 CFR 147.102(a)(1)     |
| Tobacco rate from age 21, when the plan files one                                      | 45 CFR 147.102(a)(1)(iv) |
| Household sum, counting at most the three oldest children under 21                     | 45 CFR 147.102(c)(1)     |
| A monthly contribution, never more than the premium, split between members to the cent | BenefitIQ method         |

| Not supported                                                     | Reason code                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------ |
| Family-tier rates                                                 | `FAMILY_TIER_RATING`                                   |
| A plan that serves only part of the county                        | `PARTIAL_COUNTY`                                       |
| A plan not offered in the county, or a county outside the dataset | `PLAN_NOT_OFFERED_IN_COUNTY`, `COUNTY_NOT_IN_SNAPSHOT` |
| No rate for the age, or none in effect on the date                | `RATE_NOT_FILED`, `RATE_NOT_IN_EFFECT`                 |

Premium tax credit amounts and premium changes during a year are outside the engine. The affordability tests and class rules, with what they leave out, are in [Affordability rules](AFFORDABILITY_RULES.md).

## Cost sharing

Supported: in-network tier 1 services, the forms in [Cost-sharing semantics](COST_SHARING_SEMANTICS.md), individual and embedded family limits, integrated and separate medical and drug limits, quantity limits per year, per number of years or per stay, free primary care visits, and the maximum number of inpatient copay days.

| Not supported or not known                                             | Reason code                                                                 | In the 366 slice variants           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------- |
| In-network tier 2, out-of-network care and balance billing             | `NETWORK_NOT_MODELED`                                                       | Any such service                    |
| A copay together with coinsurance above zero                           | `COMBINATION_UNDEFINED`                                                     | 9 variants of one issuer            |
| Contradictory values                                                   | `DEDUCTIBLE_CONFLICT`, `NO_CHARGE_CONFLICT`                                 | See the grammar                     |
| Quantity limits per benefit period or episode, on items, or in dollars | `QUANTITY_LIMIT_NOT_MODELED`                                                | Several, once the limit is passed   |
| Copays that end after a number of primary care visits                  | `PRIMARY_CARE_COPAY_VISITS_NOT_MODELED`                                     | None                                |
| A maximum on specialty drug coinsurance                                | `SPECIALTY_DRUG_MAXIMUM_NOT_MODELED`                                        | None                                |
| Plan-level fields missing from the dataset version                     | `MODIFIERS_NOT_LOADED`                                                      | All of version 1, none of version 2 |
| A service with no benefit mapping, or a benefit the plan does not list | `SERVICE_NOT_MAPPED`, `BENEFIT_NOT_FILED`                                   |                                     |
| A limit, or treatment under the maximum, that is not filed             | `LIMIT_NOT_FILED`, `MOOP_TREATMENT_NOT_FILED`                               |                                     |
| A cost that depends on an earlier unknown one                          | `ACCUMULATOR_UNCERTAIN`, `ENCOUNTER_COPAY_UNCERTAIN`, `PRIOR_USE_UNCERTAIN` |                                     |

Exclusions and explanations filed as free text are not read. A line whose benefit has explanation text says so with `hasUnreadExplanation`.

## Plan-level fields

The Plan Attributes file has four fields that change the cost of a single service. Counts are of plan variants with a value other than none.

| Field                                                      | Meaning                                           | National, of 18,512 | Slice, of 366 | Treatment   |
| ---------------------------------------------------------- | ------------------------------------------------- | ------------------- | ------------- | ----------- |
| `BeginPrimaryCareCostSharingAfterNumberOfVisits`           | Free primary care visits                          | 935                 | 42            | Modelled    |
| `InpatientCopaymentMaximumDays`                            | Days that a per-day copay is charged              | 878                 | 6             | Modelled    |
| `BeginPrimaryCareDeductibleCoinsuranceAfterNumberOfCopays` | Copay visits before the deductible or coinsurance | 230                 | 0             | Unsupported |
| `SpecialtyDrugMaximumCoinsurance`                          | Most that specialty coinsurance can cost          | 135                 | 0             | Unsupported |

## Metal levels

Expanded Bronze is a separate level from Bronze and is kept as filed. The engine does not use the metal level in any calculation.

## Eligibility for variants

The engine evaluates any single variant on request. A comparison needs the household's declared eligibility and shows only the variants that household may be shown. The engine does not determine eligibility itself.

| Variant                                     | Shown when                                                                                                      | Source                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Standard, off the Exchange                  | Always                                                                                                          | 45 CFR 156.410(b) assigns variations only through an Exchange                |
| Standard, on the Exchange                   | Always, unless the household is eligible for a variation of the same plan, which the issuer must assign instead | 45 CFR 156.410(b)                                                            |
| Silver with 73%, 87% or 94% actuarial value | Declared eligible at that level, with no accepted or affordable ICHRA                                           | 45 CFR 155.305(g), 26 CFR 1.36B-2(c)(3)(i)(B), 26 CFR 54.9802-4(c)(6)(ii)(D) |
| Zero cost sharing                           | Declared eligible, with no accepted or affordable ICHRA                                                         | 45 CFR 155.350(a)                                                            |
| Limited cost sharing                        | Declared eligible, with or without an ICHRA                                                                     | 45 CFR 155.350(b)                                                            |

Reduced cost sharing by income requires eligibility for premium tax credits, and an employee who accepts an ICHRA, or whose ICHRA is affordable, is not eligible for them. The limited variation is different: 45 CFR 155.350(b) grants it to an Indian regardless of income and without that requirement, so an ICHRA does not rule it out. A comparison lists every variant it leaves out, with the reason and its source.

## Comparison

Plans are ordered within one scenario, and only when their total is Known. No output combines scenarios, scores a plan or recommends one.
