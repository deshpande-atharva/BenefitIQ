# Domain research

This document records the insurance concepts behind the planned rules engine. Values were read from the listed sources from 2026-12-26 to 2026-12-28. None has been professionally reviewed.

## Cost taxonomy

| Category                    | Meaning                                                                                   | Counts toward MOOP |
| --------------------------- | ----------------------------------------------------------------------------------------- | ------------------ |
| Gross premium               | Full monthly price of the plan for the household                                          | No                 |
| APTC estimate               | Estimated advance premium tax credit                                                      | No                 |
| ICHRA allowance             | Employer money available for the premium                                                  | No                 |
| Net premium                 | Gross premium less the subsidy or allowance that applies                                  | No                 |
| Assumed allowed amount      | Assumed price of a service, with its provenance                                           | Basis only         |
| Covered spending            | Allowed amounts for services the plan covers, split by in-network tier and out-of-network | Basis only         |
| Non-covered spending        | Services the plan does not cover                                                          | No                 |
| Qualifying cost sharing     | Deductible, copayment and coinsurance that the plan's configuration counts                | **Yes**            |
| Non-qualifying cost sharing | Cost sharing the plan excludes, such as some out-of-network amounts                       | No                 |
| Balance billing             | Provider charges above the allowed amount; an assumption or unknown                       | No                 |
| Total household expenditure | Everything the household pays, including net premium                                      | Uncapped           |

45 CFR 155.20 defines cost sharing as excluding premiums, balance billing for non-network providers and spending for non-covered services [S1]. Under 45 CFR 156.130(c), a network plan is not required to count out-of-network cost sharing toward the annual limit [S2].

The MOOP limits qualifying cost sharing only. Presenting it as the most a household could spend would be wrong.

## Result states

| State       | Meaning                                          | Display rule                                          |
| ----------- | ------------------------------------------------ | ----------------------------------------------------- |
| Known       | All inputs and rules are available               | Show the value, labelled an estimate where applicable |
| Partial     | Some components are known                        | Show the known part and name what is missing          |
| Unknown     | The source does not provide what is needed       | Say so; never show zero                               |
| Unsupported | The plan uses a design the engine does not model | Say so and name the feature                           |

## Metal levels

The plan files use six values for medical plans: Catastrophic, Bronze, Expanded Bronze, Silver, Gold and Platinum. **Expanded Bronze is a distinct value**, not another spelling of Bronze. It is by far the more common of the two: 21 of the 24 bronze-type plans in the current dataset. The dataset keeps the filed value. A rule or filter that means every bronze plan must name both values. The regulation that defines the expanded range has not been read, so its actuarial limits are on the list to verify.

## Supported-rule boundary

Plan designs vary more than any first engine can model. Each rule set will declare the designs it supports. A plan outside that boundary produces an Unsupported component with a reason, never an approximation presented as a result. The boundary will be drawn from the structures observed in the plan files.

## ICHRA structure and responsibilities

An individual coverage HRA is an employer-funded account that reimburses the premiums, and optionally other medical costs, of individual health coverage. CMS and HealthCare.gov now call it a CHOICE Arrangement and say it was previously known as an ICHRA [S17] [S18]. The regulations still use the older name, and so does this document.

