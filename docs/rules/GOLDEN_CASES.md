# Golden cases

Each case below was worked out by hand from the stated rule before the engine's answer was compared with it. `packages/rules/test/golden.test.ts` runs the same inputs. Plans and people are invented.

Rules are quoted by short name:

- **CFR** is 45 CFR 147.102, read in the official 2025 edition.
- **CMS** is the PY2025 Plans & Benefits template instructions, pages 2E-31 to 2E-34 unless another is given.
- **Dictionary** is the PY2027 Plan Attributes data dictionary.
- **Calculator** is the CMS Coverage Example Calculator Instructions, page 2.
- **A:** marks an assumption from [Cost-sharing semantics](COST_SHARING_SEMANTICS.md#assumptions).

Unless a case says otherwise: coverage starts January 1, 2027; the one covered person is 40; the deductible is $1,000 and the out-of-pocket maximum $3,000. For a family, the per-person and per-group deductibles are $1,000 and $1,500, and the maximums $3,000 and $4,000.

Monthly rates by age: 0-14 $200.00; 16 $250.00; 20 $300.00 ($360.00 with tobacco); 21 $400.00; 40 $511.20 ($613.44 with tobacco); 63 $1,150.00; 64 and over $1,200.00.

## Premiums

### G01 One adult

Born June 15, 1986, so 40 on January 1, 2027. $511.20 × 12 = **$6,134.40**. CFR (a)(1)(iii) sets age on the date of issuance.

### G02 Tobacco rate

The same adult uses tobacco and the plan files a tobacco rate. $613.44 × 12 = **$7,361.28**. CFR (a)(1)(iv).

### G03 Tobacco use below the legal age

Born June 15, 2006, so 20. CFR (a)(1)(iv) allows a tobacco rate only for people who may legally use tobacco. A: `TOBACCO_LEGAL_AGE` puts that at 21. The base rate applies: $300.00 × 12 = **$3,600.00**.

### G04 Fourth child under 21

Two adults aged 40 and children aged 16, 12, 9 and 5. CFR (c)(1) counts no more than the three oldest covered children under 21, so the 5-year-old is left out.

2 × $511.20 + $250.00 + $200.00 + $200.00 = **$1,672.40** a month. × 12 = **$20,068.80**.

### G05 Contribution above the premium

The contribution is $600.00 a month and the premium $511.20. A net premium is never negative, so the net is **$0.00** and $600.00 − $511.20 = **$88.80** a month is unused.

### G06 Contribution split between members

Rates $511.20 and $400.00, together $911.20. A $100.00 contribution splits by rate:

- 10,000 × 51,120 ÷ 91,120 = 5,610.18… cents
- 10,000 × 40,000 ÷ 91,120 = 4,389.81… cents

The whole parts add to 9,999. The last cent goes to the larger remainder, the second. Result: **$56.10** and **$43.90**. Net: $911.20 − $100.00 = **$811.20**.

### G07 Coverage from July

The adult turned 41 on June 15, before coverage starts on July 1. The rate at 41 is $520.00 in this plan. July to December is 6 months: $520.00 × 6 = **$3,120.00**. A: `PREMIUM_MONTHS`.

### G08 Birthday on the effective date

Born January 1, 1963: 64 on January 1, 2027, so **$1,200.00**. Born January 2, 1963: still 63, so **$1,150.00**.

## Cost-sharing forms

### G09 Copay without deductible

`$30.00`, allowed $121.70. CMS: the consumer pays only the copay. Member **$30.00**; plan $121.70 − $30.00 = **$91.70**.

### G10 Copay above the allowed amount

`$30.00`, allowed $20.00. Calculator: if the copay is greater than the allowed amount, the patient is charged the allowed amount. Member **$20.00**; plan **$0.00**.

### G11 No charge

`No Charge`, allowed $56.04. Member **$0.00**; plan **$56.04**.

### G12 No charge after deductible

`No Charge after deductible`, allowed $1,500. The member pays the $1,000 deductible and nothing after it. Deductible **$1,000**; plan **$500**.

### G13 Copay after a deductible met partway

`$200.00 Copay after deductible`, allowed $1,500. The deductible takes $1,000 and leaves $500 of the service. A: `DEDUCTIBLE_THEN_COPAY` applies the $200 copay to that. Deductible **$1,000**, copay **$200**, plan **$300**.

### G14 Copay with deductible

`$250.00 Copay with deductible`, two services of $900. CMS: after the copay, the remaining allowed charge accrues to the deductible.

1. Copay **$250**. Remaining $650, all deductible: **$650**. Plan **$0**. Deductible left: $350.
2. Copay **$250**. Remaining $650, of which **$350** is deductible. Plan **$300**.

### G15 Copay only until the deductible is met

`$40.00 Copay with deductible` and `0.00%`; deductible $500; two services of $600. CMS: a 0% entry means the copay is paid only until the deductible is met.

1. Copay **$40**. Remaining $560, of which **$500** is deductible. Plan **$60**.
2. The deductible is met. Member **$0**; plan **$600**.

### G16 Coinsurance rounded to the cent

`20.00%` of $333.33 = $66.666. A: `COINSURANCE_ROUNDING` gives **$66.67**. Plan **$266.66**.

### G17 Coinsurance after deductible

`20.00% Coinsurance after deductible`, allowed $2,000. Deductible **$1,000**. 20% × $1,000 = **$200**. Plan **$800**.

### G18 Copay per day with a maximum number of days

`$300.00 Copay per Day`, a 5-day stay allowed at $10,000. Without a maximum: 5 × $300 = **$1,500**; plan **$8,500**. Dictionary: with a maximum of 3 copay days, 3 × $300 = **$900**; plan **$9,100**.

### G19 One copay per stay for two services

`$500.00 Copay per Stay`, facility $7,000 and anesthesia $1,400 in one stay. Calculator: the inpatient copay is applied once to all inpatient services. Facility: copay **$500**, plan **$6,500**. Anesthesia: copay **$0**, plan **$1,400**.

### G38 Two services of one emergency visit

The plan charges a $500.00 emergency copay without a deductible. Services of $800.00 and $300.00 belong to one visit. A: `ONE_COPAY_PER_VISIT` charges the copay once for the visit: **$500.00** on the first service, and **$0.00** on the second because the copay is used up.

## Accumulators

### G20 Out-of-pocket maximum met within one service

`50.00% Coinsurance after deductible`, allowed $10,000. Deductible **$1,000**. Half of $9,000 is $4,500, but only $3,000 − $1,000 = **$2,000** is left before the maximum. Plan $10,000 − $3,000 = **$7,000**. The next visit has a $30 copay, and nothing is left to pay: member **$0**; plan **$100**.

### G21 Embedded family deductible

`20.00% Coinsurance after deductible`; three members. CMS page 2E-23: the per-person limit applies to each person and the per-group limit to all together.

1. First member, $1,200. Per-person deductible **$1,000**. 20% × $200 = **$40**. Plan **$160**. Group so far: $1,000.
2. Second member, $1,200. The group has $500 left, less than the person's $1,000: **$500**. 20% × $700 = **$140**. Plan **$560**. The group deductible is met.
3. Third member, $100. No deductible left: 20% × $100 = **$20**. Plan **$80**.

### G22 Family deductible without a per-person limit

Per person not applicable, per group $2,000. Same coinsurance.

1. First member, $1,500: all deductible, **$1,500**.
2. Second member, $1,000: **$500** meets the group deductible. 20% × $500 = **$100**. Plan **$400**.

### G23 Family out-of-pocket maximum

`50.00%`, two members with $10,000 each.

1. Half is $5,000, stopped by the per-person maximum: **$3,000**. Plan **$7,000**.
2. Half is $5,000. The group has $4,000 − $3,000 = **$1,000** left. Plan **$9,000**.

### G24 Separate medical and drug deductibles

Medical $1,000, drug $200. Drugs `25.00%` and laboratory `20.00%`, both after deductible.

1. Drug, $300. Drug deductible **$200**. 25% × $100 = **$25**. Plan **$75**.
2. Laboratory, $900. The medical deductible is untouched: **$900**. Plan **$0**.

### G25 Integrated medical and drug deductible

The same services with one $1,000 deductible.

1. Drug, $300: **$300** deductible.
2. Laboratory, $900: **$700** meets the deductible. 20% × $200 = **$40**. Plan **$160**.

## Spending outside the maximum

### G26 Service that is not covered

Allowed $800. The household pays **$800** as non-covered spending. Every accumulator stays at $0, because 45 CFR 155.20 excludes non-covered services from cost sharing.

### G27 Visits beyond a quantity limit

A limit of 20 visits per year and 22 visits totalling $2,200, so $100 each. Copay `$30.00`. 20 × $30 = **$600** of cost sharing. 2 × $100 = **$200** is non-covered.

### G28 Benefit excluded from the maximum

`50.00%`, allowed $8,000, excluded from the in-network maximum. 50% × $8,000 = **$4,000**, although the maximum is $3,000. All of it is non-qualifying, and the maximum's accumulator stays at $0.

## Plan modifiers and gaps

### G29 Primary care visits before cost sharing

Copay `$40.00`, with cost sharing after 3 visits. Dictionary: the first 3 visits are fully covered. Four visits of $121.70: **$0**, **$0**, **$0**, then **$40**. A: `FREE_VISITS_PER_MEMBER`.

### G30 Service after one with unsupported cost sharing

1. Emergency care, $2,500, has a copay and a coinsurance. It is **Unsupported**. It may have added anything from $0 to $1,000 to the deductible and from $0 to $2,500 to the maximum.
2. A visit with a $30 copay and no deductible. At least $500 is left before the maximum in every case, so the cost is **$30**.
3. A $100 test with 20% after deductible. It costs $100 if the deductible is unmet and $20 if it is met, so it is **Unknown**.

Total cost sharing: **Partial**, at least $30, with services 1 and 3 named as gaps.

### G31 Service outside the network

**Unsupported**, `NETWORK_NOT_MODELED`. The file has out-of-network terms, but balance billing and separate limits are not modelled.

## Worst-case bound

### G32 One person, with exclusions

Net premium $6,134.40 + maximum $3,000.00 = **$9,134.40**. The five general exclusions always appear. Imaging is listed because the plan excludes it from the maximum, and emergency care because its cost sharing is Unsupported.

### G33 Family with a contribution and separate maximums

Premium 2 × $511.20 = $1,022.40 a month. Less $400.00 = $622.40. × 12 = $7,468.80. Family maximums: medical $6,000 + drug $2,000 = $8,000. Total **$15,468.80**.

### G34 Missing maximum

The plan files no maximum, so the bound is **Unknown**. The premium alone would understate it.

## Comparison

Plan L costs $300 a month, with a $5,000 deductible, 20% after it and an $8,000 maximum. Plan R costs $500 a month, with a $500 copay per stay.

### G35 Ranking reversal

- No care: L $300 × 12 = **$3,600**; R $500 × 12 = **$6,000**. L costs less.
- A $10,000 stay: L $3,600 + $5,000 + 20% × $5,000 = **$9,600**; R $6,000 + $500 = **$6,500**. R costs less.

The order differs, so the pair is reported as a reversal. No combined result is produced.

### G39 ICHRA participant and reduced cost sharing

One silver plan has six variants. The employee accepted an ICHRA and is declared eligible for the 87% variation. 45 CFR 155.305(g)(1)(i)(B) requires eligibility for advance payments of the premium tax credit, and an employee who accepts the ICHRA may not claim the credit for that coverage (26 CFR 54.9802-4(c)(6)(ii)(D)). So the 87% variant is left out because of the ICHRA, the other variations because they were never declared, and the two standard variants remain: **-00 and -01**.

### G40 Household eligible for reduced cost sharing

The same plan. The ICHRA was unaffordable and the employee opted out, so it does not bar the credit. The issuer must assign the household to the 87% variation when it buys this plan on the Exchange (45 CFR 156.410(b)(1)), which replaces **-01** with **-05**. The off-Exchange form **-00** stays, because variations are assigned only through an Exchange.

### G41 ICHRA participant and the limited variation

The employee accepted an ICHRA and is declared eligible for limited cost sharing. 45 CFR 155.350(b) sets no income or tax credit condition, so the ICHRA does not matter: **-03** replaces **-01**, and **-00** stays.

### G36 Ranking that changes with prices

A $4,000 stay.

- × 1.0: L $3,600 + $4,000 = **$7,600**; R **$6,500**. R is first.
- × 0.5: L $3,600 + $2,000 = $5,600; R $6,500. **L is first**, so both ranks change.
- × 1.5: L $3,600 + $5,000 + 20% × $1,000 = $8,800; R $6,500. **No change.**

### G37 Full evaluation of one household

Plan L with a $250 monthly contribution, a $10,000 stay and an over-the-counter purchase of $11.48.

- Net premium: ($300 − $250) × 12 = $600.
- Stay: $5,000 + 20% × $5,000 = $6,000.
- Over the counter: not covered (Calculator), $11.48.

Total **$6,611.48**.

## Employee premium tax credit test

The rules are in 26 CFR 1.36B-2(c)(5). The ICHRA is affordable for a month when the required contribution does not exceed one twelfth of household income times the required contribution percentage. The contribution is the lowest-cost silver premium for the employee alone, less the self-only monthly allowance, and is never below zero. The percentage for plan years that begin in 2027 is 10.22% (Rev. Proc. 2026-26). In these cases the employee is 40 and the lowest silver premium is $511.20.

### G42 Contribution equal to the limit

Income $60,000: $60,000 × 10.22% ÷ 12 = $511.00 exactly. Allowance $0.20: $511.20 − $0.20 = **$511.00**. The rule says "does not exceed", so equality is **affordable**, and no premium tax credit is possible for the month. Allowance $0.19 gives $511.01, which is **unaffordable**.

### G43 Unaffordable offer, by decision

Income $24,000: $24,000 × 10.22% ÷ 12 = $204.40. Contribution $511.20 − $300.00 = **$211.20**, so the offer is **unaffordable**. Under 26 CFR 1.36B-2(c)(3)(i)(B) the consequence depends on the decision. An employee who opted out may be eligible. One who has not decided may be eligible only after opting out. One who accepted is not (26 CFR 54.9802-4(c)(6)(ii)(D)). The credit amount is **Unsupported** in each case.

### G67 Employee hired during the year

The ICHRA first covers the employee on July 1, 2027, and the plan files $511.20 at age 40 and $525.00 at 41. The employee was born June 15, 1986. A: `PTC_AGE_DATE` takes the age when coverage starts, which is the rating date of 45 CFR 147.102(a)(1)(iii): **41** on July 1, although it was 40 on January 1. Contribution: $525.00 − $300.00 = **$225.00**. A colleague with the same birthday who was covered from January 1 is still rated at **40** in July, so $511.20 − $300.00 = **$211.20**.

### G44 Which plan is the lowest-cost silver plan

Five plans at age 40: A silver $520, B silver $505, C bronze $300, D silver sold only off the Exchange $400, E a 94% silver variation $410. Paragraph (c)(5)(ii) asks for the lowest-cost silver plan offered in the Exchange. C is not silver, D is not offered in the Exchange, and E is a variation, not a plan. B remains: **$505.00**, less $300.00 = **$205.00**.

## Employer safe harbors

The location, look-back and age rules are in proposed 26 CFR 54.4980H-5(f) (84 FR 51471). The income proxies are in 26 CFR 54.4980H-5(e)(2), to which paragraph (f)(5) applies the required HRA contribution. Paragraph (f)(7)(vi) uses the same percentage, 10.22%. The invented official premiums at age 40 are:

| Table | Residence county        | Worksite county |
| ----- | ----------------------- | --------------- |
| 2026  | $600.00 ($590.00 at 39) | $650.00         |
| 2027  | $700.00                 | $750.00         |

### G45 Contribution equal to the salaried limit

Monthly salary $5,000 × 10.22% = $511.00 exactly. $600.00 − $89.00 = **$511.00**, which does not exceed it: **met**. With $88.99 the contribution is $511.01: **not met**.

### G46 Poverty line for 2027 on the mainland

The 2026 guideline for one person in the 48 contiguous states is $15,960 (document 2026-00755). It took effect on January 13, 2026 and so was in effect within the six months before January 1, 2027 (26 CFR 54.4980H-1(a)(19)). $15,960 ÷ 12 = $1,330.00, and × 10.22% = **$135.926**. $600.00 − $464.08 = **$135.92** is met. $135.93 is **not met**. No primary source that was opened states $135.92. It follows from the values above.

### G47 Form W-2 wages for a full year

$45,000 ÷ 12 = $3,750.00, and × 10.22% = $383.25 exactly. $600.00 − $216.75 = **$383.25**: **met**. $383.26 is **not met**.

### G48 Form W-2 wages for part of a year

Employed and offered the ICHRA for 8 months, with $30,000 of wages. Paragraph (e)(2)(ii)(B) adjusts the wages by months offered over months employed: $30,000 × 8 ÷ 8 = $30,000, compared with 8 contributions. Per month: $30,000 ÷ 8 = $3,750.00, and × 10.22% = $383.25. **$383.25 is met**. Over 12 months the same wages give $2,500.00 a month and a limit of $255.50, so a $400.00 contribution is **not met**.

### G49 Hourly rate that fell

$20.00 on the first day of the plan year and $18.00 at the lowest in the month. Paragraph (e)(2)(iii) takes the lower: 130 × $18.00 = $2,340.00, and × 10.22% = $239.148. $600.00 − $360.86 = **$239.14** is **met** and $239.15 is **not met**. If the rate rises to $25.00, the first-day rate is the lower one: 130 × $20.00 × 10.22% = **$265.72**.

### G50 Salary that was reduced

Paragraph (e)(2)(iii) makes the safe harbor unavailable when a monthly salary is reduced, including by a cut in hours: **Unsupported**, `SALARY_REDUCED`.

### G51 Residence and worksite in different rating areas

Paragraph (f)(6) lets the employer use the primary site of employment. Salary $4,000 × 10.22% = $408.80. By residence: $600.00 − $200.00 = **$400.00**, **met**. By worksite: $650.00 − $200.00 = **$450.00**, **not met**. The results stay separate.

### G52 Remote work with no site to report to

Paragraph (f)(6) uses the residence for such an employee, even though the employer applies the worksite rule: $600.00 − $200.00 = **$400.00**.

### G53 Look-back month of a calendar-year plan

Paragraph (f)(4) lets a calendar-year plan use the premium of January of the year before, for every month. September 2027 therefore uses January 2026: **$600.00**. Without the look-back rule the month's own premium counts: **$700.00**.

### G54 Look-back month of a plan year from July

A plan year that starts on July 1, 2027 uses January 2027, for February 2028 as well: **$700.00**, less $200.00 = $500.00. The percentage goes by the year in which the plan year begins, 2027. Salary $5,000 gives $511.00: **met**.

### G55 Birthday during the plan year

Born July 1, 1987. Paragraph (f)(7)(i) fixes the age on the first day of the plan year, so August uses **39**: **$590.00**. An employee for whom the ICHRA can first take effect on August 1 uses the age on that day, **40**: **$600.00**.

### G56 The employee test and a safe harbor disagree

Allowance $300.00, aged 40, paid $15.00 an hour, in a household with $90,000 of income.

- Employee test: 2027 premium $511.20 − $300.00 = $211.20. Limit $90,000 × 10.22% ÷ 12 = $766.50. **Affordable.**
- Rate-of-pay safe harbor: 2026 premium $600.00 − $300.00 = $300.00. Limit 130 × $15.00 × 10.22% = $199.29. **Not met.**

The tests use different premiums and different incomes, so both results are correct. Neither replaces the other.

## Class rules

The rules are in 26 CFR 54.9802-4.

### G57 Amount for the oldest is exactly three times the youngest

$200 at 25 and $600 at 60. Paragraph (c)(3)(iii)(B)(2) allows "not more than three times": 3 × $200 = $600. **No violation.**

### G58 Amount for the oldest is more than three times the youngest

$200 and $601: 3 × $200 = $600 < $601. **AGE_RATIO_ABOVE_THREE.** The same schedule offered only to employees aged 55 and 60 gives both $601, so there is **no violation**.

### G59 Class size for an employer with fewer than 100 employees

Salaried employees are offered an ICHRA and hourly employees a group plan, so the minimum applies (paragraph (d)(3)(ii)). With 99 employees it is **10**. Ten is enough and nine is **CLASS_TOO_SMALL**.

### G60 Class size for an employer with 100 to 200 employees

10%, rounded down (paragraph (d)(3)(iii)(A)(2)): 100 gives **10**, 159 gives 15.9 and so **15**, and 200 gives **20**. With 159 employees, 15 is enough and 14 is too small.

### G61 Class size for an employer with more than 200 employees

**20** from 201 employees up. Twenty is enough and nineteen is too small.

### G62 Group plan and ICHRA for one class

Paragraph (c)(2) forbids offering both to a class: **GROUP_PLAN_AND_ICHRA**, for everyone in it. Paragraph (d)(5) permits an ICHRA for employees hired from a date on, while the others keep the group plan: **no violation** with January 1, 2027. That date may not be before January 1, 2020: **HIRE_DATE_BEFORE_2020** with December 31, 2019.

### G63 Amounts that vary with dependents

Paragraph (c)(3)(iii)(A) allows an increase for dependents if it is the same amount for everyone with that number. $300 to $400 and $500 to $600 are both $100: **no violation**. $300 to $400 and $500 to $650 differ: **DEPENDENT_INCREASE_VARIES**, which affects the employee with dependents. $300 to $250 is not an increase: **AMOUNT_FALLS_WITH_DEPENDENTS**.

## Illustrative net cost

The premium rules are those of the first section. These results are not affordability determinations.

### G64 Named plan after the allowance

$511.20 − $300.00 = **$211.20** a month, and × 12 = **$2,534.40**. From March: 10 months × $211.20 = **$2,112.00**.

### G65 Allowance at and above the premium

With $511.20 the net premium is **$0**. With $600.00 only $511.20 is used and the net premium is still **$0** (INV-04). With $511.19 it is **$0.01**.

### G66 Employee who opted out of an unaffordable ICHRA

The premium is $511.20. The allowance is not paid, and a premium tax credit may or may not apply. The same holds when affordability is not known. Its amount is not modelled, so the net cost is **Unsupported**, `PTC_ESTIMATE_NOT_MODELED`.

### G68 Employee who opted out of an affordable ICHRA

The allowance is not paid. An affordable ICHRA rules out the premium tax credit even after an opt-out (26 CFR 1.36B-2(c)(3)(i)(B) and (c)(5)(i)). Nothing reduces the premium: **$511.20** a month and $511.20 × 12 = **$6,134.40** a year. An employee who accepted the same offer pays $211.20, as in G64.
