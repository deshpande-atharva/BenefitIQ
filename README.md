# BenefitIQ

BenefitIQ is a healthcare benefits decision and simulated-enrollment platform. It is designed for people comparing ACA individual-market plans, employees choosing a plan with an employer ICHRA allowance, and employers who define ICHRA contribution policies.

Choosing a plan means combining premiums, subsidies, employer money and cost-sharing rules that are published separately and interact in ways that are easy to get wrong. BenefitIQ aims to make that calculation explicit: which rule produced each number, which assumptions it depends on, and what is unknown.

**Status: plan data for one small area; no calculations yet.** A pipeline downloads CMS's 2027 plan files, checks them and loads the individual-market medical plans of four Wisconsin counties into PostgreSQL. The API and web page do not use that data yet.

## Data and ethics

- Plan data comes from public CMS files. The repository contains download code, checksums and aggregate statistics, not the files.
- All household and employee data is synthetic. Do not enter real medical information.
- Nothing is submitted to an Exchange or insurer. Enrollment will be a simulation.
- Subsidy, affordability and cost results will be labelled estimates. Public plan data describes cost-sharing rules, not procedure prices, so every cost estimate will depend on stated price assumptions.
- BenefitIQ does not give medical, legal, tax or insurance advice.

## AI features

AI features are planned, not implemented. They will be an optional layer for explaining policy documents and guiding a user through results. A deterministic rules engine will own every amount and eligibility decision, and the core product will work with AI disabled. See [AI architecture](docs/AI_ARCHITECTURE.md).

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
cp .env.example .env
pnpm db:up
pnpm db:migrate
pnpm --filter @benefitiq/api dev    # http://127.0.0.1:4000
pnpm --filter @benefitiq/web dev    # http://127.0.0.1:3000
pnpm db:down                        # keeps the data volume
```

PostgreSQL is published on `127.0.0.1:5433`. If that port is taken, change `DB_PORT` in `.env`.

| Endpoint       | Purpose                                        |
| -------------- | ---------------------------------------------- |
| `GET /healthz` | Liveness; does not touch the database          |
| `GET /readyz`  | Readiness; runs `SELECT 1` as the runtime role |
| `/graphql`     | GraphQL API; introspection only in development |

### Load plan data

Set `DATA_DIR` in `.env` to an absolute path outside the repository. The files need about 700 MB, and the download stops unless 5 GiB would stay free.

```sh
pnpm data:fetch         # download and verify the CMS files
pnpm data:load-slice    # validate and publish the plan data
```

A database volume created before the import role existed needs `pnpm db:roles` once, before `pnpm db:migrate`.

To repeat the analysis behind the slice, run `pnpm data:reference`, `pnpm data:select-slice`, `pnpm data:profile` and `pnpm data:report`. `pnpm test:data` then checks the parser against every value in the files.

## Test

```sh
pnpm --filter @benefitiq/web exec playwright install chromium   # once
pnpm check
```

`pnpm check` runs linting, formatting, module boundaries, type checks, unit tests, integration tests against a PostgreSQL container, and browser tests. See [Testing strategy](docs/TESTING_STRATEGY.md).

## Documentation

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Engineering invariants](docs/ENGINEERING_INVARIANTS.md)
- [Domain research](docs/DOMAIN_RESEARCH.md)
- [Numeric policy](docs/NUMERIC_POLICY.md)
- [AI architecture](docs/AI_ARCHITECTURE.md)
- [Cost-sharing grammar](docs/COST_SHARING_GRAMMAR.md)
- [2027 plan data profile](docs/data/PY2027_PROFILE.md)
- [Data sources](docs/DATA_SOURCES.md)
- [Third-party notices](docs/THIRD_PARTY_NOTICES.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Architecture decisions](docs/adr/)

## License

No license has been chosen, so no permission to reuse this code is granted yet.
