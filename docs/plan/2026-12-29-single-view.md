# One view: tree and keywords as filters that stack

Date: 2026-12-29
Status: The owner agreed on the plan (BACKLOG D134) and asked for the desktop mock-up; it is drawn
(design page `12-desktop-one-view`) and waits for the owner's second look. No app code yet.

## The owner's proposal (2026-12-29)

After using the app, the owner finds the two views (標籤樹, 關鍵字) not intuitive, and proposes:

1. One view. The tree and the levelled keywords are two filters that stack on one result.
2. The destinations 標籤樹 and 關鍵字 go, as there is nothing to switch.
3. The left panel shows both as sections that fold. 標籤 reads as a label, not a place in a tree:
   find a better word.
4. The tree gets a root row; a click on it clears the tree selection. Breadcrumbs show only while a
   tree place is selected.
5. Keywords stay in levels, several can be picked.
6. A picked keyword becomes a chip at the right in the search bar. On hover, an arrow at its left
   picks and / or / not, and an x at its right removes it.
7. The search bar also takes any text, with an exact / fuzzy switch.

## What the code does now

- The core already stacks: in tree mode the list is the shown tag AND the query AND the collection.
  The keyword list is computed in keyword mode only, and its counts ignore the shown tag.
- Under 只列這層 the shown tag gives only bookmarks tagged exactly there, so a tag plus a keyword
  below it (開發 + rust) gives nothing.
- The query matches tags only. Title, URL, description and note are in the cache but not searched.
- `a|b` is OR inside one term. A click on a keyword handles plain terms only, not one inside an OR.
- A saved query is stored as text, where a bare word means a keyword.

## Owner's answers (2026-12-29)

- **Scope (R1): no automatic change.** 只列這層 stays until the owner switches it, also with other
  filters on. The owner dislikes unexpected automatic changes of this kind; it is a rule for the
  whole app now (AGENTS.md).
- **Groups (R3): yes**, 必須 / 任一 / 排除.
- **Word (R7): not 分類.** The owner proposes "tags tree"; the exact wording is open, see below.
- **Phone: yes**, later and with its own mock-up; it keeps its tabs until then.
- **Root (R8): named `root`.** By default it lists only the first level's folder rows; the switch
  shows everything under it.

### What follows (the owner agreed, 2026-12-29)

- Correction to the first evaluation: a tag plus a keyword below it is not an empty page today. The
  bookmarks are none, but the folder rows stay, pruned and counted by the filter (開發 + rust shows
  the row rust).
- Under 只列這層 a text search at root shows folder rows with their hit counts and no bookmark, and
  an untagged hit shows nowhere. Today such a query lists every match. Recommended: a line above
  the list, 「含子樹共 N 個書籤」 with a button that turns the switch; never by itself.
- The switch is remembered per device, so an owner who prefers the subtree sets it once.
- Root with the switch on lists every bookmark, untagged ones too.
- Wording: heading "Tag tree", and "tag" in place of 標籤 in every operation (加 tag, 子 tag), so one
  thing has one name; keywords stay 關鍵字.

### Settled in the mock-up, for the owner to review

- Chips sit in the search bar, the rest behind `+N` (owner, 2026-12-29; a row under the bar was the
  other option).
- The group of a chip shows by look alone, no word on it (owner, 2026-12-29): 必須 filled, 任一 a dashed
  outline, 排除 red and struck through. The left panel uses the same looks; tooltip and accessible name
  say the group.
- Tree, keyword and folder counts take the whole subtree under both settings of the switch; only the
  bookmark rows follow it. The tree's counts ignore the selected place, the keywords' take it in.
- Root under 只列這層 shows no bookmark count. The line over the list shows only while a filter is on
  and more bookmarks match below than are listed; its button reads 全部列出.
- 任一 is picked in the menu of a chip; a click and ⇧-click on a keyword stay 必須 and 排除.
- 已存查詢 and 收藏集 start closed. 清除篩選 clears the search bar and keeps the place.
- Open for the app step: whether a saved query also keeps the place, the text and its 模糊 / 精確.

## Recommendations of the first evaluation

| # | Point | Recommendation |
|---|---|---|
| R1 | Scope of the tree while another filter is on | The whole subtree, like a search inside a folder; 只列這層 applies only while browsing with no other filter, and the header says which |
| R2 | Counts | Each section counts within the other filters, not its own selection; the selected place stays shown at 0 |
| R3 | and / or / not | Three groups, not a chain: has all of the 必須 AND at least one of the 任一 AND none of the 排除. No brackets, no order |
| R4 | Chips | The mode shows on the chip without hover; click opens its menu; x keeps its room; touch and keys work too |
| R5 | Free text | Own state and own query syntax, so bare words in saved queries keep their meaning. Typing offers matching keywords to turn into chips |
| R6 | Exact / fuzzy | Text only. 精確: the whole phrase in one field. 模糊 (default): every word somewhere in the bookmark, in any order; no typo tolerance at first |
| R7 | Word for a tree place | 分類, beside 關鍵字; not 路徑 (reads as the URL's) nor 目錄 (one place only, and 標籤目錄 is the Tag catalog). Raindrop's own tags stay 標籤 |
| R8 | Root | 全部, with the total; it lists every bookmark and is the drop target for the top level |
| R9 | Chip on a bookmark row | Always selects that tree place; one meaning instead of two |
| R10 | Inbox | Stays a destination; a tree place or a keyword can only empty it, so picking one leaves it |
| R11 | Pivot (彙整) | Keep for now; decide after use whether keyword plus filtered tree replaces it |

Model: `taganize-design` `view.primary` asks for two views, and `view.leaf-placement` lists direct
members by default. The proposal keeps both abilities on one screen; the deviation needs an ADR here,
and an update of the skill is the owner's call.

## Order, if approved

1. Agree on the open points, then ADR and spec change.
2. Desktop mock-ups, with the chip row in the bar and under it side by side; owner review.
3. Core and desktop app; free text as its own step; the new word as its own step.
4. Phone: own mock-up, then app. Until then the phone keeps its tabs.
