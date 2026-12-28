# Cost-sharing semantics

This document says exactly how the rules engine turns a plan's filed terms into what a member pays for one in-network service. The code is `packages/rules/src/charge.ts` and `packages/rules/src/simulate.ts`. The forms come from the [cost-sharing grammar](../COST_SHARING_GRAMMAR.md), and worked examples are in [Golden cases](GOLDEN_CASES.md).

## Sources

- **CMS:** [PY2025 QHP Issuer Application Instructions, Plans & Benefits](https://www.qhpcertification.cms.gov/s/PY2025QHPIssuerInstructions_02E_PlansandBenefits.pdf), pages 2E-31 to 2E-34. A search for a PY2026 or PY2027 edition found none, so the definitions are assumed to be unchanged for 2027.
- **Dictionary:** the PY2027 Plan Attributes data dictionary.
- **Calculator:** the CMS Coverage Example Calculator Instructions, page 2.

## Forms

"Left" means what remains under every deductible that applies: the member's own and the family's.

| Form                                    | What the member pays for one service                                                                        | Source                                 | Assumptions                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------- |
| No charge                               | Nothing                                                                                                     | CMS                                    |                                              |
| No charge after deductible              | The allowed amount, up to the deductible left                                                               | CMS                                    |                                              |
| Copay                                   | The copay, up to the allowed amount. The deductible does not apply                                          | CMS; Calculator for the cap            |                                              |
| Copay after deductible                  | The deductible left first, then the copay, up to what remains of the allowed amount                         | CMS                                    | `DEDUCTIBLE_THEN_COPAY`                      |
| Copay with deductible                   | The copay first. What remains of the allowed amount goes to the deductible left, and the plan pays the rest | CMS                                    | `COPAY_NOT_IN_DEDUCTIBLE`                    |
| Copay with deductible, 0% coinsurance   | As above until the deductible is met, then nothing                                                          | CMS                                    | `COPAY_NOT_IN_DEDUCTIBLE`                    |
| Copay per day                           | The copay for each covered day of a stay, up to the plan's maximum number of copay days                     | CMS; Dictionary for the maximum        | `INPATIENT_DAY_MAXIMUM_SCOPE`                |
| Copay per stay                          | One copay for the stay                                                                                      | CMS                                    | `ENCOUNTER_COPAY_ONCE` when a stay has parts |
| Coinsurance                             | The percentage of the allowed amount. The deductible does not apply                                         | CMS                                    | `COINSURANCE_ROUNDING`                       |
| Coinsurance after deductible            | The deductible left first, then the percentage of what remains                                              | CMS                                    | `COINSURANCE_ROUNDING`                       |
| Copay together with coinsurance above 0 | Unsupported: `COMBINATION_UNDEFINED`                                                                        | CMS gives no order or base for the two |                                              |

## Order of work for one service

1. Find the plan benefit for the service category. A category without a mapping is Unknown. A benefit the plan does not cover is non-covered spending, paid in full by the member.
2. Refuse networks other than in-network tier 1.
3. Apply a quantity limit. Units past the limit are non-covered spending.
4. Apply plan-level fields: primary care visits that are free, and the maximum number of inpatient copay days.
5. Charge the form above.
6. Stop at the out-of-pocket maximum, if the plan counts this benefit toward it. Amounts are counted in the order charged until the maximum is met, and the plan pays the rest.
7. Add the deductible portion to the deductible accumulators, and all qualifying cost sharing to the out-of-pocket accumulators.

## Accumulators

- Medical and drug benefits share one deductible or have separate ones, as the plan's integration flag says. The same holds for the out-of-pocket maximum.
- In a family, a service is limited by both the per-person and the per-group amount, whichever leaves less. A plan that files no per-person deductible has only the group amount.
- Only in-network tier 1 cost sharing for covered benefits that are not excluded from the maximum enters the out-of-pocket accumulators. Premiums, non-covered spending and excluded cost sharing never do.

## After a service with no known cost

An Unknown or Unsupported service might have added anything from nothing to its allowed amount. Each accumulator therefore becomes a range. Later services are priced at both ends of every range. If the results agree, the service is Known. If not, it is Unknown with `ACCUMULATOR_UNCERTAIN`. Accumulators move separately, because a person's total can be at the low end while the family's is at the high end.

The same care applies to visits. If an earlier visit in another network may have used up a quantity limit or free visits, later visits that depend on them are Unknown with `PRIOR_USE_UNCERTAIN`.

## Assumptions

Each choice below is one the sources leave open. A result lists the ids it relied on.

| ASSUMPTION                          | Choice                                                                                                                           | Why it is needed                                                                                                                                                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGE_ON_EFFECTIVE_DATE`             | The coverage effective date is the date the policy is issued or renewed.                                                         | 45 CFR 147.102(a)(1)(iii) sets age on the date of issuance or renewal.                                                                                                                                                                                                             |
| `LEAP_DAY_BIRTHDAY`                 | A person born on February 29 turns a year older on March 1 of a common year.                                                     | The rating rule does not address leap days.                                                                                                                                                                                                                                        |
| `CHILD_LIMIT_RELATIONSHIP`          | The three-child limit covers members listed as children. A policyholder or spouse under 21 is always counted.                    | 45 CFR 147.102(c)(1) refers to the three oldest covered children under 21.                                                                                                                                                                                                         |
| `TOBACCO_LEGAL_AGE`                 | Tobacco rates apply from age 21.                                                                                                 | 45 CFR 147.102(a)(1)(iv) limits them to people who may legally use tobacco. Federal law sets a minimum age of sale, not of use. Issuers do file tobacco rates below 21, but in the PY2027 files each one equals the rate without tobacco, so the choice of age changes no premium. |
| `PREMIUM_MONTHS`                    | Premiums are paid for each month from the effective date to December.                                                            | Mid-year changes and early termination are not modelled.                                                                                                                                                                                                                           |
| `ONE_PERSON_USES_INDIVIDUAL_LIMITS` | One covered person uses the individual limits. Two or more use the per-person and per-group family limits.                       | CMS PY2025 template instructions, section 4.12, define both sets of limits.                                                                                                                                                                                                        |
| `DEDUCTIBLE_THEN_COPAY`             | When one service meets the deductible partway, a copay after deductible applies to what is left of that service.                 | The instructions describe the copay after the deductible is met, not the crossing service.                                                                                                                                                                                         |
| `COPAY_NOT_IN_DEDUCTIBLE`           | A copay paid before the deductible does not itself count toward the deductible.                                                  | The instructions say the remaining allowed charge accrues, and are silent on the copay.                                                                                                                                                                                            |
| `COINSURANCE_ROUNDING`              | Coinsurance is rounded to the nearest cent, half up, for each service.                                                           | No source states how insurers round.                                                                                                                                                                                                                                               |
| `LIMIT_REACHED_MID_SERVICE`         | When a service reaches the out-of-pocket maximum, amounts are counted in the order they are charged until it is met.             | The maximum fixes the total, not which component is reduced.                                                                                                                                                                                                                       |
| `EXCLUDED_BENEFIT_DEDUCTIBLE`       | Cost sharing that a plan excludes from the out-of-pocket maximum still counts toward the deductible when the deductible applies. | The plan files describe the exclusion for the maximum only.                                                                                                                                                                                                                        |
| `FREE_VISITS_PER_MEMBER`            | Fully covered primary care visits are counted for each member and plan year.                                                     | The data dictionary does not say whose visits are counted.                                                                                                                                                                                                                         |
| `INPATIENT_DAY_MAXIMUM_SCOPE`       | The maximum number of inpatient copay days applies to each stay, for every benefit that charges a copay per day.                 | The data dictionary says it applies to an inpatient stay when copays are per day.                                                                                                                                                                                                  |
| `ENCOUNTER_COPAY_ONCE`              | Services of one inpatient benefit within one stay share a single copay.                                                          | The CMS calculator instructions apply inpatient cost sharing once to all inpatient services of the childbirth example. Other stays are assumed to match. Outside a stay, each service is charged on its own.                                                                       |
| `QUANTITY_LIMIT_USE`                | Quantity limits apply to each member, with no use before the coverage year.                                                      | The plan files do not say whose use is counted.                                                                                                                                                                                                                                    |
| `QUANTITY_LIMIT_SPLIT`              | When a stay passes a day limit, its allowed amount is split evenly by day.                                                       | Scenarios give one amount for a stay.                                                                                                                                                                                                                                              |
| `UNIT_SPLIT`                        | An amount given for several visits, fills or items is split evenly between them.                                                 | Scenarios may give one amount for repeated services.                                                                                                                                                                                                                               |
| `MULTIPLIER_ROUNDING`               | Scaled allowed amounts are rounded to the nearest cent, half up.                                                                 | The sensitivity check is a BenefitIQ method.                                                                                                                                                                                                                                       |

## Service mapping

`packages/rules/src/services.ts` maps each service category to a benefit name in the plan files and records the source of each mapping. Two mappings affect the coverage examples most:

- The bundled obstetric fee uses Prenatal and Postnatal Care. CMS's mapping table gives that benefit for maternity office visits and none for delivery professional services.
- Laboratory tests are priced as laboratory benefits, including prenatal ones. Several issuers appear to price prenatal tests as preventive care. See the [comparison with filed examples](../data/PY2027_COVERAGE_EXAMPLES.md).

Each laboratory test or image is priced as its own service. A plan that charges one copay for all tests on a day would cost less than calculated.
