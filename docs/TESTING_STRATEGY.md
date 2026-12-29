# Testing strategy

| Level       | Tool                         | Covers now                                                                                                                                                                                                                                                                                  | Command                       |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Static      | TypeScript, ESLint, Prettier | Types, code quality, formatting                                                                                                                                                                                                                                                             | `pnpm typecheck`, `pnpm lint` |
| Boundaries  | dependency-cruiser           | Imports between apps, cycles                                                                                                                                                                                                                                                                | `pnpm lint:boundaries`        |
| Unit        | Vitest and fast-check        | Configuration, HTTP behavior, log redaction, token checks, access rules, query limits, encryption, redirect targets, exact amounts, cost-sharing grammar, rules engine, affordability and class rules, downloads, workbook reading, CSV reading, slice selection                            | `pnpm test:unit`              |
| Integration | Vitest and Testcontainers    | Migrations, role privileges, readiness, plan data and premium table loading, quarantine, reconciliation, immutability, lost connections, plan snapshots, differences between versions, tokens from the identity provider, tenant isolation, employee privacy, sessions and sign-in failures | `pnpm test:integration`       |
| Browser     | Playwright and axe           | Sign-in and sign-out, cookies, the employee and employer journeys with a mouse and with the keyboard alone, equal results in browser and API, neutral wording, employer pages without plan data, outages, ended sessions, narrow windows and automated accessibility rules                  | `pnpm test:e2e`               |

`pnpm check` runs all of them. Static checks and unit tests run together first, then integration and browser tests run together.

`pnpm test:data` is separate because it needs the downloaded CMS files. It runs the cost-sharing parser over every distinct value and pair in the profile and checks the totals.

## Rules

- Database tests use real PostgreSQL. They read the image from `docker/compose.yaml` and run the same role script, so tests and local development cannot drift apart.
- Security properties are tested by attempting the forbidden operation and checking for SQLSTATE `42501`.
- Isolation is tested twice: through every GraphQL operation, and directly as the runtime role with another tenant's context. The API tests use one database connection, so context left behind would show.
- Sign-in tests use the real identity provider with the realm from `docker/keycloak`. The suites of one run share one instance, which `packages/test-support` starts. A suite that runs alone starts its own.
- Browser tests start the whole system: database, identity provider, API and a production build of the web app, with invented plans. A second web app knows the same sessions but reaches neither the API nor the provider, so outages are tested without disturbing other tests.
- The parity test changes choices in the browser, notes the hash of the result, and loads the same address again, which the API answers. Another test alters the data on its way to the browser and checks that the difference is shown.
- The operations that the web app sends are generated with the types. The lint step fails when a generated file is out of date.
- Fixture files use the real CMS column names with invented rows.
- Tests are not retried automatically. A flaky test is investigated to its cause.
- Integration tests need a running Docker daemon. Without one they fail with `Could not find a working container runtime strategy`; they are not silently skipped as passing.
- axe finds only some accessibility problems. A clean result is not a claim of WCAG conformance.

## Rules engine

- **Golden cases** are calculated by hand. Each has a written derivation in [Golden cases](rules/GOLDEN_CASES.md), and a test fails if a case lacks one.
- **Property tests** cover accumulators, exact splits, gaps, the worst-case bound, rankings and determinism on generated plans, households and events. For affordability they check that a higher allowance or income never makes a result worse, that stamps are complete, that locked inputs stay fixed, and that the class rules reject every variation the regulation forbids.
- **Mutation testing** changes the engine's code one place at a time and checks that a test fails. It is slow, so it is not part of `pnpm check`. Run it with `pnpm --filter @benefitiq/rules test:mutation`, or for one file with `--mutate "src/charge.ts"`.
- **Comparison with filed coverage examples** (`pnpm data:compare-examples <version>`) is exploratory and never passes or fails. See [the report](data/PY2027_COVERAGE_EXAMPLES.md).

The last full run was on December 27, 2026 with Stryker 10.1.1. Of 1,676 valid mutants, 1,566 were detected (93.4%), 96 survived and 14 were in code that no test reaches. Most survivors change wording, or make no difference to any result. A few show assertions that are still missing, such as the assumption recorded for a copay that ends once the deductible is met. Published scenario data is not mutated; its hashes are pinned instead.

The affordability and class-rule modules were run file by file on December 28, 2026. Of 1,625 valid mutants, 1,499 were detected (92.2%), 121 survived and 5 were in code that no test reaches. The survivors change message text, make no difference to any result, or remove a guard that earlier validation already covers.

The files that changed for the employee and employer views were run again on December 29, 2026, with the presentation code. Of 1,754 mutants, 1,612 were detected (91.9%), 117 survived and 25 were in code that no unit test reaches. The survivors change message text, field names in refusals, or guards that earlier validation already covers. The lowest scores are in the code that joins the engine's parts for one employee, which the API's integration tests also cover, but mutation testing does not run those.

## Module resolution in Vitest

`graphql` publishes separate builds for different Node.js export conditions. Vite does not apply Node's `module-sync` condition by default, which loads two copies of the library and breaks schema checks. `apps/api/vitest.config.ts` sets the conditions explicitly.

## Planned

- Concurrency tests for coverage and reimbursement records.
- An evaluation harness for AI features.
