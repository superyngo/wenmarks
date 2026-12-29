# 0003 — Own use only

Date: 2026-12-22
Status: Accepted; decision 1 superseded by [ADR 0005](0005-public-address-on-cloudflare.md)

## Context

[ADR 0001](0001-raindrop-first-pluggable-backend.md) decision 4 made the client personal. A public
release and a browser add-on were still being watched in the BACKLOG, and an agent CLI and offline
start were listed as later work.

## Decision

The owner decided, 2026-12-22:

1. The project is for the owner's own use, reached privately only.
2. No public release.
3. No browser add-on; the client stays a served website.
4. No agent CLI.
5. No offline start (service worker).

## Consequences

- No OAuth server, public HTTPS hosting or negotiation of Raindrop's API terms is planned.
- The limits of a served site stay: each access path is its own origin with its own token and
  cache, and the serving machine must be on and reachable.
- The `agent.*` rules of `taganize-design` are not implemented. This is the recorded reason for
  the SHOULD rules `agent.small-calls` and `agent.descriptions`; `agent.path-strings` does not
  apply without agent calls.
