# Domain research

This document records the insurance concepts behind the planned rules engine. Values were read from the listed sources on 2026-12-26. None has been implemented or professionally reviewed.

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

## Supported-rule boundary

Plan designs vary more than any first engine can model. Each rule set will declare the designs it supports. A plan outside that boundary produces an Unsupported component with a reason, never an approximation presented as a result. The boundary will be drawn from the structures observed in the plan files.

## Two ICHRA affordability questions

These use similar inputs, answer different questions, and must not share a result.

| Aspect     | Employee-side estimate                                                       | Employer safe-harbor test                                                                           |
| ---------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Question   | Does the offer count as affordable, which would affect a premium tax credit? | May the employer treat the offer as affordable under section 4980H?                                 |
| Income     | Household income                                                             | A proxy the employer can know: Form W-2 wages, rate of pay or the federal poverty line              |
| Plan       | Lowest-cost silver plan, self-only, where the employee resides               | May use the rating area of the employee's primary work site under the proposed location safe harbor |
| Percentage | Indexed required contribution percentage                                     | To verify; see below                                                                                |

The residence and work-site descriptions come from the 2019 proposed regulations, which taxpayers may rely on for plan years beginning up to six months after final regulations are published [S3]. The income proxies appear in 26 CFR 54.4980H-5(e)(2) [S4].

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

Alaska and Hawaii have separate guidelines. Which year's guideline applies to which coverage year is on the list to verify.

## Rating and eligibility rules

- Adult premiums may vary by age by no more than 3:1, and by tobacco use by no more than 1.5:1 (45 CFR 147.102(a)(1)) [S14].
- For family members under 21, no more than the three oldest covered children are counted (45 CFR 147.102(c)(1)) [S14].
- Catastrophic plans are open to people under 30 before the plan year begins, or with a qualifying exemption (45 CFR 156.155(a)(5)) [S15].
- 26 U.S.C. 223(c)(2)(H) treats bronze and catastrophic plans available as individual coverage through an Exchange as high deductible health plans [S16].

## Sources

Regulation and statute text was read at Cornell's Legal Information Institute, a secondary publisher, because eCFR refused automated access. It must be checked against eCFR before a rule relies on it.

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
- [S14] 45 CFR 147.102: <https://www.law.cornell.edu/cfr/text/45/147.102>
- [S15] 45 CFR 156.155: <https://www.law.cornell.edu/cfr/text/45/156.155>
- [S16] 26 U.S.C. 223: <https://www.law.cornell.edu/uscode/text/26/223>

## To verify

- Revised 2026 reduced cost-sharing limits.
- Whether the section 4980H proposed regulations have been finalized.
- The percentage each employer safe harbor uses. The regulation text read shows 9.5%; the indexing rule was not read.
- The full text of 26 CFR 1.36B-2(c)(5) and the ICHRA employee classes in 26 CFR 54.9802-4, which were read only in part.
- The effective date of the bronze and catastrophic HDHP rule.
- Which poverty guideline year applies to each coverage year.
- State age curves, and states with different age or tobacco rules.
- Special enrollment period rules, and current catastrophic hardship criteria.
