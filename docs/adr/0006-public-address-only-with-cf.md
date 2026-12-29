# 0006 — The public address only, deployed with `cf`

Date: 2026-12-28
Status: Accepted

Supersedes decision 4 of [ADR 0005](0005-public-address-on-cloudflare.md); the rest stands.

## Context

With the public address live, the private service served the same files a second time, each address
with its own token and cache. The owner finds `cf` simpler than wrangler.

## Decision

The owner decided, 2026-12-28:

1. `https://wenmarks.turkeyang.net` is the only address. The private service is taken down.
2. `scripts/deploy` uploads the tested release with `cf` and `cloudflare.config.ts`, not wrangler.
3. The repo stays private ([evaluation](../audit/2026-12-28-public-repo-evaluation.md)).

## Consequences

- The client needs the internet and Cloudflare; syncing needed the internet already.
- Each browser starts again at the new address: token, first pull, Home Screen icon.
- `cf` is the version installed on the deploying machine, not pinned; `scripts/deploy` prints it.
- `web/serve.ts` stays, for trying a build by hand.
- The step back is a deploy of an earlier commit, or `cf deploy` of an earlier folder in
  `~/.local/share/wenmarks/releases/`.
