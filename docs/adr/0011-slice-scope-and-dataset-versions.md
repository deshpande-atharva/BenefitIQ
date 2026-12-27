# ADR-0011: Slice scope and dataset versions

Status: Accepted, 2026-12-26

## Context

The rules engine needs real plan data to be designed against, but importing every state and year is a separate, larger task. Results must also be reproducible later, although CMS updates these files during the year.

## Options

- **Scope:** all HealthCare.gov states, one whole state, or a few counties in one state.
- **Versions:** update rows in place, keep a history of each row, or load each import as a complete version.
- **Protection:** application checks only, or grants and triggers in the database.

## Decision

**Scope.** Individual-market medical plans for plan year 2027 that serve Dane, Dodge, Green Lake or Rock County, Wisconsin. The choice followed seven fixed criteria, applied to every state in the files. Wisconsin and Utah met all seven; Wisconsin ranked first because its best group of counties has six issuers against five. The full table is in [the profile](../data/PY2027_PROFILE.md#slice-selection).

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

## Revisit when

- More than one state or year is imported.
- Storage of repeated rows becomes significant.
- A published version must be withdrawn.
