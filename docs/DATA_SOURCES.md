# Data sources

No third-party data is included in this repository yet. Terms were checked on 2026-12-26. "Not found" means the pages read did not state it; it does not mean there is no restriction.

## CMS Exchange Public Use Files

- **Use:** plan attributes, benefits and cost sharing, rates, service areas and related files.
- **Source:** <https://www.cms.gov/marketplace/resources/data/public-use-files>, covering plan years 2014 through 2027.
- **Terms read:** the PY2027 [Data Disclaimer–User Agreement](https://www.cms.gov/files/document/exchange-pufs-disclaimagree-py27.pdf) describes the files as "free public downloads".
- **Obligations:**
  - Altered data may not be presented as CMS data. The agreement says users "may not present or otherwise reference data that have been altered in any way as CMS data". Imported and derived values must be labelled as processed by BenefitIQ.
  - CMS recommends a specific citation, which the product will display:
    > Centers for Medicare & Medicaid Services. (2026). 2027 Health Insurance Exchange Public Use Files (Specific data file name) [Data file and code book].
  - Terms may change, so the agreement for each imported plan year must be saved with its import record.
- **Limits:** the files exclude State-based Exchanges that do not use the federal platform. PY2027 files are updated during the year and can differ from HealthCare.gov.
- **Not found:** a named open-data license or explicit redistribution grant.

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
- **Handling:** link to the originals and do not redistribute them until reuse terms are confirmed.

## Issuer SBC documents

- **Use:** source documents for policy questions.
- **Source:** issuer URLs published in the plan data.
- **Terms read:** the HealthCare.gov pages read do not say who owns them or allow reuse. They are treated as the issuer's copyrighted work.
- **Handling:** documents are never committed. The repository will hold only URLs, retrieval dates, SHA-256 checksums and download scripts. Displayed quotations will be brief and attributed.

## Regulations and guidance

Rules cite the Federal Register, IRS and CMS publications listed in [Domain research](DOMAIN_RESEARCH.md).

## Synthetic data

All people, households, employers and elections will be generated. Real personal or health information must not be used, including for testing.
