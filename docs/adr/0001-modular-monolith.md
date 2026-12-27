# ADR-0001: Modular monolith with web, API and a later worker

Status: Accepted, 2026-12-26

## Context

The product needs server-rendered pages, a system-of-record API and, later, background processing. One small team maintains it. The rules engine must run in the browser and on the server with identical results.

## Options

1. A single Next.js application that also owns the database.
2. A modular monolith: separate web and API deployables, shared packages, one database, and a worker when asynchronous work arrives.
3. Microservices per domain.

## Decision

Option 2, in a pnpm workspace. `apps/web` reaches data only through the API's GraphQL contract. dependency-cruiser enforces module boundaries. `apps/worker` is not created until there is work for it.

## Consequences

- Money and coverage-record changes stay in one database transaction.
- Shared packages avoid duplicate rules.
- There are two processes to run locally, and the boundaries depend on lint rules rather than on a network.

## Revisit when

- A module needs independent scaling or a separate security boundary.
- Separate teams own separate domains.
