# Affordability and class rules, engine 1.5.0

Three separate calculations look at an ICHRA offer, and a validator checks the employer's policy. They use synthetic people only. Results are estimates, not tax or legal advice. Sources are listed in [Domain research](../DOMAIN_RESEARCH.md), assumptions in [Cost-sharing semantics](COST_SHARING_SEMANTICS.md#assumptions), and worked examples in [Golden cases](GOLDEN_CASES.md) G42 to G68.

## The three tests

| Aspect        | Employee tax credit affordability                                                          | Employer safe harbor                                                                           | Illustrative net cost                      |
| ------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Function      | `testEmployeePtcAffordability`                                                             | `testEmployerSafeHarbor`                                                                       | `illustrateNetCost`                        |
| Result type   | `EmployeePtcAffordability`                                                                 | `EmployerSafeHarborAffordability`                                                              | `IllustrativeNetCost`                      |
| Rule          | 26 CFR 1.36B-2(c)(5)                                                                       | Proposed 26 CFR 54.4980H-5(f); 26 CFR 54.4980H-5(e)(2) for income                              | None                                       |
| Premium       | Derived from the plan files, for the residence                                             | CMS's official employer table only                                                             | The plan the employee names                |
| Location      | Residence                                                                                  | Residence, or primary worksite. Remote work with no site uses the residence.                   | Residence                                  |
| Age           | When Exchange coverage starts: January 1, or the first day of coverage for a mid-year hire | On the first day of the plan year, or the first day the ICHRA can take effect for the employee | On the first day of coverage               |
| Income        | Household income                                                                           | Form W-2 wages, hourly rate, monthly salary or the poverty guideline                           | Not used                                   |
| Percentage    | For the calendar year the plan year begins in                                              | The same one                                                                                   | Not used                                   |
| Possible ends | Affordable, not affordable, Unknown                                                        | Met, not met, not applicable, Unknown, Unsupported                                             | Known, Unknown, Unsupported; no conclusion |

There is no shared "affordability" type, and no function turns one result into another. The first two can disagree for the same person and month; case G56 shows it.

### Comparison

For the first two tests:

1. The required contribution is the self-only premium of the lowest-cost silver plan less the self-only monthly allowance, and never below zero. The amount for dependents plays no part.
2. The limit is monthly income times the percentage, kept as an exact fraction.
3. The test passes when the contribution does not exceed the limit, so equality passes.

The rules state no rounding, and the engine rounds nothing before comparing. The result also shows the highest contribution that passes, rounded down to a cent. That amount is for display only.

### Employee test

Each result states its effect on the premium tax credit. Accepting the ICHRA rules the credit out for every month it covers. An affordable offer rules it out even if the employee opts out. An unaffordable offer leaves it possible only after opting out, when other requirements still apply. The amount of the credit is never calculated and is reported as `PTC_ESTIMATE_NOT_MODELED`.

The rule names no date for the age. The test compares an Exchange premium, and 45 CFR 147.102(a)(1)(iii) rates that by the age on the date coverage is issued or renewed, so the test uses the same age for the whole year. This is the assumption `PTC_AGE_DATE`; case G67 shows it for someone hired in July.

### Employer safe harbors

The four ways to stand in for income are separate results, shown side by side:

| Proxy                 | Monthly amount                                                                                        | Not available when                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Form W-2 wages        | Box 1 wages divided by the months employed                                                            | The plan year is not a calendar year, or the contribution changes between months |
| Rate of pay, hourly   | 130 hours at the lower of the rate on the first day of the plan year and the lowest rate in the month | —                                                                                |
| Rate of pay, salaried | Salary on the first day of the plan year                                                              | The salary was reduced                                                           |
| Poverty guideline     | One twelfth of the guideline for one person, in the state of employment                               | The guideline was not in effect in the six months before the plan year           |

- They apply only to full-time employees of an employer with at least 50 full-time employees and equivalents. Others get `NOT_APPLICABLE`.
- With the look-back month, a calendar-year plan uses the table for January of the year before. Any other plan uses January of the year in which it begins. Without it, the month's own table applies.
- An unmet safe harbor does not show that an offer is unaffordable, and every result says so. No penalty amount appears anywhere.
- If the official table is missing, the result is Unknown. The derived premium is never used instead.

**The age is not an option.** Proposed paragraph (f)(7)(i) fixes the date, so the engine works it out and records it.

**The 2027 poverty-line example.** $15,960 ÷ 12 × 10.22% is $135.926, so $135.92 is the highest whole-cent contribution that passes. This figure is calculated here. None of the primary sources read states it.

### Net cost

