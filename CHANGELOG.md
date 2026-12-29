# Changelog

## Unreleased

### Added

- pnpm workspace with a Next.js web app and a GraphQL Yoga API.
- PostgreSQL 18.7 environment with separate owner and runtime roles, and a baseline migration.
- Health and readiness endpoints, validated configuration and structured request logs.
- Unit, integration, browser and accessibility tests, and a continuous integration workflow.
- Requirements, invariants, architecture and decision records.
- Checksummed download, streaming profile and slice selection for the PY2027 Exchange PUFs.
- Cost-sharing grammar and exact parser.
- Versioned plan dataset with lineage, quarantine, reconciliation and immutable published versions.
- Pure rules engine for premiums, cost sharing, worst-case bounds and scenario comparison, with result states, versions and hashes.
- Versioned scenarios and a parameter registry with sources and supersession.
- Plan-level cost-sharing fields, published as a second dataset version.
- Commands that evaluate and compare plans, and a comparison with filed coverage examples.
- Declared eligibility for cost-sharing variations. A comparison leaves out variants the household may not be shown and says why.
- Employee tax credit affordability, employer safe harbors and illustrative net cost, as three separate tests with versioned inputs.
- Checks of ICHRA policies against the class, class-size and same-terms rules.
- CMS's employer premium look-up tables for 2026 and 2027, versioned and immutable, with a comparison against the premium derived from the plan files.
- A synthetic workforce and a command that prints its policy check and affordability results.
- Sign-in through a local OpenID Connect provider, with encrypted server-side sessions.
- Employer tenants with forced row policies, and private employee records that no employer role can read.
- Access rules declared for every GraphQL operation, query limits, and an append-only audit trail of sign-ins and sign-outs.
- An account page that shows the signed-in person's employer, role and, for employees, their own private record.
- Versioned ICHRA terms for each employer. A version is published only when the class rules allow it, and never changes afterwards.
- GraphQL operations for the employee's offer, affordability, plan comparison, plan detail and household, and for the employer's terms and safe harbors, with generated types, a fixed list of accepted operations and bounded queries.
- Employee pages for the offer, plan comparison, plan detail and household, and employer pages for the terms, safe harbors and class summary.
- What-if changes calculated in the browser with the same engine, and checked against the server by hash. A difference is shown and logged, and the server's result is used.

### Changed

- Employers can see an employee's own date of birth, number of dependents and county of record. Who the dependents are, household income and the residence history stay private.
- Signing out sends no token through the browser. The web app revokes the tokens at the provider itself.
- An employee who opts out of an affordable ICHRA gets a net cost, because no tax credit is possible.
- CMS workbooks are read with yauzl and sax. An oversized part is refused before it is read.
- The product direction is now a decision and reconciliation platform for individual coverage HRAs. It never enrolls anyone.
- Source rows that share a key but differ are all quarantined.
- One copay is shared by the services of one inpatient stay, by the emergency room services of one visit and by the ambulance services of one trip. Other services are charged separately.
- A filed coverage example counts as explained only when a named convention reproduces it.
- Planner statistics are refreshed after a dataset version is published.

### Known issues in the history

- One API integration test fails at each commit from `9135e06` to `8014f33`, because the expected migration list was corrected only in `83b7398`. Skip that range when bisecting.
