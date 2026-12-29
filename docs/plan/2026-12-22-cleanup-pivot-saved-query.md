# Clean up empty tags, Saved query and Pivot

Status: Approved 2026-12-22 with C1–C3 as proposed; task 1 (mock-ups: design pages 28 and 36) awaiting the owner's review (BACKLOG D64–D66)
Scope: the outcome of the D62 alignment (owner, 2026-12-22): offer `op.cleanup-empty` and the
Pivot and Saved query views of `view.derived`, as `taganize-design` 2.2.0 describes them.

No app code before approval. Each screen is drawn in `design/` and reviewed by the owner before its
app code (`ui-design` hard rules 1 and 8).

## Choices (owner 2026-12-22: as proposed)

| # | Choice | Proposed | Other way |
|---|---|---|---|
| C1 | Where saved queries are listed | A 已存查詢 group under the side tree (phone: end of the tag tree's top level), as the rule's "virtual folder" | At the top of the keyword list |
| C2 | A tag renamed, moved or merged after a query that names it was saved | The query text is not rewritten; it shows its new count (maybe 0) and can be updated or deleted | Rewrite rooted `a/b` terms in the same edit (bare keywords cannot be rewritten reliably) |
| C3 | Editing inside the pivot view | Bookmarks: add or remove a tag, edit, delete. No tag rename, move or drag: a pivot row merges several tags | Offer tag operations with a "which tag" prompt |

C2 matters for `op.alias`: it was declined partly because nothing stored old paths. Saved queries
will; with the proposed C2 a stale path is visible and fixed by hand.

## Behaviour

### Clean up empty tags (D64)

- Health, 空標籤 group: 清除全部空標籤…, beside the per-tag delete that stays.
- It removes every tag with no bookmark anywhere below it, whatever the current query says.
- The confirmation gives the number of tags and how many carry a description.
- One catalog write (2 calls), one undo step that restores tags and descriptions.

### Saved query (D65)

- With a query in the box: 儲存查詢… asks for a name (trimmed, NFC, not empty). An existing name
  asks before overwriting.
- Each saved query shows its name and current count. Opening it sets the query and shows the tree
  top: the pruned tree and every matching bookmark.
- Menu (right-click, ⇧F10, phone `⋯`): 重新命名…, 以目前查詢更新, 刪除. All undoable.
- Stored in the Tag catalog as a new top-level key `"queries": { "<name>": "<query>" }`, `version`
  stays 1: a client without this feature keeps unknown keys on write. It shares the 10,000
  character limit. Only the query text is saved, not the collection filter.

### Pivot (D66)

- Entry: a keyword's menu, 彙整「k」 (UI word to confirm on the mock-up).
- Every tag containing keyword `k` (case folded) is re-rooted at `k` and their descendants merged,
  with distinct counts. The current query filters it.
- The side pane shows the merged tree; the list shows the bookmarks tagged exactly at any tag
  behind the selected row, newest first. There is no 含子標籤 switch here.
- The header shows 關鍵字 / k / path, and the contexts `k` sits in with their counts; a context
  opens the real tag in the tree.
- Phone: drill-down levels inside the 搜尋 tab.

## Tasks

Each task ends with `CHANGELOG.md`, the reference docs, one commit, push and deploy.

| # | Task | Files | Verify |
|---|---|---|---|
| 1 | Mock-ups for all three, desktop and phone | `design/system/pages/` (health 25, 33; new pages for saved query and pivot), components as needed | `deno task build`, `deno task shot`; the owner reviews the pages (stop here) |
| 2 | Clean up: `Op::CleanupEmpty`, confirmation, health button, strings in 4 languages | `ops.rs`, `session.rs`, `strings.rs`, `ffi` if needed, `web/src/{types,main,render,phone,strings}` | Core tests: nested empty branch, parents with bookmarks kept, descriptions restored by undo, nothing to clean refused |
| 3 | Saved query: catalog key, three ops, undo record, budget, export, lost-catalog recreate, list and dialogs | `catalog.rs`, `sync.rs`, `ops.rs`, `session.rs`, `strings.rs`, `web/src/*` | Core tests: round trip, unknown keys kept, a cache stored without `queries` loads, over-limit refused, undo of each op, export and recreate keep queries |
| 4 | Pivot: view function, `show_pivot` intent and mode, side tree, header, list | `views.rs`, `session.rs`, `strings.rs`, `web/src/*`, `tests/taganize_cases.rs` | The reference `pivot` hand case is replayed (no longer skipped); tests for case-folded roots, `k` nested in `k`, query filter |

For tasks 2–4: `scripts/check-core`, `bun run check` in `web/`, then the built client in a browser
against `web/smoke/fake-raindrop.js`, desktop 1440 and phone 390. A reviewer agent reads each diff
against this plan. The owner's check on the real account goes to BACKLOG Pending verification.

Docs updated along the way: spec §4.1, §8 and rule coverage, `reference/core.md`, the glossary
(已存查詢, 彙整), `README.md` if it lists features.

## Progress and handoff (paused 2026-12-22 at the owner's request)

- Mock-ups (design pages 28, 36) approved by the owner. Task 2 (`7de9f3a`, `e5599d7`) and task 3
  (`0bb4f5e`, `8fafb1e`; `0bb4f5e` alone is incomplete) are done, pushed and deployed.
- Task 4 (Pivot): done 2026-12-22. The notes below are what it started from.
  - Reference: `pivot` in the `taganize-design` skill's `taganize.py`, and its hand case, which
    `tests/taganize_cases.rs` lists as skipped. `views.rs` and `query::find_all` are the start;
    web: the keyword menu (`menuItems` in `render.tsx` and `phone.tsx`, `runMenu` in `main.tsx`).
- After task 4: one reviewer pass over `b66ef22..HEAD` against this plan (not yet done for tasks
  2 and 3 either).
- Browser check: `bun web/build.ts`, `bun web/serve.ts web/dist 3355`, headless Chromium with
  `web/smoke/fake-raindrop.js` as an init script.
- Run `cargo fmt` through the same eval shell that commits, or the commit helper leaves the
  formatter's hunks behind.
