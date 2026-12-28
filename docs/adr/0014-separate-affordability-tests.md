# ADR-0014: Separate affordability tests and two premium sources

Status: Accepted, 2026-12-28

## Context

"Is the offer affordable?" has more than one meaning for an ICHRA. An employee needs to know whether the offer rules out a premium tax credit. An employer needs to know whether it meets a safe harbor under section 4980H. An employee also wants to know what a plan would cost after the allowance. The three share some inputs and differ in income, location, age date and source of the premium, so they can give different answers for one person.

Two sources give the lowest-cost silver premium. CMS publishes a look-up table for employers. The same premium can be derived from the Exchange plan files.

## Options

1. One affordability function with options for each case.
2. Three functions that return a shared result type.
3. Three functions with their own result types and stamps.

For the premium: derive it everywhere, use the official table everywhere, or use each for one test.

## Decision

- **Option 3.** `EmployeePtcAffordability`, `EmployerSafeHarborAffordability` and `IllustrativeNetCost` do not share a result type. Field names differ too: an offer is `affordableForEmployee`, while a safe harbor is `safeHarborMet`.
- **The employer test uses only the official table.** CMS publishes it for this purpose. When it is missing, the result is Unknown.
- **The employee test uses the derived premium**, labelled "derived from Exchange PUFs". The rule concerns the plans on the Exchange where the employee lives, and the official table is meant for employers.
- **The official table is stored like plan data**: versioned, reconciled, immutable once published, and with every state in the file. The workbooks are read without running their macros and are not in the repository.
- **The two sources are compared, never merged.** For 2027 they agree in all 204 cases of the current area. See [the comparison](../data/LCSP_COMPARISON.md).
- **Locked inputs are read as of the first day of the plan year**, so later table versions and policy amendments do not change results during the year.
- **Net cost takes one named plan** and returns nothing about any other plan.

## Consequences

- Callers cannot show one combined answer without writing code that states it, which a review would notice.
- A screen for employers must show several safe-harbor results side by side.
- Some shared arithmetic appears in both tests. The parts that must be the same are common functions.
- The employer rules rest on proposed regulations from 2019 that employers may rely on. A final rule may need a new engine version.
- States outside HealthCare.gov are not in the official table, so their employer results are Unknown.

## Revisit when

- Final section 4980H regulations for ICHRAs are published.
- Premium tax credit amounts are calculated.
- The derived and official premiums differ in a newly loaded area.
