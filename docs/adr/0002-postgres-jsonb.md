# ADR-0002: PostgreSQL with JSONB for exercises

Status: Accepted

## Context

Users, payments, curriculum and attempts need relational integrity. Exercise bodies vary in shape (types, steps, answer specs).

## Decision

PostgreSQL is the primary store. Relational metadata plus JSONB columns (body, solution, answer_spec) on versioned exercise rows. A shared Zod schema validates bodies on write. No document DB.

## Consequences

- Integrity across curriculum, authors, purchases and attempts.
- Schema flexibility only where needed; JSONB content is not enforced by the DB, so validation lives in the app.
- Read replicas and monthly partitioning of attempts cover scale.
