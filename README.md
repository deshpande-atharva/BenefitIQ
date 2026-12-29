# BenefitIQ

BenefitIQ is a decision and reconciliation platform for ICHRA (now branded by CMS/SBA as CHOICE Arrangement), the arrangement in which an employer funds health coverage that employees choose and buy themselves. It is designed for employers testing allowances, employees comparing plans, and administrators matching reimbursements to proof of coverage.

These tasks combine premiums, allowances, affordability rules and cost-sharing rules that are published separately and are easy to get wrong together. BenefitIQ aims to make each calculation explicit: which rule produced a number, which assumptions it depends on, and what is unknown. It compares plans one scenario at a time and never names a best plan.

**Status: two working views over plan data for one small area.** A pipeline downloads CMS's 2027 plan files, checks them and loads the individual-market medical plans of four Wisconsin counties into PostgreSQL. A rules engine calculates premiums, costs for sample scenarios of care, a worst case, and three separate affordability and net-cost tests. Invented employees sign in to see their offer, compare plans one scenario at a time, open the calculation of a plan and edit their household. Invented employers see their published ICHRA terms, the check against the class rules, and the affordability safe harbors of their workforce. Employers never see an employee's household or any plan. Writing ICHRA terms, reimbursements and the AI features do not exist yet.

## Data and ethics

- Plan data comes from public CMS files. The repository contains download code, checksums and aggregate statistics, not the files.
- All household and employee data is synthetic. Do not enter real medical information.
- BenefitIQ does not enroll anyone or send anything to an Exchange or insurer.
- Affordability and cost results are estimates and are labelled as such. Public plan data describes cost-sharing rules, not procedure prices, so every cost estimate depends on stated price assumptions.
- BenefitIQ does not give medical, legal, tax or insurance advice.

## AI features

AI features are planned, not implemented. They will be an optional narrator that explains results, with a verifier that checks each claim. A deterministic rules engine owns every amount, and the core product will work with AI disabled. See [AI architecture](docs/AI_ARCHITECTURE.md).

## Prerequisites

