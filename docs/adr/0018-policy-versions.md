# ADR-0018: ICHRA policy versions

Status: Accepted, 2026-12-28.

## Context

Employers and employees need to see results for the same ICHRA terms. The regulation fixes those terms for the plan year, and the class rules decide whether they may be offered at all (26 CFR 54.9802-4). A result has to name the terms it used, so they need versions that cannot change.

## Options

1. One JSON document per employer, checked by the application.
2. Tables for versions, classes and amounts, with drafts and published versions kept apart by the database.
3. An event log of changes, with the current terms derived from it.

## Decision

Option 2, in the same style as the plan dataset.

- A version starts as a draft. Triggers reject any change to a published version or its parts, for every role including the owner.
- One published version per employer and plan year, enforced by a unique index.
- Publishing reads the stored draft back, runs `validatePolicy` on it with the stored workforce, and refuses any blocking violation. It checks what will be served, and not what the caller passed in.
- A version also stores what the employer fixes before the year starts: the look-back basis, the size of the employer and the poverty guideline it chose. The safe harbors use them.
- Amounts promised to one employee are kept in their own table, so that a row policy can hide them from colleagues.
- The API can only read policies. The seed command is the only writer until there is an authoring workflow with separate author and approver.

The engine gained two entry points that match who may know what. `assessEmployer` takes only employer data, and its input type has no field for household data. `compareForEmployee` and `evaluateForEmployee` take the employee's own data and the choices they made. The allowance and the eligibility follow from the decision to accept or opt out, so a caller cannot state them.

## Consequences

- A published version with a mistake can only be replaced for a later plan year. An amendment workflow will need its own rule for corrections.
- The class rules run against the workforce on the first day of the plan year. Later hires do not make a published version invalid.
- `published_by` names the seeded approver. There is no separate author yet, so INV-11 is not enforced.

## Revisit when

- Employers author policies in the product.
- An employer needs more than one plan year type at once.
