# 2026-12-22 Code audit

Read-only audit of the whole repo at `3e5eab6`: architecture, quality, security, performance, tests
and maintainability. Nothing was changed. The findings are tracked in the
[BACKLOG](../plan/BACKLOG.md) as D82–D102, with evidence and acceptance; this file records the run,
the ranking and what was found sound.

## Result

Judged 7 out of 10: a well-separated and well-tested core and no security hole found, but several
sequences write or keep wrong data. No critical finding, 5 P1, 10 P2, 6 P3.

First: D82 (an edit erases a field changed elsewhere), D86 (a cancelled drag moves a tag later),
D83 (wrong tags after some merges).

## How it was checked

| Check | Result |
|---|---|
| Core findings | Reproduced through the public `Session` on a copy of the core's `fake.rs`, run twice (by the reviewer and again after reading the code). Not run against the real Raindrop |
| Web findings | Reproduced by the reviewer in headless Chrome on the built client over `web/smoke/fake-raindrop.js`; the code for D82, D86 and D87 was read again, the browser runs were not repeated |
| `cargo audit`, `bun audit` | 0 advisories over 78 crates and 53 packages |
| Core coverage (`cargo llvm-cov`) | 91.1% of lines; `strings.rs` 53%, `wenmarks-ffi` 0% natively (the Bun smoke test runs it) |
| Clippy complexity lints | 9 functions over 100 lines; the longest are `ops.rs:745` (363), `strings.rs:1015` (268), `session.rs:859` (242) and `health.rs:140` (236) |
| Size | About 15,000 lines of Rust, tests included, and 8,200 of TypeScript; `main.tsx` is 2,690 lines |
| History | No secret file was ever committed; `secrets/raindrop.env` is mode 600 and ignored |

Not covered: Safari, Firefox, a real iPhone, the real account, and `design/` beyond its use by the
build.

## Found sound

- Undo, redo and retry: about 16,900 random operations, half with injected failures, gave no
  mismatch once the operations behind D83 were left out.
- No panic reachable from the host was found in the core.
- Escaping: hostile titles, notes, tags and collection names ran no script; links go through
  `safeLink`.
- Dispatches over 10,000 bookmarks take about 15 ms or less, and the list draws only the rows in
  view.
- `types.ts` matches the Rust types that were compared.
- `serve.ts` refuses traversal, malformed paths and other methods.

## Structure, no task opened

`main.tsx` keeps one `ui` object that clicks, keys, drags, menus and timers all change, and the
add form, dialog text and menu actions exist once for the desktop and once for the phone. D86, D92
and D93 come from this. Split the effect loop, the drag and the dialogs into modules when fixing
those; a rewrite is not worth it.

## Order proposed

1. D82, D86, D83 with D98, D87: wrong writes and the stuck state.
2. D84, D85, D90, D91, D88, D89: sync and batches when something interrupts them.
3. D96, then D92–D95: the browser suite first, so those fixes come with tests.
4. D97, D99–D102.
