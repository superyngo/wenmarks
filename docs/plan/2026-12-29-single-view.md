# One view: tree and keywords as filters that stack

Date: 2026-12-29
Status: Mock-up approved 2026-12-29 (design page `12-desktop-one-view`). [ADR 0008](../adr/0008-one-view-with-stacked-filters.md),
the [spec](../spec/2026-12-29-single-view.md) and the steps at the end approved the same day; Q1 to Q4 as proposed.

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

### Settled in the mock-up (approved 2026-12-29)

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

## Implementation plan (approved 2026-12-29)

What the code gives already: the core ANDs place, query and collection; the grammar has `a|b`, and reads
`a|` as `a`; the catalog keeps shapes it does not know. So the three groups need no new storage.

### Decided with the plan

| # | Point | Decision |
|---|---|---|
| Q1 | What a saved query keeps | Place, keywords, text and 模糊 / 精確. A saved query that dropped a part would list something else than what was on screen |
| Q2 | Typed grammar (`a/b`, `*/x/y`) on the desktop | Goes. Older saved queries keep working, such a term shows as a chip with × only |
| Q3 | A click on a tag chip of a bookmark | Always opens that place |
| Q4 | Wording in 简体中文 | tag as well, like 繁體中文 |

### Steps

Each step leaves a working app and ends with the checks, CHANGELOG, docs, one commit, push and deploy.

| Step | Change | Check |
|---|---|---|
| 1. Core: groups and counts | `query.rs`: `Mark::Any`, `set_keyword` for the three groups, chips read from the query, a term taken out. `views.rs`: `tree` keeps the selected place at 0. `session.rs`: keywords and collections counted within the place; `Snapshot` gains the chips and the number of matches; root lists nothing directly, everything under 含子標籤. `web/src/main.tsx`: the phone opens a saved query in its search tab through `show_keywords`, as root no longer lists matches | `scripts/check-core` with the new cases and the linear-scan comparison; `scripts/check-web`: the phone is unchanged. **Not deployed alone**: it changes the desktop's root, so it ships with step 2 |
| 2. Desktop: the one view | `render.tsx`, `main.tsx`, `ui/parts.tsx`: destinations, root row, breadcrumbs, four sections, chips with menu and `+N`, the line with 全部列出, one cursor through the sections, Pivot in the new panel, kept switch. The box still takes the old grammar in this step: Enter turns what was typed into chips | Browser tests first, failing on the current build: root, stacking, the three groups, counts, the line and its button, reload, keys, drops on root. The desktop tests that use the 關鍵字 destination (9 places) are rewritten for the new panel. `scripts/check-web` all pass |
| 3. Text search | `pool.rs`: the folded text of each bookmark, kept with the record. New `text.rs`: 模糊 and 精確. `session.rs`: `SetText`, the text in the filter and in the Inbox. Desktop box: plain text, 模糊 / 精確, suggestions. Phone: the row with ×. Until step 4, 儲存查詢… hides while text is on, so no text is lost in saving | Linear-scan comparison; hand cases for Chinese, case, white space and `-` `\|` `"`; the speed limits of spec §8, measured before step 1 and after this step |
| 4. Saved queries | `catalog.rs`, `ops.rs`, `session.rs`: string or object, save, update, open, count, missing place; undo and redo. Desktop and phone open them | Round-trip and unknown-shape tests; the note as written by the current version reads the same; browser test on desktop and phone |
| 5. Wording | `strings.rs`, `web/src/strings.ts` and the few words in the components; design pages; glossary | No 標籤 or 标签 left in the shown strings (`rg`); long strings looked at in the built client, desktop and phone |
| 6. Documents | ADR to Accepted when the plan is approved; MVP spec sections point to the new spec; `core.md`; glossary (**Root**, **Chip**, **Any group**; **Destinations** loses two); design pages 10, 20 to 29, 41 and 42 get the new panel, and what page 12 replaces on 20 and 26 says so | Read against the built client |
| 7. Phone | Its own mock-up, for review, then its own plan; `Mode::Keywords` goes after it | — |

Changed 2026-12-29: steps 1 to 3 went out together. With the text search ready, a step 2 that still read the
old grammar in the box would only have been thrown away. Step 5 went before step 4, which waited for the owner's JSON export (done 2026-12-29).

Each of steps 2 to 5 updates the documents it touches; step 6 is what is left.

### The phone (step 7)

Design page `13-phone-one-view`; the owner took all four proposals (P2: A) on 2026-12-29. Its own plan:
[2026-12-29-phone-one-view.md](2026-12-29-phone-one-view.md).

| Question | Proposed |
|---|---|
| P1. One tab 書籤 in place of the tabs tag and 搜尋? | Yes: four tabs, with the search field and the keywords at every level |
| P2. How are keywords picked? | A: a sheet from `+ 關鍵字`. B, a switch Tag tree / 關鍵字 over the list, hides the tags and bookmarks meanwhile |
| P3. Do the filters also apply in 收件匣? | No, as now (D70): they are put aside and come back with 書籤. The desktop does filter its Inbox |
| P4. The query grammar on the phone | Gone, as on the desktop; older saved queries still open, their other terms as chips with × only |

### Risks

| Risk | Answer |
|---|---|
| The core serves desktop and phone, and only one changes | The phone tests run in every step; the phone uses `Mode::Keywords`, which the desktop no longer enters |
| The panel cursor and heights now cross four sections; this code had many small faults (D68, D76, D118, D121) | Tests for ↑↓ over folded, empty and short sections, in Chrome and WebKit, before the code |
| Saved queries live in the real account | Strings stay strings; only a new kind of query writes an object. Before step 4 is deployed the owner exports the JSON in settings |

Rollback: deploy the commit before the step. After step 4, an older version hides saved queries that hold a
place or text, and does not lose them.
