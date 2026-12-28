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

The plan charges a $500.00 emergency copay without a deductible. Services of $800.00 and $300.00 belong to one visit. The Calculator applies cost sharing once only for inpatient services of a stay, so each service here is charged on its own: **$500.00**, then the copay capped at the allowed amount, **$300.00**.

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
