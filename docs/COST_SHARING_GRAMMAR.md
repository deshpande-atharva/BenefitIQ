# Cost-sharing grammar v1

The Benefits and Cost Sharing PUF gives each covered benefit a copay and a coinsurance value for each network, as text. This grammar turns those pairs into structured terms. It was derived from every distinct value in the PY2027 file, and the meaning of each form comes from CMS's instructions. The parser is `packages/domain/src/cost-sharing.ts`.

A pair that the instructions contradict or leave open is **Unsupported** with a reason code. It is never guessed and never treated as zero.

## Sources

- Values: the PY2027 file identified in [the manifest](data/manifest-2027.json). Counts by pattern are in [the profile](data/PY2027_PROFILE.md).
- Meaning: CMS, [PY2025 QHP Issuer Application Instructions, Plans & Benefits](https://www.qhpcertification.cms.gov/s/PY2025QHPIssuerInstructions_02E_PlansandBenefits.pdf), pages 2E-30 to 2E-33. A second search found no PY2026 or PY2027 edition, so definitions are assumed to be unchanged.

The file has no separate column that says whether the deductible applies. The data dictionary documents `IsSubjToDedTier1` and `IsSubjToDedTier2`, but the published file omits them. The text is the only source.

## Coverage

An entry is one covered benefit in one network.

| Scope                    | Entries   | Supported | Unsupported | Coverage |
| ------------------------ | --------- | --------- | ----------- | -------- |
| All plans                | 2,313,677 | 2,302,498 | 11,179      | 99.52%   |
| Individual medical plans | 2,260,008 | 2,249,460 | 10,548      | 99.53%   |
| Slice                    | 39,028    | 38,926    | 102         | 99.74%   |

Benefits that are not covered have blank values and no entries.

## Single values

Percentages are shares of all entries. Every nonblank value in the file matches one of these forms.

| Copay form                           | Example                                   | Meaning                                                    | National | Slice   |
| ------------------------------------ | ----------------------------------------- | ---------------------------------------------------------- | -------- | ------- |
| `Not Applicable`                     | `Not Applicable`                          | No copay                                                   | 75.172%  | 79.732% |
| `$N`                                 | `$40.00`                                  | Copay; the deductible does not apply                       | 19.766%  | 18.287% |
| `No Charge`                          | `No Charge`                               | No cost sharing                                            | 2.860%   | 0.871%  |
| `$N Copay after deductible`          | `$200.00 Copay after deductible`          | Copay once the deductible is met                           | 1.098%   | 0.810%  |
| `No Charge after deductible`         | `No Charge after deductible`              | No cost sharing once the deductible is met                 | 0.504%   | 0%      |
| `$N Copay per Stay with deductible`  | `$500.00 Copay per Stay with deductible`  | Copay first; the remaining charge counts to the deductible | 0.181%   | 0%      |
| `$N Copay with deductible`           | `$250.00 Copay with deductible`           | As above, per service                                      | 0.154%   | 0%      |
| `$N Copay per Day`                   | `$300.00 Copay per Day`                   | Copay for each day; the deductible does not apply          | 0.153%   | 0.177%  |
| `$N Copay per Stay after deductible` | `$500.00 Copay per Stay after deductible` | Copay for each stay once the deductible is met             | 0.055%   | 0.069%  |
| `$N Copay per Stay`                  | `$500.00 Copay per Stay`                  | Copay for each stay; the deductible does not apply         | 0.043%   | 0.054%  |
| `$N Copay per Day after deductible`  | `$300.00 Copay per Day after deductible`  | Copay for each day once the deductible is met              | 0.015%   | 0%      |

| Coinsurance form                  | Example                               | Meaning                                    | National | Slice   |
| --------------------------------- | ------------------------------------- | ------------------------------------------ | -------- | ------- |
| `N%`                              | `20.00%`                              | Coinsurance; the deductible does not apply | 46.698%  | 57.095% |
| `Not Applicable`                  | `Not Applicable`                      | No coinsurance                             | 25.600%  | 18.092% |
| `N% Coinsurance after deductible` | `20.00% Coinsurance after deductible` | Coinsurance once the deductible is met     | 24.997%  | 22.207% |
| `No Charge after deductible`      | `No Charge after deductible`          | No cost sharing once the deductible is met | 1.468%   | 1.960%  |
| `No Charge`                       | `No Charge`                           | No cost sharing                            | 1.236%   | 0.646%  |

`N` includes zero. Amounts may use thousands separators. `$N Copay per Day with deductible` is accepted because the instructions define it, but the PY2027 file does not use it.

## Combined meaning

| Result                    | When                                                                                               | National | Slice   |
| ------------------------- | -------------------------------------------------------------------------------------------------- | -------- | ------- |
| `coinsurance`             | A rate above zero with no copay, or with `No Charge after deductible` and the same deductible rule | 61.521%  | 69.368% |
| `none`                    | Both values say there is no cost sharing, with one consistent deductible rule                      | 18.317%  | 17.016% |
| `copay`                   | A copay with no coinsurance, or with `No Charge after deductible` that agrees with it              | 10.342%  | 10.490% |
| `noSeparateTier`          | Tier 2 with both values `Not Applicable`                                                           | 9.337%   | 2.865%  |
| `copayUntilDeductibleMet` | `Copay with deductible` and a plain `0%`; defined by the instructions, not used in PY2027          | 0%       | 0%      |

A coinsurance of 100% out of network means the plan pays nothing there.

## Unsupported

| Reason                     | Typical pair                                                                           | National       | Slice       |
| -------------------------- | -------------------------------------------------------------------------------------- | -------------- | ----------- |
| `COMBINATION_UNDEFINED`    | A copay and a coinsurance above zero; the instructions give no order or base           | 9,774 (0.422%) | 87 (0.223%) |
| `NO_CHARGE_CONFLICT`       | `No Charge` with a coinsurance above zero                                              | 713 (0.031%)   | 3 (0.008%)  |
| `DEDUCTIBLE_CONFLICT`      | `$60.00` with `40.00% Coinsurance after deductible`                                    | 671 (0.029%)   | 12 (0.031%) |
| `COPAY_DURATION_AMBIGUOUS` | `$N` with `0%`, which the instructions reserve for a copay that ends at the deductible | 21 (0.001%)    | 0           |
| `MISSING_VALUE`            | A covered benefit with a blank value                                                   | 0              | 0           |
| `UNRECOGNIZED_FORM`        | Any other text                                                                         | 0              | 0           |
| `MALFORMED_AMOUNT`         | `$1O.00`                                                                               | 0              | 0           |
| `TOO_MANY_DECIMALS`        | `$12.345`                                                                              | 0              | 0           |
| `PERCENT_OUT_OF_RANGE`     | `100.01%`                                                                              | 0              | 0           |

The loader quarantines a row with `MALFORMED_AMOUNT` or `TOO_MANY_DECIMALS`. It loads the others and keeps their text, status and reason.

## Output type

```ts
type CostSharing =
  | { kind: 'noSeparateTier' }
  | { kind: 'none'; deductible: 'exempt' | 'after' }
  | {
      kind: 'copay';
      cents: bigint;
      unit: 'service' | 'day' | 'stay';
      deductible: 'exempt' | 'after' | 'with';
    }
  | { kind: 'copayUntilDeductibleMet'; cents: bigint; unit: 'service' | 'day' | 'stay' }
  | {
      kind: 'coinsurance';
      rate: { numerator: bigint; denominator: bigint };
      deductible: 'exempt' | 'after';
    };
```

Amounts are integer cents and rates are reduced fractions. Neither passes through floating point. In JSON, integers are decimal strings.

## Why a copay with coinsurance stays unsupported

In the slice, every such pair belongs to nine variants of one issuer. All nine Summary of Benefits and Coverage documents were read on December 27, 2026. They describe a copay per visit or admission, then coinsurance, after the deductible. That did not settle the meaning:

- The documents do not say whether the coinsurance applies to the whole allowed amount or to what the copay leaves.
- The same plans' filed childbirth examples show copays of only $0 or $10, which does not fit a copay for the admission.
- One issuer's wording is not evidence for the 9,774 pairs filed nationally.

The pairs therefore remain `COMBINATION_UNDEFINED`, and these benefits have no calculated cost.

How the engine applies the supported forms is in [Cost-sharing semantics](rules/COST_SHARING_SEMANTICS.md).
