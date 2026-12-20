# ADR-0003: Colyseus for real-time games

Status: Accepted

## Context

Quiz battles and escape rooms need authoritative room state, matchmaking and reconnection over WebSockets.

## Decision

Run Colyseus (Node) as a separate game server, scaled horizontally with Redis presence. Live state is ephemeral; final results are written to Postgres via the games module.

## Consequences

- Built-in matchmaking and reconnection save custom work.
- Stateful per room: players must be routed to the owning process, and Redis is required.
- A second deployable alongside the API.
