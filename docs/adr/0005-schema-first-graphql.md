# ADR-0005: Schema-first GraphQL

Status: Proposed, 2026-12-26. Yoga and the SDL file are in use. Code generation, DataLoader and persisted operations are not.

## Context

Comparison pages read nested plan, rate and benefit data in different shapes. The contract between web and API should be reviewable on its own.

## Options

1. REST with OpenAPI.
2. tRPC, sharing TypeScript types directly.
3. Code-first GraphQL.
4. Schema-first GraphQL with generated types.

## Decision

Option 4, using GraphQL Yoga. The SDL file is the contract. GraphQL Code Generator will produce resolver and client types when the first domain types arrive. DataLoader will batch per-request reads, and production will accept only persisted operations.

Introspection and GraphiQL are available only in development. Disabling introspection reduces exposure but is not an access control.

## Consequences

- Schema changes are visible in review.
- Types need a generation step.
- Query cost needs explicit limits until persisted operations are in place.

## Revisit when

- Generated types and SDL become a recurring source of friction.
- External clients need a public API.
