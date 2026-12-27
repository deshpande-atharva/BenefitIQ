# ADR-0006: Kysely and SQL migrations instead of an ORM

Status: Accepted, 2026-12-26

## Context

The design relies on PostgreSQL features: roles, grants, forced RLS, partial unique indexes and transaction-local settings. These must be visible and reviewable.

## Options

1. An ORM with generated migrations.
2. Raw SQL strings through `pg`.
3. Kysely for typed queries, with hand-written SQL migrations run by its migrator.

## Decision

Option 3. Migration files are plain SQL in `packages/database/migrations`, ordered by a numeric prefix and append-only. They run as `benefitiq_owner`. There are no down migrations; a mistake is corrected by a new migration.

## Consequences

- Grants and policies sit next to the tables they protect.
- Queries are type-checked against hand-maintained table types, which can drift. Integration tests against real PostgreSQL limit that risk.
- All pending migrations run in one transaction, so statements such as `CREATE INDEX CONCURRENTLY` need separate handling.

## Revisit when

- Table types drift often enough to justify generating them from the database.
- A migration must run outside a transaction.
