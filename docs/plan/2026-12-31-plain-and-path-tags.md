# Plain tags and path tags (D146)

Status: Proposed 2026-12-31, waiting for the owner. Nothing is built.
From: BACKLOG D146; `taganize-design` 4.0.0, `references/migrations/v3-to-v4.md`.

After this, a **path tag** starts with `/` (`/dev/rust`) and has a place in the tree; a **plain tag**
(`repo`) is a name without a place. `a/b` without the leading `/` is refused.

## Findings

- `TagPath::parse_stored` drops empty segments, so `/a/b` and `a/b` are one tag today, and every write
  gives `a/b`. A one-segment tag always sits in the tree.
- An app that follows 4.0.0 reads an old `a/b` as one plain name. Shipped before the data changes, it would
  show an empty tree; the data changed first, the old app writes `a/b` back. So the app must know whether the
  account is converted.
- The Tag catalog has `"version": 1`, and a client refuses to read or write any other version. That gives the
  mark, and it stops an old tab from writing the catalog afterwards. It does not stop that tab from writing
  the tags of a bookmark.
- A bulk rename is one call per tag string, `/tags` allows 60 a minute, and it folds case. `plan_calls`
  already sends case variants bookmark by bookmark and simulates the result. The number of strings in the
  account is not known here; the dialog counts them before it runs.
- Kept by a save: a leading `/` on one bookmark (owner, 2026-12-31). Kept by a bulk rename: not checked.
- The root under 只列這層 lists folder rows and no bookmark (owner, 2026-12-29). 4.0.0 has "no place, no place
  filter" as a MUST. A bookmark with plain tags only is at no place, so under the present rule it would show
  nowhere until the switch is turned.
- `web/src/main.tsx` builds a new tag as `parent/name`, and `tagSegments`, `parentPath` and `complete` assume
  there is no leading `/`. All of them change.

## Questions for the owner

| # | Question | Proposed |
|---|---|---|
| Q1 | What does root list? | The folder rows, then every bookmark the filters match, whatever the switch says. It changes the owner's choice of 2026-12-29. The switch then shows only at a place. Otherwise: keep root as it is, and record the deviation |
| Q2 | The Chinese words | 純 tag and 路徑 tag; "tag" alone where the kind does not matter. The section over 第 1 層 in 關鍵字 reads 純 tag |
| Q3 | Before the conversion, may the new app edit? | No: read only, with a line and the button 轉換 tag…. Editing in both forms would double the paths to test, for a state that lasts minutes |
| Q4 | May step 1 write to the real account? | Yes: one new bookmark, tagged only `wenmarks-probe/…`, moved to the trash afterwards |

## Behaviour

| Where | What happens |
|---|---|
| Tag tree | Path tags only. Move, link and merge stay inside it |
| 關鍵字 | Every name, from both kinds. Plain tags come first, in their own section; one that is also in the tree carries a small folder icon |
| Chips on bookmarks | A path chip shows its leading `/` and opens its place. A plain chip has no place, so a click filters by that keyword |
| 加 tag…, the add form | `repo` gives a plain tag, `/dev/rust` a path tag. `a/b` is refused with two buttons, `/a/b` and `a\/b`. The list offers both kinds, and typing without `/` still finds path tags |
| 移動到…, 連結到… | Places only. The + of the tree and 新增子 tag make path tags; the name typed there needs no `/` |
| Move | Replaces the place, keeps plain tags. A bookmark with no place gains the tag |
| Keyword menu | 全部重新命名（N 個 tag）… renames the name everywhere, plain and in paths, after a dialog that lists the tags; one undo step. Where the plain tag exists: 移除純 tag…, 描述純 tag…, 放進 Tag tree… |
| Menu of a tag without child tags | 改成純 tag…; the dialog says that the names above it go. Several folder rows at once is one batch |
| Inbox | Unchanged: bookmarks with no tag of either kind |
| Health | New: bookmarks with plain tags only; names that are both kinds; stored `a/b` without the leading `/` (from another tool, or restored from the trash), with the offer to make it `/a/b` |
| Saved queries | `/a/b` and `/a` are rooted, `(unplaced)` is new. The conversion rewrites the old rooted terms and places |