The employee names one plan and sees its premium, the allowance used and what remains. The result contains no other plan, no order and no conclusion about affordability. After an opt-out the allowance is given up. If the employee test found the ICHRA affordable, no tax credit is possible either, so the net cost is the whole premium. If it found the ICHRA unaffordable, or reached no conclusion, a credit might apply and the net amounts are Unsupported.

## What each result records

Both affordability results carry the test type, engine and parameter versions, first and last day covered, the source and version of the premium with the plan it belongs to, location basis with county and rating area, age basis with date and age, and the percentage with its source. The employer result adds the look-back basis with its month, and the proxy with its rule. A premium says either "CMS employer lowest-cost silver plan look-up table" or "derived from Exchange PUFs".

## When inputs may change

| Cadence                  | Inputs                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locked for the plan year | Allowance schedule, class definitions, employer size, Exchange plan data, official table, poverty guideline, required contribution percentage, safe-harbor age, look-back month |
| Monthly                  | Employment, rate of pay, residence, worksite                                                                                                                                    |
| Event-driven             | Decision to accept or opt out, dependents, household income, named plan, Form W-2 wages                                                                                         |

A locked input keeps its value from the first day of the plan year, so a later policy amendment or a corrected table does not move results during the year. Other inputs take their value on the first day of the month. A new worksite counts from the first day of the second month after the change. Two inputs are read more closely because their rules require it: a pay cut during a month counts in that month, and Form W-2 wages cover the whole year.

If the employer does not use the look-back month, the test uses the table available on the first day of each month.

## Class and same-terms rules

Every rule below is a condition the ICHRA must meet, so each violation blocks publishing. Paragraphs refer to 26 CFR 54.9802-4.

| Rule                           | Condition                                                                                | Paragraph           |
| ------------------------------ | ---------------------------------------------------------------------------------------- | ------------------- |
| `CLASS_NOT_PERMITTED`          | Classes use only the listed criteria, or combinations of them                            | (d)(2)              |
| `GROUP_PLAN_AND_ICHRA`         | No employee is offered both a traditional group plan and an ICHRA                        | (c)(2), (d)(5)(i)   |
| `HIRE_DATE_BEFORE_2020`        | A new-hire subclass starts on January 1, 2020 or later                                   | (d)(5)(ii)          |
| `DEFINITIONS_INCONSISTENT`     | Full-time, part-time and seasonal follow one definition, section 105(h) or section 4980H | (d)(4)(i)           |
| `CLASS_TOO_SMALL`              | A class reaches the minimum size, where the minimum applies                              | (d)(3)              |
| `AGE_RATIO_ABOVE_THREE`        | The oldest participant's amount is at most three times the youngest's                    | (c)(3)(iii)(B)(2)   |
| `AMOUNT_FALLS_WITH_AGE`        | Amounts do not fall as age rises                                                         | (c)(3)(iii)(B)      |
| `AMOUNT_FALLS_WITH_DEPENDENTS` | Amounts do not fall as the number of dependents rises                                    | (c)(3)(iii)(A)      |
| `DEPENDENT_INCREASE_VARIES`    | The increase for dependents is the same for everyone in the class                        | (c)(3)(iii)(A)      |
| `EMPLOYEE_WITHOUT_AMOUNT`      | Everyone in the class is offered an amount                                               | (c)(3)(i)           |
| `INDIVIDUAL_AMOUNT`            | No amount depends on anything but age and dependents                                     | (c)(3)(i) and (iii) |

**Permitted criteria:** full-time, part-time, salaried, non-salaried, rating area of the primary worksite, seasonal, covered by a collective bargaining agreement, in a waiting period, non-resident alien without U.S. income, and temporary staff placed by a staffing firm. A class may also consist of everyone outside one of these.

**Minimum size:** 10 employees below 100, 10% rounded down from 100 to 200, and 20 above 200. It applies only when another class is offered a traditional group plan, and only to these classes:

- full-time or part-time, when the group plan goes to the opposite one
- salaried or non-salaried
- a rating area, unless the areas make up entire states

A class made of one of these plus a waiting period is exempt, and so is a new-hire subclass.

## Not checked

- The 90-day notice, the annual opt-out right, proof of coverage, and salary reduction for excess premiums
- Pro-rated allowances for people who join during the year, and amounts carried over from an earlier year
- ICHRAs integrated with Medicare
- The first affordability condition for employers, an offer to 95% of full-time employees
- The employee safe harbor that relies on an Exchange's own determination

## Command line

```sh
pnpm rules:affordability --fixture packages/rules/fixtures/affordability-2027.json --plan-year 2027 --month 2027-01
```

It prints the policy check, then the three tests for each employee with their versions. `--policy` selects one of the invalid example policies, and `--employee` limits the output to one person.
