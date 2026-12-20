# ADR-0004: ClickHouse for analytics

Status: Accepted

## Context

Attempt, hint and battle events grow to billions of rows; Postgres should not serve heavy aggregations.

## Decision

Events flow from an outbox table to ClickHouse (via a worker, later Redpanda). Postgres keeps the hot 12 months of attempts; ClickHouse holds all history and serves analytics. Analytics use pseudonymous IDs only.

## Consequences

- Sub-second aggregations and cheap storage.
- Another system to operate (ClickHouse Cloud) and eventual consistency with Postgres.
- GDPR erasure must also delete a user's raw events in ClickHouse.
