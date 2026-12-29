# ADR-0005: Schema-first GraphQL

Status: Accepted, 2026-12-28. Proposed 2026-12-26.

## Context

Comparison pages read nested plan, rate and benefit data in different shapes. The contract between web and API should be reviewable on its own.

## Options

1. REST with OpenAPI.
2. tRPC, sharing TypeScript types directly.
3. Code-first GraphQL.
4. Schema-first GraphQL with generated types.

## Decision

Option 4, using GraphQL Yoga. The SDL files in `apps/api/schema` are the contract.

- **Types.** GraphQL Code Generator writes the resolver types of the API and the operation types of the web app. The files are committed, and `pnpm lint` fails when they are out of date.
- **Trusted operations.** The generator also lists the web app's operations by the SHA-256 of their text. Outside development the API runs only those. The web app sends the hash and never the text. This uses Yoga's persisted-operations plugin with a fixed list; a client cannot register an operation.
- **Batching.** Loaders are created for each request and hold the rows of one principal. The policy, the workforce and the plan data are each read once per request. Tests fix the number of queries of every operation.
- **Limits.** Text that is not on the list, which only development accepts, has a tight limit on depth and cost. Listed operations have a wider one, because the safe-harbor table selects every stamp of every cell.

Introspection and GraphiQL are available only in development. Disabling introspection reduces exposure but is not an access control.

## Consequences

- Schema changes are visible in review.
- Types need a generation step.
- The API and the web app must be deployed with the same list. A new web operation needs the new list first.
- The generator is a development tool with many dependencies. It runs on no server.

## Revisit when

- Generated types and SDL become a recurring source of friction.
- External clients need a public API.
