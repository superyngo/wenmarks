# Spec: one view (D134)

Status: Approved 2026-12-29; §1 to §6 and §8 amended 2026-12-31 for "no place" and plain tags (D146, [ADR 0009](../adr/0009-plain-tags-and-path-tags.md)). Built: all, the phone included. Decision: [ADR 0008](../adr/0008-one-view-with-stacked-filters.md); look: design page
`12-desktop-one-view` and `13-phone-one-view`; steps: [plan](../plan/2026-12-29-single-view.md) and
[the phone's](../plan/2026-12-29-phone-one-view.md).

It changes these parts of the [MVP spec](2026-12-17-mvp.md); what is not named here stays. The phone has
the same view in its own form (§8, page `13-phone-one-view`).

| MVP spec | Change |
|---|---|
| §1 Goal | "Full-text search" leaves "Not in the MVP": the text search runs over the local cache, not Raindrop |
| §4.1 | The shape of a saved query (§5 here) |
| §8.1 | Root, header, side panel sections, the switch (§1, §2, §4) |
| §8.2 | Keyword view, query bar, saved queries, Pivot (§2, §3, §5, §6) |
| §8.3, §8.4 | Filters in the Inbox; the folded collections heading (§2, §4) |
| §8.8 | Drop targets for the top level, menu entries of a tag chip (§1, §6) |

## 1. Places

- The destinations are 收件匣, 健康檢查 and 設定. With none of them shown, the one view is.
- The tree starts with the row `root`: always there, its count is every bookmark in the result, untagged
  ones too. It folds like a tag, for the session. It has no menu, rename, delete or drag.
- With no place selected, every bookmark the filters match is listed: no row of the tree is marked, there are no
  breadcrumbs, and the switch is hidden, as there is no level. The desktop starts so.
- `root` can be selected like a tag. A click on the selected row, `root` too, clears the place, as does Enter on it; keywords, text
  and collection stay. A double-click on a row with child tags folds or opens it and ends selected. Breadcrumbs, folder rows
  and chips only select.
- Under 只列這層, root lists the top-level tags as folder rows and no bookmark. Under 含子 tag it lists
  every bookmark, untagged ones too, each with its full tag chips. Remove (Del) does nothing at root or with no place.
- Breadcrumbs, `root / 開發 / rust`, show only while a place is selected; root shows the count alone, and
  no count under 只列這層.
- The `root` row and the `root` crumb take the tag drops that the 標籤 heading and the 標籤樹 crumb took.
- The chip of a path tag, on a row, in the detail panel or in a menu, opens that tag. A plain tag has no place: its chip
  adds its name as 必須, and the place stays.

## 2. Filters

The list is: place AND collection AND keywords AND text.

| Part | Set by | Cleared by |
|---|---|---|
| Place | Tree, breadcrumbs, folder rows, chips of path tags | A second click on the selected row |
| Keywords | The keyword list, the box's suggestions, the menu of a chip | × on the chip; × in the box; Esc |
| Text | Typing | × in the box; Esc |
| Collection | 收藏集 | A second click, as now |

- × in the box, Esc and 清除篩選 clear keywords and text. Place, collection, 只列這層 and 模糊 / 精確 stay.
- The switch 只列這層 / 含子 tag shows at root too, not with no place. It and 模糊 / 精確 are kept per device.
- While keywords or text are on, the switch is at 只列這層 and more bookmarks match below than are listed,
  a line over the list says 含子 tag 共 N 個書籤 with the button 全部列出. The button turns the switch.
- With a collection alone and nothing in it, the empty list offers to show all collections.
- Picking a place or a keyword in the Inbox, Health or settings goes to the one view. A chip's own menu and × stay on the page. In the Inbox the text
  and the keywords filter its list, as the query does now; when they leave nothing, the page offers
  清除篩選 and does not say the Inbox is empty.

Counts take the whole subtree under both settings of the switch:

| Count | Within |
|---|---|
| Tree, `root`, folder rows | Keywords, text and collection; not the place |
| Keywords | The whole result, place included |
| Collections | Place, keywords and text; not the collection (D2) |

A tag with no hit is pruned, except the selected place and its ancestors, which stay with 0.

## 3. The search box

**Keywords**

- A bookmark matches when it has every 必須, at least one 任一 (if there are any) and no 排除.
- A click on a keyword in the list adds it as 必須, or takes it out whatever its group; ⇧-click makes it
  排除. The menu of a keyword offers the three groups and 拿掉; that of a chip only the groups, as × takes
  the chip out (D141).
- Chips stand in the order they were picked, 任一 ones together. A chip's group shows by look alone:
  必須 filled, 任一 a dashed outline, 排除 red and struck through; tooltip and accessible name say it. The
  keyword list uses the same looks.
- A chip's arrow or name opens its menu, × takes it out. Tab reaches both; Enter or ↓ opens the menu.
- The bar takes the whole header between the app name and the sync status (D140).
- Chips that find no room go behind `+N`, which opens the rest. The text field keeps a least width.
- Kept as one query text in the existing grammar: `rust wasm|async -待讀`. The first OR term of plain
  keywords is the 任一 group; a group of one is written `wasm|`, which already reads as `wasm`.
- Any other term of an older saved query (`/a/b`, `*/x/y`, `(untagged)`, a second OR term) is a chip with
  the term as written and ×, without an arrow; it looks 必須, or 排除 with a leading `-`.

**Text**

- Title, URL, description (Raindrop's `excerpt`) and note, case folded. It filters while typing, with the
  delay the query has now.
- 模糊 (default): every word, split at white space, is somewhere in these fields, in any order.
  精確: the whole text is in one field as typed, outer white space dropped. No typo tolerance.
- No character has a special meaning: `-`, `|` and quotes are searched for.
- While typing, up to 8 keywords that contain the text are offered with the count a pick would leave (place,
  keywords and collection, without the text), those starting with it first, picked ones left out. ↓↑ move, Enter or a click makes a 必須 chip and empties
  the text. With none marked, Enter keeps the text. Esc closes the offer first, then clears.

## 4. Left panel

- Sections: Tag tree, 關鍵字, 已存查詢, 收藏集, each folding and dragged as now (D121, D118, D132). The
  height left goes to Tag tree and 關鍵字 in equal parts until their divider is dragged.
- 已存查詢 and 收藏集 start folded on a device with no kept layout. A kept layout stays as it is, with
  關鍵字 open.
- While 收藏集 is folded and one is chosen, its heading names it, so no filter is out of sight.
- ↑↓ run from the tree through the keywords into the saved queries, over open sections only. In the tree the
  cursor opens the place, as now; in the other two it only marks. ↑ from the first keyword goes back to the
  selected place.

## 5. Saved queries

- 儲存查詢… shows while keywords or text are on. It keeps the place, the keywords, the text and 模糊 / 精確,
  not the switch, the order or the collection.
- In the catalog a query of keywords alone stays a string. Otherwise it is an object with the parts in use (`exact`
  only with a text):
  `{ "q": "rust -待讀", "in": "/開發/rust", "text": "設計", "exact": true }`.
- Opening one replaces place, keywords, text and 模糊 / 精確; without a place it lists all bookmarks. The switch stays,
  and so does 模糊 / 精確 when it has no text.
- Its count is every bookmark that matches, the place's subtree included, whatever is on screen.
- A place that is gone is marked like a missing term (D115). Opening it shows no bookmark, never more.

## 6. Pivot

彙整 stays (R11). Its merged tree takes the place of the Tag tree section, headed 彙整 · k; 關鍵字 stays below.
Keywords, text and collection filter it. The header is
root / 彙整 · k / path, where `root` leaves it. Esc clears the filters, then goes to root.

## 7. Wording

| Now | New |
|---|---|
| 標籤樹, the heading 標籤 | Tag tree |
| 標籤 in every other string (加標籤, 子標籤, 刪除標籤, 空標籤) | tag (加 tag, 子 tag, 刪除 tag, 空 tag) |

It covers 繁體中文 and 简体中文 (标签), in the host, the core and on the phone, with a space between tag and
Chinese text. 關鍵字 stays. English changes only the heading; 日本語 keeps タグ, with タグツリー for the heading.

## 8. The phone

§1 to §3, §5 and §6 hold, with these differences:

- Four tabs: 書籤, 收件匣, 健康, 設定. 書籤 is the one view, one level per screen. Tapping it while it shows goes
  to root and keeps the filters.
- Its first page is `root`, since the folder rows are the way down; it has no "no place". 含子 tag lists everything there.
- Every level has the search field, the chips and the switch. Going down a level or back changes no filter.
- `+ 關鍵字` opens a sheet with every keyword and its count. A tap adds one as 必須 or takes it out; a long press,
  or a tap on a chip, offers the three groups and 彙整; the long press also 拿掉. The sheet closes only by 完成, its button 看 N 個書籤
  or a tap outside. 清除 in it clears the keywords.
- Chips that find no room slide sideways; there is no `+N`.
- 模糊 / 精確 shows only while there is a text. The × in the box clears the text alone; 清除篩選, offered when
  nothing matches, clears keywords and text.
- 收件匣 and 健康 are never filtered. The place, keywords and text are put aside there and come back with 書籤.
- The root lists saved queries and collections after its tags and bookmarks.
- A turned phone or a resized window keeps the place, the keywords and the text in both directions.

## 9. Checks

- Core: the three groups and the text search compared with a linear scan; old saved queries read the same as
  before; object and string forms round-trip; an unknown shape is kept.
- Speed, in the built wasm with 10,000 bookmarks: a keystroke's `dispatch` takes under 100 ms, and no other
  step more than 1.5 times what it takes before the change, or 5 ms. Measured 2026-12-29: a keystroke
  1 to 17 ms, by the length of the list; load 78 ms (69 before); a tag 0.3 ms (0.1 before).
  Each saved query with a text adds about 0.5 ms to every step.
- Browser: each row of §2 to §6 and §8 on the built client in Chrome and WebKit.
