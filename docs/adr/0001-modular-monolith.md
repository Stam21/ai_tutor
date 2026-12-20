# ADR-0001: Modular monolith API

Status: Accepted

## Context

One small team must ship fast, but domains (content, practice, games, marketplace) may need to scale or split later.

## Decision

A single NestJS API split into modules (identity, curriculum, content, practice, progress, games, community, marketplace, notifications). Modules talk only through public service interfaces or domain events and never read another module's tables. Each module gets its own Postgres schema.

## Consequences

- Simple deploys and local dev; no distributed-systems cost at launch.
- Boundaries are enforced by convention and review, so they can erode.
- Any module can later move to its own service and database (e.g. practice, games at national scale).
