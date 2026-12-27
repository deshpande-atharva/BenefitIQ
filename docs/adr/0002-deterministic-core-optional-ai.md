# ADR-0002: Deterministic core with an optional AI layer

Status: Accepted, 2026-12-26

## Context

Users will act on premiums, subsidies and eligibility. Language models produce variable output and can state wrong numbers confidently. They can still help people understand policy documents.

## Options

1. Let a model calculate or decide, with checks afterwards.
2. Keep all calculations and decisions deterministic, and allow AI to explain and cite.
3. Use no AI.

## Decision

Option 2. AI never calculates authoritative money, determines final eligibility, modifies policies or submits anything. Rules and reconciliation code never import the AI package. The core product works with AI disabled.

## Consequences

- Results are reproducible and testable without a model.
- An AI outage or cost limit does not stop the core product.
- The assistant must abstain in cases where a freer design would guess.

## Revisit when

- Evaluation shows that the AI layer does not help users enough to justify its cost.

The boundary on money, eligibility and submission is not expected to change.
