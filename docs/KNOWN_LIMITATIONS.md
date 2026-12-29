# Known limitations

## Product

- There is no reimbursement, policy authoring, contribution simulation or AI feature yet.
- The pages cover plan year 2027 only. An issuer is shown by its number, because the engine's plan snapshot has no issuer names.
- The comparison always uses the published scenarios. An employee cannot describe their own care.
- An employee states which plan variation an Exchange found them eligible for. BenefitIQ does not check it.
- If the household is changed in another tab while a comparison is open, the next check reports a difference and shows the server's result.
- The date of publication is shown in UTC, which can differ from the local date by a day.
- A user belongs to one employer. Administrators who serve several are not supported.
- Exchange PUFs leave out State-based Exchanges that do not use the federal platform, so coverage will not be nationwide.
- Public plan data does not include procedure prices. Cost estimates depend on assumed allowed amounts.

## Plan data

- The dataset covers one plan year and four Wisconsin counties. See [ADR-0011](adr/0011-slice-scope-and-dataset-versions.md).
- About 0.5% of cost-sharing entries nationally, and 102 of 39,028 in the slice, are Unsupported and have no structured value.
- The meaning of cost-sharing text comes from CMS's PY2025 instructions. A PY2027 edition was not found.
- Limits and exclusions written as free text are stored but not interpreted.
- A plan that does not rate on tobacco has no tobacco rate row. Readers must use the base rate and not treat the missing row as an unknown.
- For counties served only in part, ZIP codes are stored as text. The slice has none.
- Alaska's rating areas use ZIP prefixes, and some entries for Indiana, Kansas, Louisiana, Nebraska, North Dakota and Ohio could not be matched to a county by name. Other states need this resolved before they are imported.
- A quote that never closes in a source file stops the whole import, because later row boundaries cannot be trusted.

## Rules engine

- Out-of-network care, a second in-network tier, balance billing, family-tier rates and premium tax credits are not calculated. The full list is in [Supported rules](rules/SUPPORTED_RULES.md).
- The engine relies on 23 assumptions that no source settles. Each result lists the ones it used.
- Five of the eight scenarios are BenefitIQ's own synthetic profiles. They do not predict anyone's care. Their prices come from the CMS guides or are round figures chosen without a price source.
- A scenario belongs to the policyholder only. Care for several family members can be calculated from a custom scenario through the library, but the published scenarios do not include any.
- Each lab test, image and visit is priced as its own service. An insurer may bill several as one.
- Prices are the same for every plan. In reality each insurer negotiates its own.
- Filed coverage examples differ from calculated ones in 607 of 1,007 compared results, and 305 of those differences have no identified cause. See [the comparison](data/PY2027_COVERAGE_EXAMPLES.md).
- The comparison includes cost-sharing reduction variants, and does not check who may enroll in them.
- The browser and the server were compared in Chromium only.
- The CMS coverage-example guides used were the newest found, but their approval expired on May 31, 2026.

## Affordability and class rules

- The employer location and look-back rules come from regulations proposed in 2019. Employers may rely on them, but no final rule was found.
- Premium tax credit amounts are not calculated. An employee who opts out therefore gets a net cost only when the ICHRA is affordable, which rules the credit out.
- The derived premium works for whole counties only. Where a plan sold in part of a county could be the cheapest, the employee test is Unknown.
- The employee test covers the four counties in the plan dataset. The employer tables cover states that use HealthCare.gov.
- Form W-2 results use projected wages until the year ends, and need a calendar plan year and a contribution that stays the same.
- The three-to-one age limit is checked against the employees offered the ICHRA on the first day, which is an assumption.
- Notices, opt-out rights, proof of coverage, salary reduction, pro-rated amounts and Medicare integration are not checked. See [Affordability rules](rules/AFFORDABILITY_RULES.md#not-checked).
- The affordability commands read an invented workforce from a file. The web app uses the employees in the database.

## Security and operations

- The identity provider runs in development mode for local use. A deployment needs another provider, HTTPS and its own secrets.
- Nothing limits how often a client may call the API or start a sign-in. The local identity provider slows down repeated wrong passwords.
- Employers, users, employees and ICHRA terms are created by the seed command only. An employee can change their own household, and nothing else can be changed.
- A user without an employer leaves no audit record. A sign-out is logged but not audited when the API is down.
- Sessions are encrypted with one key. Replacing it ends every session.
- Reading data is not audited.
- Database connections do not use TLS. This is acceptable only for the local container.
- A single local `.env` holds every password. A deployment must give each process only its own.
- The web app sets no content security policy yet.
- The database image is pinned by tag. Its digest is recorded in `docker/compose.yaml` but not enforced.
- `/readyz` reports a missing database, not a pending migration or an unreachable identity provider.

## Verification

- The continuous integration workflow first ran on GitHub Actions for commit `5345706` and passed in 88 seconds. GitHub reported every step as succeeded. The job logs were not read, so the test counts in this repository come from local runs. The identity provider first ran there for commit `8479b5a`, and every step succeeded.
- Development and testing so far have been on Windows 11 with Docker Desktop only.
- Browser tests use Chromium only.
- Accessibility has been checked with axe only, not with a screen reader.

## Legal

- No project license has been chosen.
- Reuse terms for several CMS materials are unconfirmed. See [Data sources](DATA_SOURCES.md).
- Rule parameters listed in [Domain research](DOMAIN_RESEARCH.md) have not been reviewed by an insurance or tax professional.
