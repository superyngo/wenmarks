# Plain tags and path tags (D146)

Status: Done 2026-12-31, released as 0.4.0. The account was converted and read again: every bookmark had the tags expected.
From: BACKLOG D146; `taganize-design` 4.0.0, `references/migrations/v3-to-v4.md`.

After this, a **path tag** starts with `/` (`/dev/rust`) and has a place in the tree; a **plain tag**
(`repo`) is a name without a place. `a/b` without the leading `/` is refused.

## Findings

- `TagPath::parse_stored` drops empty segments, so `/a/b` and `a/b` are one tag today, and every write
  gives `a/b`. A one-segment tag always sits in the tree.
- An app that follows 4.0.0 reads an old `a/b` as one plain name. Shipped before the data
  changes, it would show an empty tree. The present app (0.3.1) reads `/a/b` as `a/b`, so it still shows a converted
  account right, but it writes `a/b` back on every tag it edits.
- A stored one-word tag such as `repo` is already a plain tag under 4.0.0. Whether it stays one or becomes `/repo` is
  settled by the conversion, so the app needs no way to turn one kind into the other.
- A bulk rename is one call per tag string, `/tags` allows 60 a minute, and it folds case, so case variants go
  bookmark by bookmark. The number of strings in the account is not known yet; the dry run counts them.
- A leading `/` is kept by a save (owner) and by a bulk rename (probe, one bookmark, both 2026-12-31).
- The root under 只列這層 lists folder rows and no bookmark (owner, 2026-12-29). 4.0.0 has "no place, no place
  filter" as a MUST. A bookmark with plain tags only is at no place, so under the present rule it would show
  nowhere until the switch is turned.
- `web/src/main.tsx` builds a new tag as `parent/name`, and `tagSegments`, `parentPath` and `complete` assume
  there is no leading `/`. All of them change.

## Decided by the owner, 2026-12-31

| Question | Decision |
|---|---|
| What lists every bookmark? | Having no place selected, not `root`. A selected row of the tree is cleared by a second click, like a keyword; a double-click still folds and unfolds |
| Chinese words | "tag" for a plain tag, "path tag" for a path tag |
| The conversion | Not a feature of the app. The account is changed first, through the API; then the whole UI is done, then he tests |
| The probe on the real account | Allowed, and run: passed |
| Turning one kind into the other in the app | Left out. He doubted the need, and the conversion settles the old tags. The skill only suggests it (`op.convert`, CONSIDER) |

## Behaviour

