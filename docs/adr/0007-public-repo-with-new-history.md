# 0007 — The repo is public, with a new history

Date: 2026-12-29
Status: Accepted

Supersedes decision 2 of [ADR 0003](0003-own-use-only.md), the private repo in
decision 1 of [ADR 0005](0005-public-address-on-cloudflare.md) and decision 3 of
[ADR 0006](0006-public-address-only-with-cf.md); the rest of each stands.

## Context

The address is public already. The old history holds code taken from a repo with no license, so it
cannot be published ([evaluation](../audit/2026-12-28-public-repo-evaluation.md)).

## Decision

The owner decided, 2026-12-29:

1. `superyngo/wenmarks` is public and starts from one commit of the files of that day.
2. The old repo is kept, private and archived, as `superyngo/wenmarks-archive`.
3. The license is MIT. The documents name no other private repo and no detail of the owner's machines or
   former local hosting. This repo holds the web client's development and maintenance only.
4. A gitleaks check runs before every push; [PRIVACY.md](../../PRIVACY.md) says what the app keeps
   and sends.

## Consequences

- Commit ids named in documents written before 2026-12-29 are in the archive, not in this repo.
- Every push is public at once, and agents push without asking
  ([ADR 0004](0004-push-and-deploy-without-asking.md)). gitleaks finds known secret formats only, so
  private facts in documents still need care.
