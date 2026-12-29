# System architecture

BenefitIQ is a TypeScript modular monolith in a pnpm workspace. PostgreSQL is the system of record. [ADR-0012](adr/0012-product-direction.md) sets the product direction. What exists today is a plan dataset for one area, a rules engine, sign-in with tenant isolation, and workspaces for employees and employers.

## Context

```mermaid
flowchart LR
  person[Employee] --> web
  admin[Employer administrator] --> web
  web -->|sessions| db
  web --> idp[OIDC provider]
  web[apps/web<br/>Next.js] -->|GraphQL| api[apps/api<br/>GraphQL Yoga]
  api --> db[(PostgreSQL)]
  pufs[CMS Exchange PUFs] --> pipeline[packages/data-pipeline]
  pipeline --> db
  api --> rules[packages/rules<br/>pure]
  web -->|worker in the browser| rules
  api -.-> marketplace[CMS Marketplace API]
  api -->|signing keys| idp
  api -.-> agents[packages/agents<br/>optional]
  agents -.-> model[Model API]
  api -.-> worker[apps/worker]
  worker -.-> db
```

Solid lines exist today. Dotted connections and the parts they lead to do not exist yet.

## Deployables

| Deployable    | Responsibility                        | State                                       |
| ------------- | ------------------------------------- | ------------------------------------------- |
| `apps/web`    | Decision workspace and employer views | Both workspaces                             |
| `apps/api`    | System-of-record GraphQL API          | Identity, offers, comparisons, safe harbors |
| `apps/worker` | Asynchronous consumers                | Not created                                 |

## Packages

| Package                  | Responsibility                                                        | State              |
| ------------------------ | --------------------------------------------------------------------- | ------------------ |
| `packages/rules`         | Pure calculation engine for plan costs, affordability and class rules | In use             |
| `packages/domain`        | Exact amounts and the cost-sharing grammar; shared types              | In use             |
| `packages/data-pipeline` | Download, profile, validation and loading of CMS files                | One state and year |
| `packages/database`      | Migrations, tenant context, seed, plan snapshots, rules command line  | In use             |
| `packages/test-support`  | Identity provider for tests                                           | Tests only         |
| `packages/agents`        | Optional AI layer                                                     | Not created        |

## Module rules

dependency-cruiser fails the lint step when a rule is broken.

Active now:

- `apps/web` must not import `apps/api`, `packages/database` or `packages/data-pipeline`, and `apps/api` must not import `apps/web`.
- `apps/api` reaches the database only through `@benefitiq/database/runtime`, which gives transactions with a principal's context and never a connection.
- Packages must not import apps.
- `packages/domain` imports nothing outside itself.
- `packages/rules` imports only `packages/domain`: no I/O, clock, randomness, environment or framework access. Lint rules and a test back this up.
- Test support code is imported only by tests.
- No circular or unresolvable imports.

Planned with their packages:

- `packages/rules`, `packages/domain` and reconciliation modules must not import `packages/agents`.
- `packages/agents` reads through typed tools and never imports modules that write to the database.

## Deterministic core and optional AI

The core consists of plan data, rules, affordability, policies, coverage records and reimbursement reconciliation. It has no dependency on the AI layer. The AI layer may read core results and policy documents and produce cited explanations. It cannot write to the core or supply numbers to it.

## Ports

Three interfaces keep AI work and cloud work independent. They are designed here and will be written with their first real implementation.

| Port               | Purpose                                                     | First implementation     | Later implementation |
| ------------------ | ----------------------------------------------------------- | ------------------------ | -------------------- |
| `AgentRunExecutor` | Start, resume and cancel a checkpointed agent run           | In-process, checkpointed | Worker-backed        |
| `QueuePort`        | Publish and consume messages with at-least-once delivery    | PostgreSQL-backed        | Amazon SQS           |
| `ModelClient`      | Call a language model with budgets, timeouts and usage data | Recorded fixtures        | Hosted model API     |

## API

The schema is written in SDL under `apps/api/schema`. [GraphQL API](GRAPHQL_API.md) describes the operations, and [Workspaces](WORKSPACES.md) the pages that use them. Introspection and GraphiQL are enabled only when `NODE_ENV=development`. Unexpected resolver errors are masked. CORS is disabled because the browser does not call the API directly.

[ADR-0017](adr/0017-graphql-authorization.md) describes how each operation declares who may use it.

Each response carries an `x-request-id` generated by the server. Request logs contain the same ID, the method, path, status and duration. They leave out query strings, because GraphQL variables can appear there.

## Database access

