<!-- repo-guides template instructions v10 @5.13.0 -->
# AGENTS

Start at [CONTEXT.md](CONTEXT.md). Guide: repo-guides 5.13.0, Profile: dev.
Follow the conduct of that profile (`repo-guides` skill, references/profiles/dev.md).
User-level instructions win a contradiction with this file, except for `conduct.no-destroy`,
`conduct.no-secrets`, `conduct.backup-outside-git`, `ops.remote-gate`,
`work.send-gate`, `work.data-boundary`, `work.classify-first`, `work.approved-software`, and `work.endpoint-safe`: there the stricter applies.

## Pinned MUST rules

- `conduct.record-now` — write findings, decisions, follow-ups to their file in the same turn.
- `conduct.align-done` — state facts, unknowns, what done looks like and how it is checked; confirm understanding before execution (pure questions exempt; the pace `direct` skips it, `run` asks it once at the start).
- `conduct.approve-change` — every change waits for explicit approval, except records `conduct.record-now` requires, kinds listed under `## Authorized without asking`, and in-repo changes git undoes under a current pace the owner set (`conduct.pace`; never a deletion, a secret, a tag, or a release); an approved plan covers only its listed steps.
- `conduct.scratch-not-evidence` — committed docs never cite gitignored scratch (with `VCS: none`, no doc outside `docs/tmp/` cites `docs/tmp/`).
- `conduct.no-destroy` — no permanent deletion unless the owner names it; trash or archive.
- `conduct.verify-real` — claim done only after checking the real result, not an exit code.
- `conduct.no-secrets` — no secret written or printed; never guess one; ask the owner.
- `conduct.backup-outside-git` — back up anything git does not track before changing it.
- `conduct.task-commit` — each task ends with its changelog entry, docs, and one commit before the next (with `VCS: none`, the changelog entry and a task snapshot).
- `conduct.service-inbox` — if the repo has or reads a service inbox, triage it at session start, before other work.
- `dev.plan-before-code` — before writing code, present the plan (files, approach, checks) and wait for approval, unless a pace the owner set lifts the wait (`conduct.pace`).
- `dev.bugfix-report` — a bug fix starts with diagnosis and a report (symptom, layer, hypothesis, evidence, planned fix, verification); the report ends the turn, with no further investigation or code, and waits for approval; no fix is exempt, however obvious or small; only the pace `run` lifts the wait, with the report written down first (`conduct.pace`).

## This repo

- Scope: development and maintenance of the web client only. Collecting data, syncing other services and running machines are done in other repos (host index below); record nothing about them here.
- Host or cross-repo facts this repo lacks: `~/.config/repo-guides/index.md`, if it exists (`docs.host-index`).
- Personal bookmark manager: a local-first web client with path tags in tree and flat views, on a pluggable backend; Raindrop.io first ([ADR 0001](docs/adr/0001-raindrop-first-pluggable-backend.md)).
- The tag model follows the `taganize-design` skill; backend limits live in [docs/reference/backends/](docs/reference/backends/raindrop.md).
- Secrets: values live only in `secrets/` (gitignored); before loading, checking or committing near one, read [secrets.md](docs/reference/secrets.md) (`conduct.no-secrets`).
- UI: a mode, scope or setting changes only when the owner switches it, never as a side effect of another action; offer a button instead (owner 2026-12-29).
- Docs are in English; the owner is replied to in Traditional Chinese (Taiwan).

## Authorized without asking

Deviates from `conduct.approve-change` and `docs.authorization-list` for the push and deploy only ([ADR 0004](docs/adr/0004-push-and-deploy-without-asking.md), [ADR 0005](docs/adr/0005-public-address-on-cloudflare.md), [ADR 0006](docs/adr/0006-public-address-only-with-cf.md)).

- Push and deploy (`git push origin main; scripts/deploy`) at the end of every finished task, so the owner can test it by hand (owner 2026-12-21). The deploy publishes to `https://wenmarks.turkeyang.net`, the only address (owner 2026-12-28). Check the served `app.js` hash and that `/` returns 200.