## Design

- `TagPath` gains its kind. Parsing and `format` read and write the leading `/`, so every exchange with the
  host carries it.
- In the pool, plain tags are nodes under a second hidden top beside `ROOT`. `children(ROOT)` then gives the
  tree alone, and keyword sets, counts and bitmaps work as now. `depth` 0 is the plain section.
- `CatalogStore` and the note carry the version. **Version 1: every stored tag reads as a path, with or without
  the `/`.** So the tree looks the same before, during and after a conversion, and on a device that has not
  synced yet. Version 2: as written. No catalog counts as version 2.
- The conversion is one operation: put `/` before every stored tag that has none, except `(untagged)`, and
  rewrite the catalog's keys, places and rooted terms. The catalog goes **last**, against the usual order: its
  version 2 is what says that all tags are done. Interrupted, it is started again and finds what is left.
- A tag whose first segment is `(unplaced)` blocks the conversion and is named, as the name is now reserved.

## Steps

Release A is steps 1 to 5, release B step 6. Steps 3 to 5 are not deployed alone: without the
conversion the new app could only read.

| Step | Change | Check |
|---|---|---|
| 1. Probe | `scripts/raindrop-probe.py`: bulk rename of `wenmarks-probe/a` to `/wenmarks-probe/a` on one new bookmark; its guard has to allow the leading `/` | The bookmark, read by id, has the `/`. If not, the conversion writes each bookmark on its own, 2 calls each |
| 2. Mock-ups | Pages 12, 13, 26 and 35 (plain section, chips, root), the picker with the two buttons, the read-only line and the conversion dialog, the keyword menu and its dialog | **The owner approves the look** |
| 3. Core | `path.rs`, `pool.rs`, `query.rs`, `views.rs`, `ops.rs`, `catalog.rs`, `sync.rs`, `backend.rs`, `session.rs`: the two kinds, version 1 and 2, terms, root, the conversion | `scripts/check-core`; linear-scan and `verify` tests with both kinds on a tiny vocabulary; the hand cases of the skill's 4.0.0 script; a conversion stopped after every call and started again ends the same; tree, counts and saved queries equal before and after |
| 4. Desktop and phone | `types.ts`, `main.tsx`, `render.tsx`, `phone.tsx`, `ui/parts.tsx`, `strings.ts` (four languages) | New browser tests, failing on 0.3.1 first, in Chrome and WebKit; the conversion on the fake Raindrop, from the button to the converted tree; root with 12,500 bookmarks measured against 含子 tag today |
| 5. Release A, 0.4.0 | Deploy, then the owner: 匯出 JSON, close other tabs, 轉換 tag…, reload the phone | The served hash; in the account: no string without `/` left, counts as before |
| 6. Release B, 0.5.0 | Rename everywhere, convert both ways, the three health checks | Each compared with replacing the name in every tag; undo; browser tests in Chrome and WebKit |

After release B the owner turns flat tags such as `/repo` into plain ones, tag by tag; the app never
decides which.

Each release updates the spec, `core.md`, the glossary (**Plain tag**, **Path tag**, **Tag**, **Keyword**,
**Inbox**), the Raindrop reference, CONTEXT's checked version of the skill, and CHANGELOG. A new ADR records the
two kinds and what changes in ADR 0008 (root, chips), in step 3.

## Risks

| Risk | Answer |
|---|---|
| The conversion changes every tagged bookmark in the real account | Export first; the dialog gives the strings, the calls and the time; the fake is converted, and interrupted, in tests before the real one |
| No undo, and no way back to 0.3.1: it cannot read a catalog of version 2 | Faults after the conversion are fixed forward. The export holds every old tag, but the app has no import |
| An old tab edits afterwards and writes `a/b` | It harms only the tags it touches, and the health check lists them with the fix |
| Another tool that writes `a/b` | The same health check. Such tools change after the conversion, in their own repos |
| Root draws every bookmark at each start | Measured in step 4. If it is slower than 含子 tag at root is today, stop and ask |

## Not in this plan

Aliases, facets, an import, and rewriting saved queries after a rename (they are marked, as now). The reading of
version 1 stays until both devices are converted; taking it out is a backlog row then.
