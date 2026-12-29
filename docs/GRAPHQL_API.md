# GraphQL API

The contract is the SDL in `apps/api/schema`: `schema.graphql` for identity, `employee.graphql`, `employer.graphql`, and `results.graphql` for types that both sides use. [ADR-0005](adr/0005-schema-first-graphql.md) records the approach and [Security model](SECURITY_MODEL.md) the isolation behind it.

## Rules

- Every operation declares `@access`. The API does not start when one lacks it.
- A request carries choices and facts, never results. The allowance, the household, the eligibility that follows from a decision, and every amount come from the server's own records. An input field that the schema does not define fails the whole request.
- A result has a state: `KNOWN`, `PARTIAL`, `UNKNOWN` or `UNSUPPORTED`. Every state but the first lists its gaps, each with a reason and a sentence. A missing amount is null and never zero.
- Amounts are integer cents written as text.
- Every result carries the versions it used.
- The three affordability and net-cost tests have three types. No type holds two of them.

## Operations

| Operation                       | Who                 | Gives                                                                                                  |
| ------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------ |
| `serviceInfo`                   | Anyone              | The running build                                                                                      |
| `viewer`                        | Any registered user | Name, employer and role                                                                                |
| `recordSignIn`, `recordSignOut` | Any registered user | An audit record of the session                                                                         |
| `me`                            | The employee        | Their own record, with the private part                                                                |
| `myOffer`                       | The employee        | What the published terms offer them                                                                    |
| `myAffordability`               | The employee        | The premium tax credit test for one month                                                              |
| `myComparison`                  | The employee        | Plans in order within each scenario, the number of reversals, unranked and excluded plans, worst cases |
| `myPlanDetail`                  | The employee        | One plan in one scenario, service by service                                                           |
| `myNetCost`                     | The employee        | The illustrative net cost of a plan they name                                                          |
| `myComparisonData`              | The employee        | The plan data and own inputs with which the browser repeats the comparison                             |
| `updateMyHousehold`             | The employee        | Saves income and members from a month on, records it, and recalculates                                 |
| `employees`, `employee`         | Employer roles      | Payroll records, without household data                                                                |
| `publishedPolicy`               | Employer roles      | The ICHRA terms in force and their check against the class rules                                       |
| `workforceSafeHarbors`          | Employer roles      | Each safe harbor and location side by side for every employee                                          |
| `classSummary`                  | Employer roles      | How many employees of each class meet each safe harbor                                                 |

A test follows every type that an employer operation can reach. It fails if one leads to a plan, an issuer, a comparison, the premium tax credit test or household data.

## Errors

| Code                                     | Meaning                                            |
| ---------------------------------------- | -------------------------------------------------- |
| `UNAUTHENTICATED`, `FORBIDDEN`           | No token, or an operation for someone else         |
| `BAD_USER_INPUT`                         | A choice that does not exist, named in the message |
| `QUERY_TOO_DEEP`, `QUERY_TOO_COSTLY`     | Above the limits                                   |
| `PERSISTED_QUERY_NOT_IN_LIST` and others | An operation that is not on the list               |

An id of another employer's record is not found, never forbidden. Problems with an edited household are part of the answer instead, so the form can name each field.

## Changing it

1. Edit the SDL, or an operation in `apps/web/graphql`.
2. Run `pnpm codegen`. It writes both sets of types and the list of accepted operations.
3. A new operation needs its access rule in the test that lists them all, and its number of queries in the test that counts them.
