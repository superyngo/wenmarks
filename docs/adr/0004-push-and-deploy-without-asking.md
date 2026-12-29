# 0004 — Push and deploy without asking

Date: 2026-12-25
Status: Accepted

## Context

On 2026-12-21 the owner asked that every finished task end with a push and a deploy, so it can be
tested by hand. `repo-guides conduct.approve-change` (MUST) lets no exception cover a push, and
`docs.authorization-list` allows only kinds inside the repo and undone by git.
`docs.deviation-adr` asks for this record.

## Decision

At the end of every finished task the agent runs `git push origin main; scripts/deploy` without
asking, then checks the served `app.js` hash and that `/` returns 200. The authorization is listed
in [AGENTS.md](../../AGENTS.md) under `## Authorized without asking`.

It covers nothing else: no other push, remote connection, deletion or secret.

## Consequences

- A push is not undone by git, and a deploy changes what is served; a fault is corrected
  by a later commit and deploy. `scripts/deploy` keeps old releases.
- `scripts/deploy` runs both check suites first and refuses an unclean tree.
