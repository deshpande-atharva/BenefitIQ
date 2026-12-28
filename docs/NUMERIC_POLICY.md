# Numeric policy

Status: in force in `packages/domain` and `packages/rules`. See [ADR-0004](adr/0004-numeric-representation-and-rounding.md).

1. **Stored and serialized money is integer cents.** The internal type is `bigint`. The serialized form is a decimal string of integer cents: `"123456"` means $1,234.56.
2. **Intermediate values are exact rationals of bigints.** Rates and percentages are parsed from decimal strings straight into a numerator and denominator, never through a floating-point number. For example, `9.96%` becomes 996/10000.
3. **Rounding happens only at points a rule declares.** Each point states its mode, its unit and its source.
4. **Unspecified choices are marked `ASSUMPTION`.** If the source does not state how to round, the rule says so and the assumption is visible in the result.
5. **Totals are split by largest-remainder allocation.** Each part gets the floor of its exact share, and the remaining cents go to the largest remainders. Ties go to the earlier part, so the parts always sum to the total.
6. **Results use canonical JSON and a SHA-256 hash.** Equal hashes mean equal results. Every hash so far was made on Node.js; a comparison with a browser is still to come.
7. **No floating point appears in any money or rate path.** This covers parsing, arithmetic, storage, serialization and formatting. Lint rules in `packages/rules` reject `parseFloat`, `toFixed`, `Math.round` and `Number()`.

## Rounding points in the rules engine

| Point                      | Mode    | Unit     | Source     |
| -------------------------- | ------- | -------- | ---------- |
| Coinsurance on one service | Half up | One cent | ASSUMPTION |
| A scaled allowed amount    | Half up | One cent | ASSUMPTION |

Splitting a contribution between members, or an amount between visits, uses allocation and never rounds. The implementation supports the modes HALF_UP, HALF_EVEN, DOWN, FLOOR and CEILING. The comparison with filed coverage examples rounds for display as CMS instructs, outside the engine.

## Worked example of a cited rounding rule

45 CFR 156.130(d) requires the annual cost-sharing limit to be rounded down to the next lowest multiple of $50. For 2027, CMS starts from $6,350 and a premium adjustment percentage of 1.8916224814:

- 6,350 × 1.8916224814 = 12,011.80275689
- Mode: down. Unit: $50. Result: $12,000, which matches the published value.

## Allocation example

Splitting 100 cents equally across three people gives exact shares of 33⅓. Each floor is 33, one cent remains, and the tie-break order assigns it to the first person: 34, 33, 33.
