# Known limitations

## Product

- There is no user-facing calculation, sign-in, affordability, reimbursement or AI feature yet.
- The web page is static and does not call the API, and the API does not serve plan data yet.
- Exchange PUFs leave out State-based Exchanges that do not use the federal platform, so coverage will not be nationwide.
- Public plan data does not include procedure prices. Cost estimates will depend on assumed allowed amounts.

## Plan data

- The dataset covers one plan year and four Wisconsin counties. See [ADR-0011](adr/0011-slice-scope-and-dataset-versions.md).
- About 0.5% of cost-sharing entries nationally, and 102 of 39,028 in the slice, are Unsupported and have no structured value.
- The meaning of cost-sharing text comes from CMS's PY2025 instructions. A PY2027 edition was not found.
- Limits and exclusions written as free text are stored but not interpreted.
- A plan that does not rate on tobacco has no tobacco rate row. Readers must use the base rate and not treat the missing row as an unknown.
- For counties served only in part, ZIP codes are stored as text. The slice has none.
- Alaska's rating areas use ZIP prefixes, and some entries for Indiana, Kansas, Louisiana, Nebraska, North Dakota and Ohio could not be matched to a county by name. Other states need this resolved before they are imported.
- A quote that never closes in a source file stops the whole import, because later row boundaries cannot be trusted.

## Security and operations

- The API has no authentication. It listens on `127.0.0.1` by default and exposes no sensitive data.
- Database connections do not use TLS. This is acceptable only for the local container.
- A single local `.env` holds the superuser, owner, importer and runtime passwords. A deployment must give the API process only the runtime password.
- GraphQL has no depth, complexity or rate limits. The schema currently has one constant query.
- The web app sets no content security policy yet.
- The database image is pinned by tag. Its digest is recorded in `docker/compose.yaml` but not enforced.
- `/readyz` reports a missing database, not a pending migration.

## Verification

- The continuous integration workflow first ran on GitHub Actions for commit `5345706` and passed in 88 seconds. GitHub reported every step as succeeded. The job logs were not read, so the test counts in this repository come from local runs.
- Development and testing so far have been on Windows 11 with Docker Desktop only.
- Browser tests use Chromium only.
- Accessibility has been checked with axe only, not with a screen reader.

## Legal

- No project license has been chosen.
- Reuse terms for several CMS materials are unconfirmed. See [Data sources](DATA_SOURCES.md).
- Rule parameters listed in [Domain research](DOMAIN_RESEARCH.md) have not been reviewed by an insurance or tax professional.
