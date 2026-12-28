# ADR-0004: Numeric representation and rounding

Status: Accepted, 2026-12-27. Proposed 2026-12-26.

## Context

Premium, subsidy and cost-sharing rules combine percentages, caps and per-person splits. Binary floating point cannot represent most decimal amounts, and small differences would break parity between browser and server.

## Options

1. JavaScript numbers with rounding at the end.
2. A decimal library with fixed precision.
3. Integer cents for stored values and exact bigint rationals for intermediates.

## Decision

Option 3, as set out in the [numeric policy](../NUMERIC_POLICY.md). Rounding happens only where a rule declares a mode, a unit and a source. Unspecified choices are marked as assumptions. Splits use largest-remainder allocation.

## Consequences

- Results are exact and identical in every JavaScript runtime.
- Division never loses precision silently.
- Rationals can grow during long calculations and are slower than numbers.
- Bigints need explicit serialization, because JSON does not support them.
- Published parameters can be replaced. CMS's original 2026 cost-sharing limit of $10,150 was superseded by $10,600. Parameter records therefore carry their source, retrieval date and a "superseded by" link, and the engine refuses a superseded value.

## Revisit when

- Measured calculation time harms the interactive estimator.
- A published worked example cannot be reproduced under this policy.
