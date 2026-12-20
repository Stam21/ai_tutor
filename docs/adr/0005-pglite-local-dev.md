# ADR-0005: Embedded PGlite for local development

Status: Accepted

## Context

New contributors should run the API without installing or configuring Postgres.

## Decision

When DATABASE_URL is unset, the API uses embedded PGlite with Drizzle; when set, it uses real PostgreSQL.

## Consequences

- Zero-setup dev and tests.
- PGlite is not identical to production Postgres (extensions, concurrency); production-sensitive changes must also be checked against real Postgres.
