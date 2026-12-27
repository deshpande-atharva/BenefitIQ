# ADR-0009: ICHRA as the employer model

Status: Proposed, 2026-12-26

## Context

Employer features need a benefit type that connects with individual-market plan data. An individual coverage HRA lets an employer fund coverage that employees buy themselves.

## Options

1. Traditional group plans.
2. ICHRA.
3. QSEHRA, which is limited to small employers.

## Decision

Option 2. Employees choose from the same public plan catalogue as individuals, and employers define allowances by class.

Affordability is modelled as separate tests with separate results: an employee-side household estimate that bears on premium tax credits, and an employer safe-harbor test under section 4980H. An illustrative employee net cost is a third result and is not an affordability test. See [Domain research](../DOMAIN_RESEARCH.md).

## Consequences

- One catalogue and one rules engine serve both audiences.
- Class rules, minimum class sizes and age-based limits add regulatory complexity.
- The section 4980H guidance read so far is a proposed regulation, so rules must record the status of their source.

## Revisit when

- Final section 4980H regulations change the tests.
- The class rules prove too complex to support honestly within the declared boundary.
