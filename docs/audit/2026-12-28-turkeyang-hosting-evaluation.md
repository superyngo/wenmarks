# Hosting the client at turkeyang.net

Asked by the owner 2026-12-28. Evaluation only; nothing was changed or deployed.

## Answer

Feasible with small changes, because the client is already static files that talk to
api.raindrop.io from the browser. It contradicts
[ADR 0003](../adr/0003-own-use-only.md) decision 1 (private access only), so
it needs the owner's decision and a new ADR first.

## Checked 2026-12-28

| Item | Result |
|---|---|
| Raindrop CORS | Preflight from `Origin: https://wenmarks.turkeyang.net` for GET, PUT and DELETE: 204, origin echoed, `Authorization` allowed |
| Page policy | `connect-src` already names `https://api.raindrop.io`; all addresses in the page are relative |
| Size | 3.2 MB in 9 files |
| Address | `wenmarks.turkeyang.net` has no DNS record |
| Bookmarks and token in the build | None by design: both live only in the browser of each origin. `scripts/deploy` runs the token check over each release |
| Personal strings in the build | The wasm holds the build path `~/` 45 times |
| How tagy and confy do it | Assets-only Worker; Cloudflare builds at each push to `main` with `web/cf-build.sh`, then `npx wrangler deploy` |

## What changes

- **Good:** every device reaches it with no machine of the owner's running.
- **Each browser starts again:** a new origin has no token and no cache, so the token is pasted once and
  the first pull runs once per browser. The iPhone's Home Screen app is added again.
- **New trust in Cloudflare:** whoever can deploy to that Worker can serve a script that reads the token.
  Today that takes access to the owner's own machine.
- **Raindrop's terms:** [ADR 0001](../adr/0001-raindrop-first-pluggable-backend.md) decision 4 keeps the client
  personal. A public address without a login is readable by anyone, though empty without a token.
- **The repo stays private.** Its history holds the code of D126.

## Choices

**Who can open it**

- A. Public address, as tagy, with `X-Robots-Tag: noindex`. Others see only the token screen.
- B. Cloudflare Access in front, owner only. Closest to ADR 0003. Logins expire, and the manifest and the
  iPhone Home Screen app have to be tested with it.

**How it is published**

- A. `scripts/deploy` also uploads the build it tested. Keeps the gate: `check-core` and the browser tests
  in Chrome and WebKit pass before anything is served. Needs a path remap for the wasm and a Cloudflare
  login on the deploying machine.
- B. Cloudflare builds at each push, as tagy and confy. Needs a `cf-build.sh`, and Cloudflare's access to this
  private repo. The WebKit tests need macOS, so they cannot run there, and
  [ADR 0004](../adr/0004-push-and-deploy-without-asking.md) pushes before `scripts/deploy` tests: the order has
  to be turned around.

Suggested: A and A. The client writes to the owner's real bookmarks, so the tested build should be the
served one.

## Decided by the owner, 2026-12-28

1. Decision 1 of ADR 0003 is to be replaced: the client gets a public address.
2. Public as tagy, not indexed (choice A).
3. Published by `scripts/deploy` after its checks (choice A).

## Plan (waits for approval)

1. ADR 0005 supersedes decision 1 of ADR 0003 only, and extends the authorization of ADR 0004: each
   `scripts/deploy` then also publishes to the public address.
2. `web/build.ts` writes `dist/_headers`: the page's policy plus `frame-ancestors 'none'`, `nosniff`,
   `no-referrer`, `noindex`, and `no-transform` for the page, so Cloudflare adds no script (tagy O56).
   `web/serve.ts` sends the same headers, so the browser tests run under them.
3. `scripts/build-web` and `scripts/check-core` remap the home path out of the wasm.
4. `wrangler.toml`: assets only, `workers_dev = false`, custom domain `wenmarks.turkeyang.net`.
5. `scripts/deploy`: uploads that same release folder with a
   pinned wrangler, then compares the files served at the public address with it.
6. Docs: AGENTS, CONTEXT, spec section 2, `core.md`, `scripts/README.md`, CHANGELOG.
7. Push and first deploy, which creates the Worker, its DNS record and certificate; then the owner tries
   it.
