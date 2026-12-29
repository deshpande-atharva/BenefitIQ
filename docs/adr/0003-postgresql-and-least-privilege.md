# ADR-0003: PostgreSQL 18.7 with narrow roles and forced RLS

Status: Accepted, 2026-12-28 (proposed 2026-12-26). [ADR-0016](0016-tenancy-and-privacy-boundary.md) describes the row policies.

## Context

The system needs transactional integrity, constraints for coverage and reimbursement rules, and tenant isolation that survives an application bug. Local development should match the planned Amazon RDS deployment.

## Options

- **Version:** PostgreSQL 18.7, or the newer major version 19.
- **Isolation:** application filters only, a schema or database per tenant, or shared tables with forced RLS.
- **Grants:** default privileges for the runtime role, or explicit grants in each migration.

## Decision

- Use `postgres:18.7`. It is the current 18 minor release, and the [Amazon RDS release notes](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-versions.html) list 18.7 as available. PostgreSQL 19 appears there only as a preview.
- `benefitiq_owner` runs migrations and owns schema `app`. `benefitiq_app` is the runtime role: it owns nothing, cannot create objects and cannot bypass RLS.
- There are no default privileges. The migration that creates a table grants access to it.
- Tenant tables use forced RLS with a transaction-local tenant setting derived from authenticated server-side identity.

Image digest when pinned: `sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc`.

## Consequences

- A forgotten grant causes a visible failure instead of silent access.
- Forced RLS also applies to the owner, so data migrations on tenant tables will need a deliberate approach.
- Connection pooling is safe only if tenant context never outlives its transaction.

## Revisit when

- RDS makes a newer minor version available, or supports PostgreSQL 19 in general availability.
- Measurements show RLS policies are a bottleneck.
