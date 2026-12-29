# Workspaces

The web app has two sets of pages behind the sign-in. The role in the database decides which one a person gets. The API refuses the other side's operations, whatever address is opened.

| Page                     | For      | Shows                                                                                                                |
| ------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------- |
| `/offer`                 | Employee | Class, allowance, and the premium tax credit test                                                                    |
| `/compare`               | Employee | Plans in order within one scenario, plans without a total, plans left out, worst cases, and pairs that change places |
| `/plans/<variant>`       | Employee | One plan and scenario, service by service, with the premium after the allowance                                      |
| `/household`             | Employee | The person's own income and dependents, and new results after a change                                               |
| `/employer/policy`       | Employer | Published terms and their check against the class rules                                                              |
| `/employer/safe-harbors` | Employer | Each employee, income measure and location, side by side                                                             |
| `/employer/classes`      | Employer | How many employees of each class meet each safe harbor                                                               |
| `/account`               | Everyone | Name, employer and role, and an employee's own private record                                                        |

## Neutrality

- A table orders plans by the total cost of one scenario. The person picks the scenario. There is no order across scenarios and no score.
- The page states the criterion above each table. A plan without a complete total has no place and is listed with the reason.
- A plan that the person may not choose is listed with the rule that excludes it. It does not disappear.
- Any two plans can be put next to each other to see which scenarios favor each.
- The worst case always stands with the costs that it leaves out, and is never called a limit on spending.
- No plan has a badge, color or position that means approval. Employer pages name no plan and no issuer.
- Every page says that BenefitIQ does not enroll anyone and that a result is not a recommendation. A browser test reads the employee pages and fails on words such as "best" or "top pick".

## Results and their origin

An amount is shown only when it is Known. In any other case the page shows the state and the reasons, with a lower bound where there is one. It never shows zero for something unknown.

Each result can show its stamp: versions of the plan data, scenario, parameters, engine and ICHRA terms, and the assumptions that it used in plain words. The three affordability and net-cost tests have separate sections with their own names.

## Changes without a new page

The first comparison comes from the server. When the person changes the month, prices, decision, variation or scenarios:

1. A worker in the browser fetches the plan data and the person's own facts for the month, once.
2. It runs the same engine and shows the result, marked as not yet checked.
3. The web server calculates the same choices through the API and compares the two hashes. Nothing from the browser except the choices reaches the API.
4. The page says that both agree. If they differ, it says so, shows the server's result, and the server logs both hashes.

If the server cannot be asked, the page says not to rely on the result. If nothing can be calculated, the old tables are removed. [ADR-0019](adr/0019-browser-calculation.md) explains the choice.

The address holds the choices, so a reload, a bookmark or a new sign-in returns to them. It never holds household data.

## When something fails

| Situation                       | What the page does                                                            |
| ------------------------------- | ----------------------------------------------------------------------------- |
| API or database down            | Says that the content cannot be shown, and shows no older result              |
| Session ended                   | Asks for a new sign-in and returns to the same address on this site           |
| Identity provider down          | The sign-in page says so                                                      |
| No published terms or plan data | The affected section says what is missing                                     |
| Household form refused          | Keeps what was typed, ties each problem to its field, and moves focus to them |

## Accessibility

- Tables have captions, column and row headers, and mark the column that they are ordered by. A wide table scrolls in its own frame, which can be reached with the keyboard.
- The heading of the new page receives the focus after navigation. Results that arrive later are announced.
- State is written as text and never shown by color alone.
- axe runs on every page and in the error states, and both journeys are tested with the keyboard alone. No one has reviewed the pages with a screen reader yet.
