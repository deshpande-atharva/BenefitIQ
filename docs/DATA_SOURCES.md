# Data sources

The repository contains no CMS plan data. It holds a [file manifest](data/manifest-2027.json), [aggregate statistics](data/PY2027_PROFILE.md) and one small county table, described below. Terms were checked on 2026-12-26. "Not found" means the pages read did not state it; it does not mean there is no restriction.

## CMS Exchange Public Use Files

- **Use:** plan attributes, benefits and cost sharing, rates, service areas and related files.
- **Source:** <https://www.cms.gov/marketplace/resources/data/public-use-files>, covering plan years 2014 through 2027.
- **Terms read:** the PY2027 [Data Disclaimer–User Agreement](https://www.cms.gov/files/document/exchange-pufs-disclaimagree-py27.pdf) describes the files as "free public downloads".
- **Obligations:**
  - Altered data may not be presented as CMS data. The agreement says users "may not present or otherwise reference data that have been altered in any way as CMS data". Imported and derived values must be labelled as processed by BenefitIQ.
  - CMS recommends a specific citation, which the product will display:
    > Centers for Medicare & Medicaid Services. (2026). 2027 Health Insurance Exchange Public Use Files (Specific data file name) [Data file and code book].
  - Terms may change, so the agreement for each imported plan year must be saved with its import record.
- **Retrieved:** five PY2027 files on 2026-12-27 (UTC), which CMS lists as updated on December 17, 2026. URLs, sizes, checksums and timestamps are in the manifest. `pnpm data:fetch` downloads them to a folder outside the repository.
- **In the repository:** test fixtures use the real column names with invented rows, because the agreement does not explicitly allow redistribution.
- **Limits:** the files exclude State-based Exchanges that do not use the federal platform. PY2027 files are updated during the year and can differ from HealthCare.gov.
- **Not found:** a named open-data license or explicit redistribution grant.

## CMS rating areas

- **Use:** the rating area of each county.
- **Source:** CMS's state pages, for example [Wisconsin](https://www.cms.gov/cciio/programs-and-initiatives/health-insurance-market-reforms/wi-gra). The Wisconsin page was retrieved on 2026-12-27 (UTC).
- **In the repository:** `packages/data-pipeline/reference/rating-areas-2027-WI.csv` holds the county names, FIPS codes and rating areas for all 72 Wisconsin counties. Its JSON file records the source, checksum, retrieval time and the page's modification date.
- **Check:** the page and the Rate PUF use the same 16 rating areas. The page does not state a plan year, so the mapping is assumed to apply to 2027.
- **Not found:** reuse terms on that page.

## CMS employer premium look-up tables

- **Use:** the lowest-cost silver premium for the employer safe-harbor test.
- **Source:** the 2026 and 2027 workbooks on CMS's [health reimbursement arrangement page](https://www.cms.gov/marketplace/private-health-insurance/health-reimbursement-arrangements), retrieved on 2026-12-28.
- **Terms:** neither the page nor the workbooks state any. The workbooks are not in the repository. The [manifest](data/manifest-lcsp.json) records URLs, sizes, checksums and dates, and `pnpm data:fetch-lcsp` downloads them.
- **Handling:** the files contain macros. The importer reads the sheet data and never runs them.
- **Coverage:** states that use HealthCare.gov. Results from the table are labelled with its version.

## Census county adjacency

- **Use:** choosing neighboring counties and matching county names to FIPS codes.
- **Source:** the [2025 county adjacency file](https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2025.txt). It is downloaded, not included in the repository.

## CMS Marketplace API

- **Use:** provider and drug coverage lookups.
- **Source:** <https://developer.cms.gov/marketplace-api/>, the [key request page](https://developer.cms.gov/marketplace-api/key-request.html) and the [API specification](https://developer.cms.gov/marketplace-api/api-spec).
- **Terms read:**
  - "API keys expire every 60 days." A replacement arrives by email.
  - Keys are rate limited, and limits are reported in response headers.
  - The API is "not designed to be scraped or for the whole data set to be extracted". Bulk plan data must come from the PUFs.
- **Key handling:** the key travels as a query parameter, so it can leak through URLs. Calls must be made by the server only, URLs must be redacted from logs and errors, and the key must never reach the browser or the repository.
- **Not found:** a numeric rate limit, terms of service, or rules on caching and redistribution. These must be settled with CMS before responses are cached.

## CMS SBC template and coverage-example materials

- **Use:** structure of the Summary of Benefits and Coverage, the uniform glossary and the coverage-example calculator.
- **Source:** <https://www.cms.gov/cciio/resources/forms-reports-and-other-resources>
- **Terms read:** none stated on that page. USA.gov cautions that "Not everything that appears on a federal government website is a government work" (<https://www.usa.gov/government-copyright>).
- **Edition used:** the three coverage-example guides dated June 7, 2023 (OMB control number 0938-1146), the calculator instructions, and the individual-market SBC instructions. The approval printed on the guides expired on May 31, 2026. No newer edition was found on December 27, 2026.
- **Copied:** the service dates' order, service types and allowed amounts of the three examples, as facts with page references. The guides' wording is not reproduced.
- **Handling:** link to the originals and do not redistribute them until reuse terms are confirmed.

## Issuer SBC documents

- **Use:** source documents for policy questions.
- **Source:** issuer URLs published in the plan data.
- **Terms read:** the HealthCare.gov pages read do not say who owns them or allow reuse. They are treated as the issuer's copyrighted work.
- **Handling:** documents are never committed. The repository will hold only URLs, retrieval dates, SHA-256 checksums and download scripts. Displayed quotations will be brief and attributed.

## Regulations and guidance

Rules cite the Federal Register, IRS and CMS publications listed in [Domain research](DOMAIN_RESEARCH.md).

## Synthetic data

All people, households, employers and coverage records will be generated. Real personal or health information must not be used, including for testing.
