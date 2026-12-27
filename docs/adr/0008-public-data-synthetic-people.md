# ADR-0008: Public plan data and synthetic people

Status: Accepted, 2026-12-26

## Context

Realistic plan comparison needs real plan data. Realistic household scenarios suggest health information, which would create serious privacy obligations and risk.

## Options

1. Collect real household and health details from users.
2. Use real public plan data with synthetic households, employers and utilization scenarios.
3. Make everything synthetic, including plans.

## Decision

Option 2. Real medical information is never solicited or stored, and never sent to a model API. The product enrolls no one and sends nothing to an Exchange or insurer, and the interface says so. Source terms are tracked in [Data sources](../DATA_SOURCES.md).

## Consequences

- The project can be shown publicly without exposing anyone.
- Results cannot be validated against real claims.
- The interface must discourage users from typing real information, and forms must avoid free-text health fields.

## Revisit when

- The project is considered for use by real people. That would need legal, privacy and security review first.
