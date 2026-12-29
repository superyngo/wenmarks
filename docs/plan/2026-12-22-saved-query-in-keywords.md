# Saved queries in the keywords view (D76)

Status: done; approved 2026-12-22 with B, verified by the owner on the real account
Scope: list saved queries in the tag tree and the keywords view (owner, 2026-12-22). No core change.

## Behaviour

- Desktop: the 已存查詢 group is pinned in the side panel above the collections, in the tree and
  keywords views; it scrolls by itself when long. The pivot view does not show it. This moves the
  group in the tree view too.
- Opening one keeps the current view: keywords stays on keywords with the query's marks and the
  result list; from the tree it opens the tree top, as now.
- Keyboard: ↓ past the last keyword enters the group and ↑ returns; Enter, ⇧F10 and F2 as in the
  tree (D68). One focus ring.
- Phone: the group also shows in the 搜尋 tab's keyword list, above the keywords (A, proposed) or
  below them (B). It stays at the end of the 標籤 tab. Opening one from 搜尋 shows the result list.

## Tasks

| # | Task | Files | Verify |
|---|---|---|---|
| 1 | Mock-ups | `design/system/components/shell.tsx`, pages 28 and 36 | `deno task build`, `deno task shot`; the owner reviews (stop here) |
| 2 | App, spec and docs; one commit, push, deploy | `web/src/{render,main,phone}.tsx`, `web/build.ts`, `docs/spec/2026-12-17-mvp.md` | `scripts/check-core`, `bun run check`; desktop and phone on the built client against the fake, mouse and keyboard |
