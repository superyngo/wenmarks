# 0005 — A public address on Cloudflare

Date: 2026-12-28
Status: Accepted; decision 4 and part of 2 superseded by [ADR 0006](0006-public-address-only-with-cf.md)

Supersedes decision 1 of [ADR 0003](0003-own-use-only.md); its decisions 2 to 5
stand. Extends the authorization of [ADR 0004](0004-push-and-deploy-without-asking.md).

## Context

Reaching the client privately needed a machine of the owner's running for every device. The client is
static files that call Raindrop from the browser. Facts and choices:
[the evaluation](../audit/2026-12-28-turkeyang-hosting-evaluation.md).

## Decision

The owner decided, 2026-12-28:

1. The client is also served at `https://wenmarks.turkeyang.net`, an assets-only Cloudflare Worker, open
   to anyone and not indexed. It is still for the owner's own use, and the repo stays private.
2. `scripts/deploy` publishes it: the release that passed the checks.
   Cloudflare builds nothing, because the WebKit tests need macOS and the client writes to real
   bookmarks.
3. The authorization of ADR 0004 covers this publishing, as part of `scripts/deploy`.
4. The private addresses stay.

## Consequences

- The bundle is public: no bookmark, token or local path may be in it. `scripts/deploy` checks the last two.
- Whoever can deploy to the Worker can serve a script that reads the token in the browser.
- The new origin has its own token and cache in each browser.
- If the upload fails, the public address stays one release behind until `scripts/deploy` runs again.
- The step back is `npx wrangler rollback`, or a later deploy.
