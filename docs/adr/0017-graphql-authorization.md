# ADR-0017: Access rules declared in the GraphQL schema

Status: Accepted, 2026-12-28

## Context

Every operation needs an access rule, and a forgotten rule must not leave an operation open. Reviewers should see the rule next to the operation.

## Options

1. Checks inside each resolver.
2. A wrapper function around each resolver.
3. A schema directive that one function enforces.
4. A rule library with a separate permission map.

## Decision

Option 3. `@access` states who may use an operation: `PUBLIC`, `AUTHENTICATED`, `TENANT` with roles, `SELF`, or `PLATFORM` with platform roles. `enforceAccess` reads it for every field of `Query`, `Mutation` and `Subscription`, puts the check in front of the resolver, and throws when a rule is missing or incomplete. The API then does not start. A test also lists every operation with its rule, so a change is visible in review.

- Rules apply to operations. What an operation may return is limited by its type and by the row policies: `Employee` has no private fields, and only `me` returns `PrivateRecord`.
- An id is opaque, names one type and grants nothing. An id of another tenant, a made-up id and an id of another type all answer null, so an answer does not reveal whether a record exists.
- A query may be 6 levels deep and cost 1,500. Each field costs 1, multiplied by 10 for each list above it. Aliases count each time. Every field of every employee, the largest useful query today, costs 1,411.
- Request bodies are limited to 64 KiB, batches are refused, and introspection works in development only.
- GraphQL Yoga's own request id is turned off. It would repeat an id sent by the client in the response, while the log and audit trail hold the server's id.

## Consequences

- Nested fields that need their own rule must be moved to an operation, or the mechanism extended.
- The limits do not replace rate limiting, which does not exist yet.
- The check for depth and cost runs after parsing. The body limit bounds the parser's work.

## Revisit when

- A type needs different fields for different roles.
- Persisted operations from [ADR-0005](0005-schema-first-graphql.md) arrive and make cost limits less important.
