# Sorting the bookmark lists (D79)

Status: implemented 2026-12-22 (mock-ups and plan approved by the owner the same day); verified by the owner on the real account, desktop and iPhone, 2026-12-22
Scope: one order for every bookmark list, chosen from three. No core or Raindrop change.

## Behaviour

- Orders: 最新優先 (`created`, the default), 最舊優先 (its reverse), 標題. Not offered: domain,
  last updated, manual order (BACKLOG D79 has the reasons).
- One choice for the tree (both 只列這層 and 含子標籤), query results, keywords, Pivot and Inbox, kept per
  device in `localStorage`. Folder rows stay first, by name. Saved queries do not store an order.
- 標題 compares with `Intl.Collator` in the shown language, numbers by value; an empty title sorts by
  its link; equal titles go newest first. 繁體中文 uses the browser's default, stroke order.
- Desktop: a button at the right of the list header, naming the order when it stands alone and an
  icon beside 只列這層 / 含子標籤 or 儲存查詢…; the icon is in the accent colour in any order but the default.
  No bookmarks, no button. It opens a menu with the order in use checked: ↑↓, Enter, Esc, and Tab reaches it.
- Phone: always the icon, 44px: in the bookmarks group heading at a tag and in the Pivot, beside
  清單 / 樹 / 關鍵字 (清單 only), and left of 選取 in the Inbox (hidden while selecting).
- Changing the order keeps the cursor, the checked rows and unsaved detail edits; the desktop scrolls to the
  cursor row, the phone back to the start of the bookmarks. Under 標題, a saved title moves its row
  and the cursor goes with it.

## Tasks

| # | Task | Files | Verify |
|---|---|---|---|
| 1 | Mock-ups | `design/system/`: pages 29 and 37, `SortButton`, `Menu` checked items, list headers | `deno task build`, `deno task shot`; the owner reviews (stop here) |
| 2 | App: sort `list` and `under` together where a snapshot arrives, keeping the permutation while ids and titles are unchanged so ↑↓ stays quick; button, menu, strings in four languages | `web/src/{main,render,phone,strings}.ts(x)`, `web/src/ui/{parts,phone,icon}.tsx`, a test beside `web/smoke/` | `scripts/check-core`, `bun run check`, `web/build.ts`; the built client against the fake, desktop and phone, mouse and keyboard: every list, each order, ranges with ⇧, edits of a title, reload |
| 3 | Spec §8.1–§8.3 and §8.8, CHANGELOG, BACKLOG; one commit with task 2, push, deploy | `docs/` | Served `app.js` matches the build |