| Topic              | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Source               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Ownership          | The employee buys and owns the individual coverage. The employer funds it.                                                                                                                                                                                                                                                                                                                                                                                                 | [S17]                |
| Classes            | An employer may treat these groups separately: full-time, part-time, salaried, non-salaried, same rating area of the primary work site, seasonal, covered by a collective bargaining agreement, in a waiting period, non-resident aliens with no U.S. income, temporary staff placed by a staffing firm, and combinations of these. A class may also be those outside a group. The final rule has no class for employees under 25. Classes are fixed before the plan year. | [S19] (d)(2)(i)–(xi) |
| Minimum class size | It applies only when another class is offered a traditional group plan, and only to full-time or part-time classes (when the group plan goes to the opposite one), salaried or non-salaried classes, and rating areas that are not entire states. The minimum is 10 employees below 100 employees, 10% rounded down from 100 to 200, and 20 above 200, counted on the first day of the plan year. A combination with a waiting period and a new-hire subclass are exempt.  | [S19] (d)(3), (d)(5) |
| Same terms         | Everyone in a class gets the same terms. The maximum amount may rise with the number of covered dependents, equally for equal family size, and with age, equally for equal age. The oldest participant's maximum may not exceed three times the youngest's.                                                                                                                                                                                                                | [S19] (c)(3)         |
| One offer only     | No employee may be offered both a traditional group plan and an ICHRA. An employer may move only people hired from a set date, on or after January 1, 2020, to the ICHRA.                                                                                                                                                                                                                                                                                                  | [S19] (c)(2), (d)(5) |
| Notice             | Written notice is due at least 90 calendar days before each plan year. People who become eligible later get it no later than the day the arrangement can first take effect for them.                                                                                                                                                                                                                                                                                       | [S19] (c)(6)         |
| Opt-out            | A participant must be able to opt out and waive future reimbursements once, and only once, for each plan year.                                                                                                                                                                                                                                                                                                                                                             | [S19] (c)(4)         |
| Proof of coverage  | Required for the plan year, and again with each reimbursement request for the month of the expense. Either a third-party document or the participant's own attestation is accepted. The product will record which one was given.                                                                                                                                                                                                                                           | [S19] (c)(5)         |
| Excess premium     | When a premium exceeds the allowance, the employer may let employees pay the rest through pre-tax salary reduction only for coverage bought outside the Exchange. If offered, it is part of the class's terms.                                                                                                                                                                                                                                                             | [S17] [S20]          |
| Steering           | For the individual policies to stay outside ERISA plan status, buying coverage must be voluntary, and the sponsor may not select or endorse an issuer or policy or be paid for an employee's selection. General educational and contact information is allowed.                                                                                                                                                                                                            | [S20]                |
| Licensing          | Recommending a specific plan may require an insurance license under state law. State rules were not researched. BenefitIQ avoids the question by not recommending plans.                                                                                                                                                                                                                                                                                                   | To verify            |

### Three separate tests

These use similar inputs, answer different questions, and must not share a result.

| Aspect     | Employee tax credit affordability                                         | Employer section 4980H safe harbors                                                                             | Illustrative employee net cost                |
| ---------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Question   | Does the offer count as affordable, which rules out a premium tax credit? | May the employer treat the offer as affordable?                                                                 | What would one plan cost after the allowance? |
| Income     | Household income                                                          | Form W-2 wages, rate of pay or the federal poverty line [S4]                                                    | Not used                                      |
| Plan       | Lowest-cost silver plan (LCSP), self-only, non-tobacco rate               | The same plan definition, from the employer's table                                                             | Any plan being compared                       |
| Location   | Where the employee lives                                                  | Residence, or the primary work site under the location safe harbor; remote work with no site uses the residence | Where the employee lives                      |
| Timing     | Premium and allowance for each month                                      | The look-back month safe harbor allows an earlier January premium for the whole plan year                       | Coverage month                                |
| Percentage | Required contribution percentage: 9.96% for 2026, 10.22% for 2027         | The same percentage, under paragraph (f)(7)(vi)                                                                 | Not used                                      |
| Source     | 26 CFR 1.36B-2(c)(5) [S21]                                                | Proposed 26 CFR 54.4980H-5(f) [S3]                                                                              | None; it is an illustration                   |

Under the employee test, the required contribution is the monthly self-only LCSP premium less the monthly self-only allowance. The offer is affordable for a month if that does not exceed one twelfth of household income times the percentage, so equality is affordable [S21]. The rule states no rounding, and does not name the date on which the employee's age is taken. An employee who accepts the ICHRA gets no premium tax credit for the months it covers ([S19] (c)(6)(ii)(D)). One who declines an affordable ICHRA gets none either ([S21] (c)(3)(i)(B)).

The employer safe harbors come from proposed regulations dated September 30, 2019. Employers may rely on them for plan years that begin before the date six months after final regulations are published [S3]. A search on December 28, 2026 found no final regulations.

What the employer rules require:

- They concern full-time employees of an employer with at least 50 full-time employees and equivalents [S4]. Employers choose them by class, uniformly (paragraph (f)(2)) [S3].
- Age is taken on the first day of the plan year, or on the first day the ICHRA can take effect for someone who joins later (paragraph (f)(7)(i)) [S3].
- A new work site counts no later than the first day of the second calendar month after the change (paragraph (f)(6)) [S3].
- Income is Form W-2 wages for the calendar year, 130 hours at an hourly rate, a monthly salary that has not been reduced, or one twelfth of the poverty guideline for the state of employment [S4]. The guideline must have been in effect within six months before the plan year [S25].

