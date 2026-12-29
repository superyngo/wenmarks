# 2026-12-26 Check against newer skill versions
Status: Resolved (2026-12-26)
Summary: Two newer skill versions checked; one gap, the desktop status line without a percentage (D125).

wenmarks at `5c808c1` against what changed in two skills since the versions in [CONTEXT.md](../../CONTEXT.md)
(`repo-guides docs.skill-baseline`). Read-only: no code was changed. One gap,
[D125](../plan/BACKLOG.md); the check itself is D124.

## `rust-crossplatform-app` 1.1.1 → 1.3.0

| Change | Here |
|---|---|
| Web: a service worker stores redirected pages as plain copies | Does not apply: no service worker (ADR 0003) |
| TUI: a short pty test of the built binary | Does not apply: no terminal host |
| Windows files and scripts; driving PowerShell and `cmd` | Does not apply |
| Tauri: dot-paths, the predefined Quit | Does not apply: no Tauri host |
| VS Code edits and publishing; MSIX and the Microsoft Store | Does not apply |

## `wens-dev-principles` 2.2.0 → 2.6.0, `sync` only

| Principle | Here |
|---|---|
| `sync.recheck-after-wait` | Met: `Job::reread` after a 429, a lost connection or a request held over `HELD_MS` (2 s, in [core.md](../reference/core.md)); D113 tests |
| `sync.local-write-fails` | Met: `cacheWrites` keeps the failed write and its order; `Delta::at_start` reads the Tag catalog by id; D120 tests |
| `sync.bounded-reads` | Met: a delta or a full pass goes on from its page, a delta stops an hour before the last one, a page out of order does not end it, and core.md says what falls outside; D122 tests |
| `sync.deadline`, the app's own | Met: `giveUpLate` compares the wall clock on the tick and on focus, frees the queue, then aborts, after `LATE_MS` (1 s); D123 tests |
| `sync.failure-per-source` | Does not apply: one backend |
| `sync.status-visible` | Met on the phone. On the desktop the status line shows no percentage during a full comparison: D125 |

## How it was checked

- The skills' changelogs, and `git diff` of their files between the versions.
- Reading `sync.rs`, `session.rs`, `main.tsx`, `idb.ts`, `limiter.ts`, `render.tsx` and `phone.tsx`.
- `cargo test -p wenmarks-core`: 133 pass, 1 ignored. `scripts/check-web` on a fresh build, the tests of D87, D97,
  D107, D110, D113, D120, D122 and D123: 36 pass, over the fake Raindrop.

Not covered: the other domains of `wens-dev-principles` (`ui`, `debug`, `files`), the real account, and an iPhone. D125 was
found by reading the code, not seen on screen.