| Role                 | Used by        | Privileges                                                                                                                              |
| -------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `benefitiq_owner`    | Migrations     | Owns schemas `app`, `auth` and `plan`; not a superuser; cannot bypass RLS                                                               |
| `benefitiq_app`      | API at runtime | `CONNECT`, `USAGE` on `app` and `plan`, and the grants written in migrations; cannot create objects                                     |
| `benefitiq_importer` | Data pipeline  | `SELECT` and `INSERT` on plan tables; `UPDATE` only on version status and import-run status, finish time and counts; no access to `app` |
| `benefitiq_web`      | Web app        | Sessions in schema `auth` only                                                                                                          |

There are no default privileges. A migration that creates a table must also grant what the runtime role needs, so a forgotten grant fails visibly instead of exposing data.

## Plan data

Schema `plan` holds complete, versioned copies of the imported plan data. [ADR-0011](adr/0011-slice-scope-and-dataset-versions.md) explains the versions and the current scope.

```mermaid
erDiagram
  import_run ||--o{ dataset_version : creates
  dataset_version ||--o{ issuer : contains
  dataset_version ||--o{ county_rating_area : contains
  dataset_version ||--o{ quarantine_row : rejects
  dataset_version ||--o{ source_reconciliation : counts
  data_source_file ||--o{ source_reconciliation : "read from"
  data_source_file ||--o{ quarantine_row : "read from"
  issuer ||--o{ plan : offers
  issuer ||--o{ county_service_area : serves
  county_rating_area ||--o{ county_service_area : "located in"
  plan ||--|{ plan_variant : "has CSR variants"
  plan ||--o{ plan_rate : "priced by"
  plan_variant ||--o{ plan_variant_limit : "deductibles and MOOP"
  plan_variant ||--o| plan_variant_modifier : "plan-level fields"
  plan_variant ||--o{ plan_benefit : describes
  plan_benefit ||--o{ benefit_cost_sharing : "per network"
```

- Every table below `dataset_version` includes the version in its key, so rows cannot refer to another version.
- Loaded rows record their source file and line. `plan_variant_limit` rows take theirs from the variant.
- `plan.service_area_id` matches `county_service_area` by issuer and area. A validation checks this, because one area covers several counties.
- `plan_variant_modifier` is empty for version 1, which was published before the table existed. Readers treat a missing row as unknown.
- `benefit_cost_sharing` keeps the source text beside the parsed value, status and reason code.
- The runtime role reads `plan.published_*` views only. Quarantine, reconciliation and import records have no view.

### Employer premium tables

`lcsp_table_version` and `lcsp_premium` hold CMS's employer look-up tables, one version per file. They follow the same rules as plan data: rows keep their source line, rejected rows are quarantined, counts must add up, and a published version cannot change. The runtime role reads them through `plan.published_*` views. They are separate from dataset versions, because CMS publishes them on their own schedule and employer results must cite them alone.

## Calculation

```mermaid
flowchart LR
  views[(plan.published_* views)] -->|runtime role| snapshot[readPlanSnapshot<br/>packages/database]
  snapshot -->|one version, one county| engine[evaluate and compare<br/>packages/rules]
  household[Synthetic household] --> engine
  scenarios[Versioned scenarios] --> engine
  tables[(Employer premium tables)] -->|readLcspTables| afford[affordability and class rules<br/>packages/rules]
  snapshot --> afford
  workforce[Synthetic workforce<br/>and policy] --> afford
  parameters --> afford
  afford --> result
  parameters[Sourced parameters] --> engine
  engine --> result[Result with states,<br/>versions and SHA-256]
```

[ADR-0013](adr/0013-rules-engine-interface.md) describes the interface, [Cost-sharing semantics](rules/COST_SHARING_SEMANTICS.md) the cost calculation, [Affordability rules](rules/AFFORDABILITY_RULES.md) the tests of an offer, and [Supported rules](rules/SUPPORTED_RULES.md) its limits.

## Identity and tenancy

A person signs in through the identity provider, and the web app keeps the tokens in an encrypted session. The API verifies each token, finds the user in the database, and opens a transaction whose context limits the rows that exist for them. [Security model](SECURITY_MODEL.md) has the sequence, the policies and the grants.

```mermaid
erDiagram
  tenant ||--o{ membership : has
  app_user ||--o| membership : "belongs through"
  app_user ||--o{ platform_role : holds
  tenant ||--o{ employee : employs
  membership ||--o| employee : "linked to"
  employee ||--o| employee_private : "owns"
  tenant ||--o{ audit_event : records
  app_user ||--o{ audit_event : "acts in"
```

`auth.session` stands apart: the web app's role reaches it and nothing else, and the API's role cannot.
