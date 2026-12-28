# ADR-0011: Slice scope and dataset versions

Status: Accepted, 2026-12-26

## Context

The rules engine needs real plan data to be designed against, but importing every state and year is a separate, larger task. Results must also be reproducible later, although CMS updates these files during the year.

## Options

- **Scope:** all HealthCare.gov states, one whole state, or a few counties in one state.
- **Versions:** update rows in place, keep a history of each row, or load each import as a complete version.
- **Protection:** application checks only, or grants and triggers in the database.

## Decision

**Scope.** Individual-market medical plans for plan year 2027 that serve Dane, Dodge, Green Lake or Rock County, Wisconsin. The choice followed seven fixed criteria, applied to every state in the files. Wisconsin and Utah met all seven; Wisconsin ranked first because its best group of counties has six issuers against five. The "all metal levels" criterion includes platinum, which is a deliberate requirement and not a side effect of the wording. The full table is in [the profile](../data/PY2027_PROFILE.md#slice-selection).

**Versions.** Every import creates a complete dataset version. A key made from the plan year, state, counties, source checksums and loader version identifies its content. Importing the same content again adds nothing and is reported as unchanged.

**Publication.** Rows load as a draft in one transaction. A second transaction validates the draft and publishes it. A failed check leaves the draft for inspection, and an interrupted load leaves no version.

**Protection.** Triggers reject any change to a published version, including changes by the table owner. The import role can insert and can update only status fields. The runtime role reads only views that show published versions.

**Rejected rows.** Every source row in scope is loaded, quarantined with a reason, or filtered by a named rule. Publication requires these to add up for each file.

## Consequences

- Old results stay reproducible, at the cost of storing repeated rows. Removing old versions will need a deliberate, separate mechanism.
- Quarantined rows alone do not stop publication. Missing rates, benefits or service areas do.
- When rows of a file share a key, none is trusted over another. If they differ, all are quarantined with reason `DUPLICATE_KEY`. If they are identical, one is loaded and the repeats are quarantined.
- A superuser, or the owner after disabling triggers, can still change published data.
- Draft versions from failed imports accumulate until a cleanup process exists.

## Version 2

Version 1 lacks four plan-level fields that change the cost of a single service, such as free primary care visits. A later migration adds a table for them, and importing the same files with a new loader version published version 2. Version 1 was not changed: the insert guard rejects adding the fields to it, and both versions stay readable. A calculation on version 1 reports `MODIFIERS_NOT_LOADED` where a field matters, and does not assume that it is zero.

Everything the two versions share is identical, which was checked by comparing digests of rates, limits and cost sharing.

## Rate rows and source rows

One Rate PUF row becomes one or two `plan_rate` rows: always the base rate, and also the tobacco rate when the source row files one. This query proves the rule for a version:

```sql
WITH per_source_row AS (
  SELECT source_row, count(*) AS loaded, count(*) FILTER (WHERE tobacco) AS tobacco_rows,
         count(DISTINCT (plan_id, rating_area, age_band, effective_on)) AS keys
    FROM plan.published_plan_rate WHERE dataset_version_id = 1 GROUP BY source_row
)
SELECT count(*) AS source_rows,
       count(*) FILTER (WHERE tobacco_rows = 0) AS base_only,
       count(*) FILTER (WHERE tobacco_rows = 1) AS base_and_tobacco,
       sum(loaded) AS rate_rows,
       bool_and(keys = 1 AND loaded = 1 + tobacco_rows) AS rule_holds
  FROM per_source_row;
```

| source_rows | base_only | base_and_tobacco | rate_rows | rule_holds |
| ----------- | --------- | ---------------- | --------- | ---------- |
| 8,415       | 1,428     | 6,987            | 15,402    | true       |

The source rows are 165 combinations of plan and rating area times 51 age bands. The rate rows are 1,428 + 2 × 6,987.

## Revisit when

- More than one state or year is imported.
- Storage of repeated rows becomes significant.
- A published version must be withdrawn.
