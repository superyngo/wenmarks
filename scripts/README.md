# Scripts

Reusable tools (`docs.tools`). Each opens with a header: purpose, usage, what it
writes, callers. A tool run from outside the repo lists its caller here; callers use the
absolute path.

| Tool | Purpose | Called by |
|---|---|---|
| [deploy](deploy) | From a clean commit only: runs `check-core` and `check-web`, copies the tested client into `~/.local/share/wenmarks/releases/<UTC time>-<describe>/public/`, runs the leak check over it, uploads it to `https://wenmarks.turkeyang.net` with `cf` and compares what is served | The owner or an agent, after a change to ship |
| [hooks/pre-push](hooks/pre-push) | Stops a push on a gitleaks finding or a missing gitleaks; enable once per clone: `git config core.hooksPath scripts/hooks` | git |
| [check-core](check-core) | The one check for `wenmarks-core`: rustfmt, clippy, workspace tests (with the taganize replay), the wasm32 build check, the wasm bundle and the Bun smoke test on it | `scripts/deploy`; before each M1 commit; BACKLOG M1 acceptance |
| [check-web](check-web) | The browser tests (`web/browser/`): builds the client, then drives it in headless Chrome and WebKit over the fake Raindrop; a folder as argument tests that build instead | `scripts/deploy`; before each commit that touches `web/` or what it shows |
| [build-web](build-web) | Builds the web client into `web/dist`: wasm bundle, type check, `web/build.ts` (script, stylesheet from the design tokens, `index.html` with the build stamp, wasm) | `scripts/check-web`; by hand while developing |
| [check-no-token.py](check-no-token.py) | Counts the Raindrop token in the staged diff and given paths; prints only the count, exit 1 if above 0 | Before committing fixtures or build output ([secrets.md](../docs/reference/secrets.md)) |
| [slash-tags.py](slash-tags.py) | Puts `/` before every stored path tag (D146). Reads only without `--execute`; `--selftest` runs on a fake account; copies the account to a gitignored file before it writes; `--restore` puts a copy back | [Plan of D146](../docs/plan/2026-12-31-plain-and-path-tags.md), steps 2 and 6 |
| [raindrop-probe.py](raindrop-probe.py) | Live probe of the Raindrop API: `read` (read-only aggregates), `write` (prints the call list), `write --execute` (guarded probe in the `wenmarks-probe/` namespace, cleans up to the trash), `record LOG...` (test fixtures from call logs, no network) | MVP plan M0 |