| Where | What happens |
|---|---|
| Tag tree | Path tags only. Move, link and merge stay inside it |
| No place selected | New state, and the one the desktop starts in (the phone's first page stays `root`, whose folder rows are its way down): no row of the tree is marked, no breadcrumbs, every bookmark the filters match is listed. The switch 只列這層 / 含子 tag has no effect there, so it is hidden |
| `root` selected | As now: 只列這層 lists the first level's folder rows, 含子 tag every bookmark |
| Click on the selected row, `root` too | Clears the place; keywords, text and collection stay. Breadcrumbs, folder rows and chips only select |
| Double-click on a row with child tags | Folds or unfolds, and the row ends selected, as now: the second click of a double-click never clears |
| 關鍵字 | Every name, from both kinds. Plain tags come first, in their own section; one that is also in the tree carries a small tree icon |
| Chips on bookmarks | A path chip shows its leading `/` and opens its place. A plain chip has no place, so a click filters by that keyword |
| 加 tag…, the add form | `repo` gives a plain tag, `/dev/rust` a path tag. For `a/b` the list offers to create `/a/b` or `a\/b`. The list offers both kinds, and typing without `/` still finds path tags |
| 移動到…, 連結到… | Places only. The + of the tree and 新增子 tag make path tags; the name typed there needs no `/` |
| Move | Replaces the place, keeps plain tags. A bookmark with no place gains the tag |
| Keyword menu | 全部重新命名（N 個 tag）… renames the name everywhere, plain and in paths, after a dialog that lists the tags; one undo step. Where the plain tag exists: 移除 tag…, 描述 tag…, for the plain tag alone |
| Inbox | Unchanged: bookmarks with no tag of either kind |
| Health | New: bookmarks with plain tags only; names that are both kinds; stored `a/b` without the leading `/` (from another tool, or restored from the trash) |
| Saved queries | `/a/b` and `/a` are rooted, `(unplaced)` is new. The conversion script rewrites the old rooted terms and places |

## Design

- `TagPath` gains its kind. Parsing and `format` read and write the leading `/`, so every exchange with the
  host carries it.
- In the pool, plain tags are nodes under a second hidden top beside `ROOT`. `children(ROOT)` then gives the
  tree alone, and keyword sets, counts and bitmaps work as now. `depth` 0 is the plain section.
- "No place" and "`root` selected" are one value today (`view.tag` is empty for both); the view gains the difference.
- **The conversion is a script**, `scripts/slash-tags.py`. It puts `/` before every stored path tag that has none, leaves
  `(untagged)` and the chosen plain tags alone, and stops at a tag whose first segment is `(unplaced)`. Without
  `--execute` it only reads and prints what it would do. It can run again at any time and does only what is left.
- One-word tags: one with child tags becomes `/name`; one without is listed for the owner, who says which stay plain.
- The Tag catalog (descriptions, empty tags, saved queries) changes in the last run, just before the new app is
  deployed: 0.3.1 cannot read the new rooted terms, and would write its old keys back beside the new ones.
- The app knows only the new form. No second way of reading, no conversion dialog, catalog version stays 1.

## Steps

| Step | Change | Check |
|---|---|---|
| 1. Probe | Done 2026-12-31 | The bookmark kept the leading `/` |
| 2. Convert the account | The script; its dry run gives the number of strings, calls and minutes, and the one-word tags. **The owner answers on those and allows the run.** First a full copy of all bookmarks' tags and the catalog note goes to a gitignored file | The script on a fake account, interrupted and started again; then the account read again: no path tag without `/`, the same bookmarks under every tag as in the copy |
| 3. Mock-ups | Pages 12, 13, 26 and 35 (plain section, chips, no place selected), the picker with the two buttons, the keyword menu and its dialog. No stop here: the owner judges the built app | `design` builds; screenshots looked at |
| 4. Core | `path.rs`, `pool.rs`, `query.rs`, `views.rs`, `ops.rs`, `backend.rs`, `health.rs`, `session.rs`: the two kinds, terms, no place, rename everywhere, health | `scripts/check-core`; linear-scan and `verify` tests with both kinds on a tiny vocabulary; rename everywhere compared with replacing the name in every tag, and undone |
| 5. Desktop and phone | `types.ts`, `main.tsx`, `render.tsx`, `phone.tsx`, `ui/parts.tsx`, `strings.ts` (four languages) | New browser tests, failing on 0.3.1 first, in Chrome and WebKit: click, second click, double-click on a selected and an unselected row; the start with 12,500 bookmarks measured against 含子 tag at root today |
| 6. Release 0.4.0 | The script once more, now with the catalog, then deploy at once; the owner reloads every open tab and the phone, and tests | The served hash; no path tag without `/` |

Between steps 2 and 6 the owner may go on using 0.3.1: what it writes without `/` is put right by the second run.

The release updates the spec, `core.md`, the glossary (**Plain tag**, **Path tag**, **Tag**, **Keyword**, **Inbox**),
CONTEXT's checked version of the skill, and CHANGELOG. A new ADR records the two kinds, what changes in ADR 0008, and
where the app differs from the skill: `root` can be selected apart from "no place".

## Risks

| Risk | Answer |
|---|---|
| The conversion changes most tagged bookmarks in the real account | Dry run, copy and the owner's word first; the script can put the tags back from the copy, tested on the fake account |
| An old tab edits after the release and writes `a/b` | It harms only the tags it touches; the health check lists them, the script puts them right |
| Another tool that writes `a/b` | The same. Such tools change in their own repos |
| The start lists every bookmark | Measured in step 5: 28 to 30 ms in Chrome with 12,500 bookmarks, the same as 含子 tag at root. If it is slower than 含子 tag at root is today, stop and ask |

## Not in this plan

Turning one kind of tag into the other in the app, aliases, facets, an import, and rewriting saved queries after a rename
(they are marked, as now).