For 2027 the poverty-line limit is $15,960 ÷ 12 × 10.22%, or $135.926 a month in the 48 contiguous states. The often-quoted $135.92 is that figure rounded down to a cent. No primary source read states it.

### Which inputs change, and when

Neither the LCSP nor the affordability inputs necessarily change every month.

- **Locked for the plan year.** The required contribution percentage. Class definitions. Under the look-back safe harbor, the LCSP premium: a calendar-year plan may use January of the prior year for every month, and any other plan may use January of the current calendar year [S3]. This is the "January table" basis.
- **Event-driven.** A change of residence or work site. Even with a look-back premium, the employer must use the employee's new location [S3].
- **Monthly.** Whether coverage was active and proven, and what remains of the allowance.

An LCSP does not stop being the LCSP for the tax credit test just because the plan closes or ends during the year [S21].

### Employer LCSP look-up table

CMS publishes the table on its [health reimbursement arrangement page](https://www.cms.gov/marketplace/private-health-insurance/health-reimbursement-arrangements) [S22]. The page was last modified on October 30, 2026 and lists one table and one data dictionary for each plan year from 2019 to 2027.

| Plan year | File                                                                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026      | [ichra-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm](https://www.cms.gov/files/document/ichra-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm)                           |
| 2027      | [choice-arrangement-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm](https://www.cms.gov/files/document/choice-arrangement-employer-lowest-cost-silver-plan-premium-look-up-table.xlsm) |

Both are Excel workbooks with macros. The 2027 dictionary lists the business year, state, rating area, county name and FIPS code, ZIP code, plan ID and the non-tobacco rate by age [S18]. It defines the LCSP as the least expensive silver plan at the lowest age band, and covers only states that use HealthCare.gov. The page states no reuse terms and no update schedule. Both tables are loaded in full: 2,293 rows for 2026 and 2,177 rows for 2027. Some counties have separate rows for single ZIP codes. For the current four counties the 2027 table equals the premium derived from the plan files at every age. See [the comparison](data/LCSP_COMPARISON.md).

### Directory and formulary data

CMS copies issuers' machine-readable provider and formulary files from their websites without a quality review and provides them "AS IS". It says the data may not be current or accurate, and asks sites that reuse it to show a similar disclaimer [S23]. Network and formulary status are therefore claims with a source and date, never verified facts.

## Plan-year parameters

| Parameter                                           | 2026                        | 2027             | Source     |
| --------------------------------------------------- | --------------------------- | ---------------- | ---------- |
| Maximum annual limit on cost sharing, self-only     | $10,600 (revised; see note) | $12,000          | [S5]       |
| Maximum annual limit, other than self-only          | $21,200 (revised; see note) | $24,000          | [S5]       |
| Reduced limit, 100–150% FPL, self-only / other      | To verify                   | $4,000 / $8,000  | [S5]       |
| Reduced limit, over 150–200% FPL, self-only / other | To verify                   | $4,000 / $8,000  | [S5]       |
| Reduced limit, over 200–250% FPL, self-only / other | To verify                   | $9,600 / $19,200 | [S5]       |
| Section 36B required contribution percentage        | 9.96%                       | 10.22%           | [S7] [S8]  |
| HSA contribution limit, self-only / family          | $4,400 / $8,750             | $4,500 / $9,000  | [S9] [S10] |
| HDHP minimum deductible, self-only / family         | $1,700 / $3,400             | $1,750 / $3,500  | [S9] [S10] |
| HDHP maximum out-of-pocket, self-only / family      | $8,500 / $17,000            | $8,700 / $17,400 | [S9] [S10] |

**Note on 2026.** CMS first published $10,150 and $20,300, with reduced limits of $3,350 and $8,100, in October 2024 [S6]. Its January 2026 guidance describes the 2026 limits as $10,600 and $21,200 [S5]. The first set was therefore superseded, and no rule may use $10,150. Parameter records will keep a "superseded by" link so that the older value stays traceable. The revised reduced limits for 2026 still need a source.

### Applicable percentage table

Initial and final percentages of household income under section 36B [S7] [S8]:

| Household income, % of FPL | 2026          | 2027            |
| -------------------------- | ------------- | --------------- |
| Less than 133%             | 2.10% – 2.10% | 2.15% – 2.15%   |
| 133% to under 150%         | 3.14% – 4.19% | 3.23% – 4.30%   |
| 150% to under 200%         | 4.19% – 6.60% | 4.30% – 6.78%   |
| 200% to under 250%         | 6.60% – 8.44% | 6.78% – 8.66%   |
| 250% to under 300%         | 8.44% – 9.96% | 8.66% – 10.22%  |
| 300% to 400%               | 9.96% – 9.96% | 10.22% – 10.22% |

Both tables end at 400%. 26 CFR 1.36B-2(b)(1) likewise describes eligibility as 100% to 400% of the poverty line [S11].

### Poverty guidelines

48 contiguous states and D.C.:

| Year published | One person | Each additional person | Source |
| -------------- | ---------- | ---------------------- | ------ |
| 2025           | $15,650    | $5,500                 | [S12]  |
| 2026           | $15,960    | $5,680                 | [S13]  |

For one person, Alaska has $19,550 (2025) and $19,950 (2026), and Hawaii $17,990 and $18,360. The guidelines took effect on January 15, 2025 and January 13, 2026 [S12] [S13].

## Rating and eligibility rules

- Premiums may vary by age by no more than 3:1 for adults aged 21 and older (45 CFR 147.102(a)(1)(iii)) [S14].
- Age is taken on the date the policy is issued or renewed (same paragraph) [S14].
- Tobacco use may raise a premium by no more than 1.5:1, and only for people who may legally use tobacco under federal and state law (45 CFR 147.102(a)(1)(iv)) [S14]. Federal law sets 21 as the minimum age of sale [S24]; it does not set an age of use, so applying tobacco rates from 21 is an assumption.
- The PY2027 Rate PUF was checked for a conflict with that assumption. It has 290,360 rows for ages under 21, and 149,464 of them, from 139 issuers, carry a tobacco rate. All of those equal the rate without tobacco. From age 21, 919,254 tobacco rates are higher and 20,234 are equal. In the four slice counties, 959 of 1,155 under-21 rates carry a tobacco rate, from four of the six issuers, and all are equal. The filings therefore agree with the rule: tobacco use never raises a premium before 21, and the assumption stands unchanged.
- A family's premium is the sum of its members' premiums. For members under 21, only the three oldest covered children are counted (45 CFR 147.102(c)(1)) [S14].
- The rating area comes from the primary policyholder's address (45 CFR 147.102(a)(1)(ii)) [S14].
- Catastrophic plans are open to people under 30 before the plan year begins, or with a qualifying exemption (45 CFR 156.155(a)(5)) [S15].
- 26 U.S.C. 223(c)(2)(H) treats bronze and catastrophic plans available as individual coverage through an Exchange as high deductible health plans [S16].

## Sources

The eCFR web pages refused automated access. On December 28, 2026 its public API returned the text current on December 1, 2026, and the paragraphs used for affordability, ICHRA classes, tobacco rating and cost-sharing variations were read there. Sources marked govinfo are the official 2025 annual edition of the CFR, published by the Government Publishing Office. The other regulation and statute links are to Cornell's Legal Information Institute, a secondary publisher, and must be checked before a rule relies on them.

- [S1] 45 CFR 155.20: <https://www.law.cornell.edu/cfr/text/45/155.20>
- [S2] 45 CFR 156.130: <https://www.law.cornell.edu/cfr/text/45/156.130>
- [S3] Proposed regulations on section 4980H and individual coverage HRAs, September 30, 2019: <https://www.federalregister.gov/documents/2019/09/30/2019-20034/application-of-the-employer-shared-responsibility-provisions-and-certain-nondiscrimination-rules-to>
- [S4] 26 CFR 54.4980H-5: <https://www.law.cornell.edu/cfr/text/26/54.4980H-5>
- [S5] CMS, 2027 premium adjustment percentage guidance, January 29, 2026: <https://www.cms.gov/files/document/2027-papi-parameters-guidance-2026-01-29.pdf>
- [S6] CMS, 2026 premium adjustment percentage guidance, October 8, 2024 (superseded): <https://www.cms.gov/files/document/2026-papi-parameters-guidance-2024-10-08.pdf>
- [S7] Rev. Proc. 2025-25: <https://www.irs.gov/pub/irs-drop/rp-25-25.pdf>
- [S8] Rev. Proc. 2026-26: <https://www.irs.gov/pub/irs-drop/rp-26-26.pdf>
- [S9] Rev. Proc. 2025-19: <https://www.irs.gov/pub/irs-drop/rp-25-19.pdf>
- [S10] Rev. Proc. 2026-24: <https://www.irs.gov/pub/irs-drop/rp-26-24.pdf>
- [S11] 26 CFR 1.36B-2: <https://www.law.cornell.edu/cfr/text/26/1.36B-2>
- [S12] 2025 HHS poverty guidelines: <https://www.federalregister.gov/documents/2025/01/17/2025-01377/annual-update-of-the-hhs-poverty-guidelines>
- [S13] 2026 HHS poverty guidelines: <https://www.federalregister.gov/documents/2026/01/15/2026-00755/annual-update-of-the-hhs-poverty-guidelines>
- [S14] 45 CFR 147.102 (govinfo): <https://www.govinfo.gov/content/pkg/CFR-2025-title45-vol2/pdf/CFR-2025-title45-vol2-sec147-102.pdf>
- [S15] 45 CFR 156.155: <https://www.law.cornell.edu/cfr/text/45/156.155>
- [S16] 26 U.S.C. 223: <https://www.law.cornell.edu/uscode/text/26/223>
- [S17] HealthCare.gov, CHOICE Arrangements: <https://www.healthcare.gov/small-businesses/learn-more/individual-coverage-hra/>
- [S18] CMS, CHOICE Arrangement look-up table data dictionary: <https://www.cms.gov/files/document/choice-arrangement-employer-lowest-cost-silver-plan-premium-look-up-table-data-dictionary.pdf>
- [S19] 26 CFR 54.9802-4 (govinfo): <https://www.govinfo.gov/content/pkg/CFR-2025-title26-vol19/pdf/CFR-2025-title26-vol19-sec54-9802-4.pdf>. 45 CFR 146.123 contains the parallel rule.
- [S20] 29 CFR 2510.3-1(l) (govinfo): <https://www.govinfo.gov/content/pkg/CFR-2025-title29-vol9/pdf/CFR-2025-title29-vol9-sec2510-3-1.pdf>
- [S21] 26 CFR 1.36B-2 (govinfo): <https://www.govinfo.gov/content/pkg/CFR-2025-title26-vol1/pdf/CFR-2025-title26-vol1-sec1-36B-2.pdf>
- [S22] CMS, Health Reimbursement Arrangements: <https://www.cms.gov/marketplace/private-health-insurance/health-reimbursement-arrangements>
- [S23] CMS, disclaimer for the machine-readable URL file: <https://www.cms.gov/CCIIO/Resources/Data-Resources/Downloads/Data-Disclaimer-Machine-readable-URL-PUF.pdf>
- [S24] FDA, Tobacco 21, on 21 U.S.C. 387f(d)(5): <https://www.fda.gov/tobacco-products/retail-sales-tobacco-products/tobacco-21>
- [S25] 26 CFR 54.4980H-1(a)(19) (eCFR): <https://www.ecfr.gov/current/title-26/section-54.4980H-1>

## To verify

- Revised 2026 reduced cost-sharing limits.
- The date on which the employee tax credit test takes the employee's age.
- Whether the section 4980H proposed regulations have been finalized. No final rule was found.
- Employer penalty amounts under section 4980H. No primary source has been opened, so no amount appears here.
- The reuse terms and update schedule of the LCSP look-up tables.
- The actuarial value range that defines Expanded Bronze.
- State licensing rules on recommending insurance.
- Whether any state sets a minimum age for tobacco use above 21.
- The effective date of the bronze and catastrophic HDHP rule.
- Which poverty guideline year applies to each coverage year for premium tax credits. For the employer safe harbor, see above.
- State age curves, and states with different age or tobacco rules.
- Special enrollment period rules, and current catastrophic hardship criteria.
