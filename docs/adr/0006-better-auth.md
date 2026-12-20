# ADR-0006: Better Auth for authentication

Status: Accepted

## Context

We need sessions, Google/Apple OAuth and full control over minors and parental-consent flows, without per-user fees.

## Decision

Use Better Auth (TypeScript library) inside the identity module. Revisit Keycloak only if schools later require SSO.

## Consequences

- Full control of consent flows and no per-user cost.
- We own security upkeep of the auth integration.
- Migrating to Keycloak later would need a user and session migration.
