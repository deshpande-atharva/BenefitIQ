# ADR-0013: Rules engine interface

Status: Accepted, 2026-12-27

## Context

The same calculation must run on the server, in the browser and in later checks of reimbursements and explanations. Its results must be reproducible, must say what they do not know, and must not become a recommendation.

## Options

1. Calculate in SQL or in API resolvers, close to the data.
2. A library that loads its own data.
3. A pure library that receives a snapshot of plan data and returns a plain value.

## Decision

Option 3, in `packages/rules`.

- **Input.** `evaluate` takes a plan snapshot, a county, a variant, a household and a scenario. `compare` takes a snapshot, a household and several scenarios. Dates are inputs. The engine reads no clock, network, environment or random source.
- **Snapshots.** `readPlanSnapshot` in `packages/database` builds a snapshot for one published dataset version and one county, through the published views and with the runtime role. It refuses drafts and unknown versions with the same error.
- **Results.** Every amount is Known, Partial, Unknown or Unsupported. A Partial amount carries its known part and its gaps. Code cannot read an amount without checking its state.
- **Invalid input** returns a list of problems. Missing plan data is a result, not an error.
- **Stamps.** Each result carries the dataset, scenario, parameter, mapping and engine versions. Canonical JSON and a SHA-256 hash make results comparable between runtimes. Hashing sits outside the pure code because Web Crypto is asynchronous.
- **Comparison.** Orders exist within one scenario. The result reports reversals between scenarios, changes under other price levels, and the worst case of each plan. It has no field that combines scenarios.
- **Uncertainty.** After a service with no known cost, accumulators become ranges, and a later service is Known only if every possible history gives the same cost.
- **Boundaries.** dependency-cruiser, lint rules and tests keep the package pure.

## Consequences

- The API, the web app and later checks share one implementation.
- A caller has to handle four result states. This is deliberate.
- A change to any calculation needs a new engine version, and a changed scenario, mapping or parameter needs a new version of its own. Tests pin the content of published scenarios.
- A snapshot holds every plan in a county, so callers should reuse it.
- Uncertainty is conservative: ranges ignore links between accumulators, so some services are reported Unknown although a longer analysis could settle them.

## Revisit when

- Snapshots become too large to send to a browser.
- Out-of-network or tier 2 care has to be modelled.
- A source settles how a copay and coinsurance combine.