- Node.js 26.15.1 or a later 26.x release
- [Corepack](https://github.com/nodejs/corepack) 0.37.0, which Node.js 26 does not bundle. CI installs the same version.
- Docker with Compose v2

## Set up Corepack

```sh
npm install --global corepack@0.37.0
corepack enable
pnpm --version    # 12.31.0, from the packageManager field
```

If npm reports `EEXIST` for `yarn`, a global Yarn already owns that command. Keep it, and install Corepack in its own folder with only the pnpm shims:

```sh
npm install --global --prefix <folder> corepack@0.37.0
node <folder>/node_modules/corepack/dist/corepack.js enable --install-directory <folder on PATH> pnpm
```

On Linux and macOS the module path is `<folder>/lib/node_modules/corepack`.

Install scripts of dependencies are denied by default. The decisions are in `pnpm-workspace.yaml`, so every clone applies the same ones.

## Run locally

```sh
pnpm install --frozen-lockfile
cp .env.example .env                # then set SESSION_KEY, as the file explains
pnpm db:up                          # PostgreSQL and the identity provider
pnpm db:migrate
pnpm db:seed                        # two invented employers
pnpm --filter @benefitiq/api dev    # http://127.0.0.1:4000
pnpm --filter @benefitiq/web dev    # http://127.0.0.1:3000
pnpm db:down                        # keeps the data volume
```

On Windows, Git Bash rewrites arguments that look like Unix paths, which breaks some `docker` commands. Set `MSYS_NO_PATHCONV=1` in front of the single command that needs it. Do not export it, because pnpm's own scripts rely on the conversion. The repository's scripts work without it.

PostgreSQL is published on `127.0.0.1:5433` and Keycloak on `127.0.0.1:8081`. If a port is taken, change `DB_PORT`, or `IDP_PORT` and the two addresses that contain it, in `.env`. Keycloak needs about 700 MB of memory and a minute or two for its first start.

Sign in with the password in `IDP_DEMO_PASSWORD` as `prairie.admin@example.test`, `prairie.approver@example.test`, `prairie.viewer@example.test` or `prairie.employee1@example.test` to `employee3`. The second employer uses `harbor.` instead of `prairie.`. `unassigned@example.test` belongs to no employer.

| Endpoint       | Purpose                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `GET /healthz` | Liveness; does not touch the database                                                          |
| `GET /readyz`  | Readiness; runs `SELECT 1` as the runtime role                                                 |
| `/graphql`     | GraphQL API; needs an access token except for `serviceInfo`; introspection only in development |

### Load plan data

Set `DATA_DIR` in `.env` to an absolute path outside the repository. The files need about 700 MB, and the download stops unless 5 GiB would stay free.

```sh
pnpm data:fetch         # download and verify the CMS files
pnpm data:load-slice    # validate and publish the plan data
```

A database volume created before the import or web role existed needs `pnpm db:roles` once, before `pnpm db:migrate`.

The employee and employer pages also need CMS's employer premium tables: `pnpm data:fetch-lcsp`, then `pnpm data:load-lcsp`. Until the data is loaded, the pages say what is missing.

To repeat the analysis behind the slice, run `pnpm data:reference`, `pnpm data:select-slice`, `pnpm data:profile` and `pnpm data:report`. `pnpm test:data` then checks the parser against every value in the files.

### Calculate from the command line

```sh
pnpm rules:evaluate --dataset 1 --county 55025 --plan 37833WI0380194-01 --scenario cms-simple-fracture --household docs/rules/example-household.json
pnpm rules:compare --dataset 1 --county 55025 --household docs/rules/example-household.json
```

`--dataset` is the version that the load reported, and paths are relative to the repository root. The first command prints one plan's breakdown, worst case and assumptions. The second orders plans within each scenario and shows where the order changes. The household file must describe invented people.

The affordability commands need CMS's employer premium tables as well:

```sh
pnpm data:fetch-lcsp
pnpm data:load-lcsp
pnpm rules:affordability --fixture packages/rules/fixtures/affordability-2027.json --plan-year 2027 --month 2027-01 --employee employee-012
```

Without `--employee`, the last command prints the policy check and three tests for all 42 invented employees.

## Test

```sh
pnpm --filter @benefitiq/web exec playwright install chromium   # once
pnpm check
```

`pnpm check` runs linting, formatting, module boundaries, type checks, unit tests, integration tests against a PostgreSQL container, and browser tests with a real identity provider. See [Testing strategy](docs/TESTING_STRATEGY.md).

## Documentation

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System architecture](docs/SYSTEM_ARCHITECTURE.md)
- [GraphQL API](docs/GRAPHQL_API.md) and [workspaces](docs/WORKSPACES.md)
- [Security model](docs/SECURITY_MODEL.md)
- [Engineering invariants](docs/ENGINEERING_INVARIANTS.md)
- [Domain research](docs/DOMAIN_RESEARCH.md)
- [Numeric policy](docs/NUMERIC_POLICY.md)
- [AI architecture](docs/AI_ARCHITECTURE.md)
- [Cost-sharing grammar](docs/COST_SHARING_GRAMMAR.md)
- [Cost-sharing semantics](docs/rules/COST_SHARING_SEMANTICS.md), [supported rules](docs/rules/SUPPORTED_RULES.md), [affordability rules](docs/rules/AFFORDABILITY_RULES.md) and [golden cases](docs/rules/GOLDEN_CASES.md)
- [2027 plan data profile](docs/data/PY2027_PROFILE.md), [coverage-example comparison](docs/data/PY2027_COVERAGE_EXAMPLES.md) and [lowest-cost silver premium comparison](docs/data/LCSP_COMPARISON.md)
- [Data sources](docs/DATA_SOURCES.md)
- [Third-party notices](docs/THIRD_PARTY_NOTICES.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Architecture decisions](docs/adr/)

## License

No license has been chosen, so no permission to reuse this code is granted yet.
