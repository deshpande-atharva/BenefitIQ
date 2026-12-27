# ADR-0010: Independent AI and cloud work through ports

Status: Proposed, 2026-12-26

## Context

AI assistance needs long-running, resumable work. Cloud deployment brings queues and workers. If either required the other, a delay in one would block both.

## Options

1. Build the cloud platform first and run agents on it.
2. Build agents first and move them later.
3. Define small ports so that each can be built and tested alone.

## Decision

Option 3, with three ports: `AgentRunExecutor`, `QueuePort` and `ModelClient`. The first executor runs in process with checkpoints in PostgreSQL. The first queue adapter uses PostgreSQL. Each port gets a shared contract test that every adapter must pass. Ports are written together with their first adapter, not before.

## Consequences

- Either track can ship, or be dropped, without the other.
- Contract tests keep adapters interchangeable.
- The in-process executor is limited to one process.

## Revisit when

- A port has had only one adapter for a long time and adds nothing.
- An adapter needs semantics that the port cannot express.
