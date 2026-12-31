<!-- repo-guides template context v5 @5.13.0 -->
# CONTEXT

Entry point for all documentation. Root files (`README.md`, `CHANGELOG.md`, `LICENSE`, `PRIVACY.md`) stay
at the root; everything else lives under `docs/`.

Guide: repo-guides 5.13.0
Profile: dev
VCS: git

| Folder | Holds | Canonical? | Lifecycle |
|---|---|---|---|
| `docs/reference/` | Glossary and one contract per subsystem or surface | Yes | Living canonical |
| `docs/spec/` | Design written before implementation | No, historical | Working record |
| `docs/plan/` | Task-by-task plans derived from a spec | No, historical | Working record |
| `docs/debug/` | Investigation handoffs with repro scripts | No, historical | Working record |
| `docs/audit/` | Sweeps and verification runs | No, historical | Working record |
| `docs/adr/` | Decisions expensive to reverse, never edited, only superseded. | No, historical | Decision |
| `docs/memo/` | The human's notes; not canonical, agents write only on request. | No | Human-owned |
| `docs/note/` | Topic knowledge true beyond this repo; each note ends with `## Cases`. | Yes | Living canonical |
| `docs/plan/BACKLOG.md` | The one open-work tracker | No, live state | Living tracker |
| `docs/tmp/` | Scratch; `<agent>-scratch/` gitignored (git); `snapshots/` task snapshots | No | Scratch |
| `crates/` | Rust workspace: `wenmarks-core` (headless core, fixtures in `tests/fixtures/`), `wenmarks-ffi` (wasm surface); stack in [ADR 0002](docs/adr/0002-core-stack.md); check with `scripts/check-core` | Yes, for behaviour | Living canonical |
| `web/` | Web host (TypeScript, Bun, esbuild, Tailwind): `src/` (`types.ts` mirrors the core's serde types; `http.ts` is the only reader of the token; `synclog.ts` the phone's sync record; `limiter`, `idb`, `strings`, `failed.ts` for a start that fails, `ui/` components copied from `design/`), `smoke/` the Bun smoke test of the built wasm and `fake-raindrop.js`, an in-page fake Raindrop, `browser/` the browser tests over it (`harness.ts` holds every `Bun.WebView` call), run by `scripts/check-web`; `pkg/`, `dist/`, `node_modules/` are build output (gitignored) | Yes, for the host | Living canonical |
| [`scripts/`](scripts/README.md) | Reusable tools, each with a header | Yes, for what it runs | Living canonical |
| `cloudflare.config.ts` | The Cloudflare Worker of `https://wenmarks.turkeyang.net`, the only address, uploaded by `scripts/deploy` ([ADR 0006](docs/adr/0006-public-address-only-with-cf.md)) | Yes, for the public address | Living canonical |
| `secrets/` | Owner-written secret env files, gitignored; rules in [secrets.md](docs/reference/secrets.md) | No | Outside git |
| `design/` | `ui-design` system: `system/` TSX + Tailwind source (tokens, components, pages), `pages/` build output (gitignored); `deno task build`, `deno task shot` | Yes, for how screens look | Living canonical |

## Skills

Read the matching skill's `SKILL.md` when what the owner says matches a row.

### Repo skills

| Skill | Owner says (examples) | Runs on its own when |
|---|---|---|

### Development skills

Agent-level skills this project follows. Not loaded during planning; read each `SKILL.md` once
development work starts (spec, design, code).

| Skill | Checked against | Date | Covers here |
|---|---|---|---|
| `rust-crossplatform-app` | 1.3.0 | 2026-12-26 | Workspace layout, headless core, stack choice, per-platform hosts, packaging |
| `taganize-design` | 4.0.0 | 2026-12-31 | Plain and path tags, tree and flat views, queries, tag operations, performance |
| `ui-design` | markers | — | Design system and page mock-ups before app UI code; handoff to app code |
| `wens-dev-principles` | 2.6.0 | 2026-12-26 | `sync` rules only: the local copy and its sync with the backend |

### Installed skills

| Skill | Source (repo, path, pinned ref) | Installed | License | Requires |
|---|---|---|---|---|

## Reading order

1. [`docs/reference/glossary.md`](docs/reference/glossary.md)
2. [`docs/reference/README.md`](docs/reference/README.md)
3. [`docs/adr/README.md`](docs/adr/README.md)
4. `CHANGELOG.md`: the three most recent `### YYYY-MM-DD` days, then
   [`docs/plan/BACKLOG.md`](docs/plan/BACKLOG.md) above `## Done`
