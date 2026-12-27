# Testing strategy

| Level       | Tool                         | Covers now                                                                                                                | Command                       |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Static      | TypeScript, ESLint, Prettier | Types, code quality, formatting                                                                                           | `pnpm typecheck`, `pnpm lint` |
| Boundaries  | dependency-cruiser           | Imports between apps, cycles                                                                                              | `pnpm lint:boundaries`        |
| Unit        | Vitest and fast-check        | Configuration, HTTP behavior, log redaction, exact amounts, cost-sharing grammar, downloads, CSV reading, slice selection | `pnpm test:unit`              |
| Integration | Vitest and Testcontainers    | Migrations, role privileges, readiness, plan data loading, quarantine, reconciliation, immutability, lost connections     | `pnpm test:integration`       |
| Browser     | Playwright and axe           | Page content and automated accessibility rules                                                                            | `pnpm test:e2e`               |

`pnpm check` runs all of them. Static checks and unit tests run together first, then integration and browser tests run together.

`pnpm test:data` is separate because it needs the downloaded CMS files. It runs the cost-sharing parser over every distinct value and pair in the profile and checks the totals.

## Rules

- Database tests use real PostgreSQL. They read the image from `docker/compose.yaml` and run the same role script, so tests and local development cannot drift apart.
- Security properties are tested by attempting the forbidden operation and checking for SQLSTATE `42501`.
- Fixture files use the real CMS column names with invented rows.
- Tests are not retried automatically. A flaky test is investigated to its cause.
- Integration tests need a running Docker daemon. Without one they fail with `Could not find a working container runtime strategy`; they are not silently skipped as passing.
- axe finds only some accessibility problems. A clean result is not a claim of WCAG conformance.

## Module resolution in Vitest

`graphql` publishes separate builds for different Node.js export conditions. Vite does not apply Node's `module-sync` condition by default, which loads two copies of the library and breaks schema checks. `apps/api/vitest.config.ts` sets the conditions explicitly.

## Planned

- Property tests for allocation and accumulators.
- Published worked examples as rule fixtures.
- Parity tests across server, browser and enrollment verification.
- Cross-tenant and concurrency tests.
- An evaluation harness for AI features.
