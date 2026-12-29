# Path-tag organizer UX

What using a path-tag organizer every day shows about its interface, gathered to feed back into
the `taganize-design` skill. Each lesson names the skill rule it touches, or says the skill has
no rule for it yet. Lessons about generic UI (pane layout, row layout) are marked as such; they
belong to `wens-dev-principles` rather than `taganize-design`.

Status per lesson: **Observed** (the problem was met, the lesson is not yet applied here),
**Applied** (wenmarks follows it, with the BACKLOG item that did it). Each lesson's
**Absorbed** line names where the skills took it in (lessons 1–14, 2026-12-21; lessons 15–21, 2026-12-23).
Lessons 22–24 are sent and wait for triage.
The **Proposed** lines of 15–21 keep what was suggested before that.
Lessons about any client, not only a tag organizer, are in
[local-first-client.md](local-first-client.md).

## Lessons

### 1. A tag gesture that links must link the folder, or be refused

Applied (D45: Link folder, confirmed every time until undo exists). In the tree, ⇧-drag, Copy then Paste, and 連結到… on a *tag* added the target tag
itself to every bookmark under the source. The source's shape (child tags, empty tags,
descriptions) did not come along: the user expected a folder link and got a flattened tag.
Users bring their file-manager habits with them: an action on a folder acts on the whole
folder, with its structure.

- Skill: `op.folder-copy` (CONSIDER) describes Link folder correctly. The gap is guidance. An
  implementation that does not offer Link folder should refuse the link gesture on a node. It
  must not fall back to linking every member to the target node.
- wenmarks: BACKLOG D45.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `op.node-link` (SHOULD).

### 2. At a node, Delete means "take it out of here"

Applied (D40: plain Del removes, ⌘⌫ deletes in every view). In the tree, Del on a bookmark had two meanings. In 只列這層 mode it deleted the
bookmark (to the trash, after a confirmation). In 含子標籤 mode it removed the bookmark's tags
inside the subtree. The user expects one key with one meaning: take the bookmark out of this
place (Remove). Deleting the resource itself (delete source) should be a separate, named
command, as in Finder (⌘⌫ to the Trash).

- Skill: the prior-art row on Delete already separates "remove from here" from "delete the
  resource". The gap is gesture guidance. In a node view, the plain Delete key removes the tag,
  in every subtree mode. Delete source gets its own key and menu entry, and is named before it
  runs.
- wenmarks: BACKLOG D40.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Folder parity, §Words (Remove / Delete / Take out).

### 3. A node view should list its child nodes, as a folder lists subfolders

Applied (D42). With 只列這層 on, the list showed only the bookmarks tagged at the node, so the
node's children were visible only in the side tree. The user wants the list to show the child
tags first, as folder rows they can open and drop onto, then the bookmarks. The phone's
drill-down level already works this way.

- Skill: no rule yet. A candidate for views guidance: in direct (leaf-placement) mode, list
  the child nodes before the members. This does not break `view.leaf-placement`, since child
  nodes are not members.
- wenmarks: BACKLOG D42.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `view.child-rows` (CONSIDER).

### 4. Tags on a resource are navigation

Applied (D38). The tag chips on a bookmark row could not be clicked. The user expects a click to go
where the tag points, in the terms of the current view. In the tree, it opens that node. In the
keyword view, it puts the tag into the query.

The same holds where the chip can also be edited (D50): in the detail panel the chip's text
navigates and its × removes the tag. An edit sheet that would lose unsaved input by leaving keeps
remove-only chips.

- Skill: no rule yet. A candidate for views guidance: a tag shown on a resource is a link to
  that tag in the current view, wherever it is shown. In a tree view it opens the node. In a
  keyword view it adds a query term: the whole path as a rooted term, or one segment as a keyword.
- wenmarks: BACKLOG D38, D50.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Node view (tag chips navigate).

### 5. Every object gets the same menu, in every view

Applied (D39). The right-click menu existed only on tree tags. Keywords and bookmark rows had no
menu on the desktop, although the phone gives every row a `⋯` menu.

- Skill: no rule yet. Gesture guidance could say that a node, a keyword and a resource each get
  a context menu, built from the operations that view allows. A keyword view, for example,
  offers no Move (§8.2 of the wenmarks spec, `op.move-copy`).
- The same holds for the detail panel (D59). At a node it offered 儲存 and 刪除 but not Remove,
  so the most common edit there had only a key (Del) and a menu entry. The panel's buttons now
  mirror the keys: 儲存 / 移除「node」 / 刪除, and the multi-selection summary gets the same
  移除. Outside a node (inbox, keyword view) there is nothing to remove, so the button is absent,
  not disabled.
- wenmarks: BACKLOG D39, D59.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Selection, menus and keys.

### 6. Show where you are, and let each step be clicked

Applied (D41). The list header showed the node's path, but the segments could not be clicked.
Clickable breadcrumbs are the file-manager way back up the tree. Every crumb above the current
node is also a drop target, the tree top included (lesson 11). A long path must not break the header (D56): only the
current node's crumb shrinks, ending in …, parent crumbs have a maximum width, and each
truncated crumb carries its full path in a tooltip.

- Skill: no rule yet; this is views guidance.
- wenmarks: BACKLOG D41, D48, D56, D58.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Places and drops (ancestor trail).

### 7. Indentation must keep growing at every depth

Applied (D43). The side tree stopped indenting after the fourth level, so levels 5 and below looked
like level 4. Deep paths are legal, even though health warns about them (`view.health`
over-deep paths). The tree must still tell the levels apart.

- Skill: no rule yet; this is views guidance (generic tree UI).
- wenmarks: BACKLOG D43.
- Absorbed (2026-12-21): `wens-dev-principles` 2.1.0 `pointer-ui-gotchas.md` item 21.

### 8. Empty nodes must stay visible

Observed, not reproduced; the owner verified it solved on 2026-12-22. The user reported empty
child tags missing from the tree.
Without a query, the code lists empty tags. With a query, it prunes them, as
`view.filtered-tree` asks. The case may come from lesson 1: a linked folder never carried its
empty tags.

- Skill: `pool.empty-tags` (MUST) already covers this.
- wenmarks: BACKLOG D44.
- Absorbed (2026-12-21): already `pool.empty-tags` (MUST); no change.

### 9. Every edit can be undone, or is confirmed first

Applied (D46, D55). No operation had undo or redo. The skill already sorts operations by reversibility.
Move, Link, Remove and Rename each have a direct inverse. Merge, Delete tag and Delete source
do not, so the interface confirms them first. That sorting is also the shape of an undo stack.
An undo restores the bookmarks' earlier tags and the catalog entries. It is refused when the
same bookmarks changed elsewhere in the meantime. Delete source is undone by restoring from the
trash, where the backend allows it.

What shipped went further than the inverse list: Merge and Delete tag are undone too, by
restoring the snapshot of the bookmarks' tags and the catalog entries they touched. Only deletes
of resources, adds and settings stay out of the stack. One gesture is one undo step, even when it
acts on several objects at once (D55). Undo is refused, with a message, when the bookmarks it
would restore changed elsewhere since. The owner's real-account check passed (V5).

- Skill: candidate guidance, built on `agent-layer` "direct inverse". An interface should offer
  undo for every tag operation (snapshot-based where no direct inverse exists), make one gesture
  one undo step, refuse an undo over a newer change, and say which operations it cannot undo.
- wenmarks: BACKLOG D46, D55; [undo spec](../spec/2026-12-21-undo.md).
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `op.undo` (CONSIDER), `references/interface.md` §Undo and confirmation.

### 10. Generic layout (wens-dev-principles, not taganize-design)

- **Resizable, collapsible panes** (applied, D36). The side tree (240 px) and the detail panel
  (340 px) had fixed widths and could not be collapsed. Long paths need a wider tree, and focused
  reading needs a narrower one. Now ⌘B / ⌥⌘B or header buttons hide them, dragging the inner
  border resizes them within bounds (double-click resets), the list keeps a minimum width, and
  the layout persists per device. wenmarks: BACKLOG D36.
- **Long text truncates, it never pushes the layout** (applied, D47, D56). A long path chip ran past a dialog
  edge and scrolled the panel sideways; a long crumb wrapped the list header. Chips and crumbs
  truncate with … and show the full text in a tooltip. wenmarks: BACKLOG D47, D56.
- **A click on empty list space clears the selection** (applied, D54), as in Finder. The cursor
  stays, so the detail panel shows the cursor's item rather than going blank. wenmarks: BACKLOG D54.
  **Superseded 2026-12-22 by D78**: the owner read the highlight that stayed as a selection that
  could not be cleared. The skill took in the old form; see
  [local-first-client.md](local-first-client.md) lesson 1.
- **Double-click a tree row to expand or collapse it** (applied, D51), as in Finder's outline
  view; the arrow keeps working. wenmarks: BACKLOG D51.
- **Tags must never squeeze out the title** (applied, D37). On a bookmark row, many or long tags shrank the
  title and the URL to nothing. The tag column had no width limit, while the title column
  could shrink to zero. wenmarks: BACKLOG D37.
- Absorbed (2026-12-21): `wens-dev-principles` 2.1.0 `ui.panes-adjustable`, `ui.truncate-not-push`, list-selection-model §Clear all, `pointer-ui-gotchas.md` item 20; `tui-components` 1.5.0 split-panes §Collapse, reset, persistence.

### 11. Every place you can see is a place you can drop on

Applied (D48, D58). Dragging could move a tag under another tag, but not back to the top level:
the root had no target. The tree's heading and the 標籤樹 crumb are now root targets: a drop moves
the tag to the top level, a ⇧-drop links the folder there. Resources and top-level tags are
refused there, since a resource needs at least one tag and a top-level tag is already there.

Then the user, deep in a node, wanted to move a resource or a child node one or two levels up
without scrolling the side tree to find the ancestor (D58). The breadcrumb already shows every
ancestor, so every ancestor crumb is now a drop target with the same rules as a tree row: plain
drop moves, ⇧-drop links, a mixed selection runs as one batch. The current node's crumb takes no
drop, since dropping a member where it already is changes nothing.

- Skill: no rule yet. Gesture guidance: every move destination reachable by a menu (移動到… →
  top level) must also be reachable by drag, the root included; every node shown on screen as a
  place (tree row, child-node row, ancestor crumb) is a drop target, except the current node.
- wenmarks: BACKLOG D48, D58.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Places and drops.

### 12. Child-node rows are objects like resources

Terms: wenmarks calls the node one level down a **Child tag** (子標籤) and its row in the node view
a **Folder row** (資料夾列) (D57, glossary). The skill has *node* and *child node* but no word for
the row; naming the concept and its on-screen row apart kept specs and talk unambiguous. A
candidate for the skill's vocabulary.

Applied (D49, D53, D55). Once the node view lists child nodes as folder rows (lesson 3), users
treat them as objects:
- Picking a folder row shows that node in the detail panel (name, path, count, description), not
  the last resource (D49).
- Picking a resource after a folder row must switch to it at once (D53).
- Folder rows and resources select together (⌘-click, ⇧-click, Space). One drag, cut/copy and
  paste, or menu entry acts on the whole mix as one batch and one undo step: nodes as folders
  (move or link the subtree), resources by their tags (D55).

- Skill: no rule yet. Views guidance: a selection may mix nodes and resources; each operation
  applies its node meaning to the nodes and its resource meaning to the resources, and runs as
  one action.
- Counting: the panel and dialogs count picked folder rows by the concept, as 「n 個子標籤」, not by
  the row's name 資料夾 (D60). The row name is for talking about the list, not about what is acted on.
- wenmarks: BACKLOG D49, D53, D55, D60.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `op.mixed-selection` (CONSIDER).

### 13. Create where you are

Applied (D52). The tree's + always created a top-level tag, although the user was looking at a
node. The + now creates under the shown node, and the dialog title names it.

- Skill: no rule yet. Gesture guidance: a create action defaults to the current node as parent,
  and says so.
- wenmarks: BACKLOG D52.
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Places and drops (create where you are).

### 14. One word per operation, everywhere

Applied (D60). After many features, the same operation had picked up different words in
different places, and two operations shared one word:
- Giving bookmarks another tag was 加標籤 in the inbox and the T hint but 連結到… in the
  bookmark menu, + 連結 on a ⇧-drop and 關聯 in Simplified Chinese.
- Taking the shown tag off a bookmark was 移除 in menus, 拿掉 in the Del hint and toasts, 去掉
  in Simplified Chinese; while 拿掉 also meant taking a keyword out of the query.
- 改名 / 重新命名 and 說明 / 描述 both appeared for Rename and Describe.
- ↑↓ (move the cursor) and ⌘X ⌘V (move bookmarks) were both 移動 in one hint bar.

Fix: a glossary table of operations, one word each, applied to every menu, hint, toast, dialog
and locale. The key decision was to split the skill's *Link* by object: for resources the UI
says **Add tag** (加標籤), since the resource simply gains a tag; **Link** (連結到…) is kept for
nodes, where it means a second place for the folder and its structure (lesson 1). A ⇧-drop label
therefore depends on what is dragged: + 加標籤 for resources, + 連結 for nodes, and the ⇧ hint
names the common effect (按住保留原標籤, "hold to keep the current tag"). Remove (the tag comes
off, the resource stays), Delete (the resource goes to the trash) and Take out (a keyword leaves
the query; no resource changes) are three words for three effects.

- Skill: no rule yet. A vocabulary rule could say: each operation in the skill's model gets one
  UI word per locale, kept in a glossary; *Link* is named per object (resource: add tag; node:
  link); Remove, Delete and the query's Take out never share a word; cursor movement is not
  called Move.
- wenmarks: BACKLOG D60, D61 (the design mock-ups); glossary "Operations".
- Absorbed (2026-12-21): `taganize-design` 2.2.0 `references/interface.md` §Words.

### 15. A saved query stores the question, and shows its live count

Applied (D65, D76; owner choices C1 and C2 of the
[plan](../plan/2026-12-22-cleanup-pivot-saved-query.md)). The skill has one table row for it, "a
named filter shown as a virtual folder". Building it raised five questions that row leaves open:

- **What is stored:** the query text only. The sort order and the collection filter are not part of it.
- **After a rename, move or merge** of a tag it names, the text is not rewritten. A bare keyword
  cannot be rewritten reliably, since other tags may carry it too. The count shown beside the name
  may drop to 0, which makes the stale query visible; the user updates or deletes it.
- **What the count means:** matches over the whole pool, whatever query is active now.
- **Where it is listed:** beside both primary views. It was first listed only under the tree (D65),
  and the owner then asked for it in the keyword view too (D76). Opening one there keeps the keyword view.
- **Edits:** save, rename, update to the current query and delete are all undo steps; saving under
  an existing name asks first.

- Proposed → taganize-design: `view.derived`, a §Saved query below the table; one line in `op.alias`,
  since a saved query is the first thing that stores old paths.
- wenmarks: BACKLOG D65, D76.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `view.saved-query` (CONSIDER), one line in `op.alias`. Changed on the way: the count does not always show a stale query (with an exclude it goes up), so a term that names nothing is marked; wenmarks does so since D115.

### 16. A row that is not a tag takes no tag edits

Applied (D66, D77; owner choice C3). Two kinds of row look like tag rows and are not:

- **A pivot row** merges several tags. It has no rename, move, drag or menu, because "which tag?" has
  no answer. Its bookmarks are edited as elsewhere. Each context of the pivoted keyword is a link to
  the real tag in the tree, which is where the tag edits are.
- **A saved query** sits in the tree's pane. With one focused, ⌘X, ⌘C, ⌘V and ⌘⌫ acted on the shown
  tag or the cursor's bookmark (D77). They now do nothing there; its own menu, Enter and F2 work, and
  the tree's arrow keys reach it (D68).

An empty pivot row also said "look in the child tags", a text written for tags (D75).

- Proposed → taganize-design: `view.derived` §Pivot (rows are not nodes; contexts lead to the nodes),
  and `references/interface.md` §Selection, menus and keys: a row that is not a node is outside every
  node edit, by key, drag and menu.
- wenmarks: BACKLOG D66, D68, D71, D75, D77.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `op.node-rows-only` (SHOULD), `references/interface.md` §Saved queries and pivot rows.

### 17. Clean-up counts the whole pool and says what is lost

Applied (D64). "Remove all empty tags" acts on every tag with no member anywhere below it, whatever
filter is on; a tag that is only empty *under the filter* must not go. The confirmation gives the
number of tags and how many carry a description, since a description is the one thing lost. It is one
undo step that restores tags and descriptions.

- Proposed → taganize-design: `op.cleanup-empty`: add "ignores the current filter" and "the
  confirmation counts the descriptions". One undo step already follows from `op.undo`.
- wenmarks: BACKLOG D64.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `op.cleanup-empty` (ignores the filter), `references/interface.md` §Undo and confirmation.

### 18. One order for resources; tag rows keep theirs

Applied (D79). The skill has no word on sorting. What worked, checked by the owner on desktop and phone:

- One choice (newest, oldest, title) for every resource list: node view, subtree mode, query result,
  pivot, inbox. It is kept per device.
- Child node rows stay first, by name, in every order.
- Title order needs a locale-aware collator. Code point order is not usable for Chinese titles.
- Not offered: manual order (the backend has no order per tag to store it in) and last updated (tag
  edits may change that time, so tidying could reshuffle the list; not measured).
- A new order keeps the cursor and the selection by identity.

- Proposed → taganize-design: `references/interface.md` §Node view. Ungraded: it does not change what
  a view lists.
- wenmarks: BACKLOG D79.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `references/interface.md` §Node view.

### 19. On a backend that stores tag strings, plan a batch against its own intermediate states

Applied (D83, D98). `op.node-ids` makes a rename touch one node. A hosted backend stores strings, so
the client has to turn that one edit into calls such as "rename tag X to Y" and per-resource writes.

- Merging `x/a` into `x` with `x/a/b` and `x/a/a/b` present sent two renames. The first one's output
  matched the second one's input, so both ended as `x/b`, and the app reported success. The call plan
  must be simulated call by call, with a per-resource write wherever a string made by an earlier call
  would match a later one.
- Ordinary random tests missed it. A property test over a very small vocabulary with repeated
  segments (`a/a/b`), undo and mixed selections included, fails on the old code.
- A bulk call is safe only when every resource it would match is in the edit, compared as the
  backend compares (Raindrop folds case).
- Looking tags up by scanning took seconds for one large move; an index took it to milliseconds.

- Proposed → taganize-design: `references/operations.md`, a §String-tag backends under `op.node-ids`:
  the local model keeps node IDs, the write plan is simulated, and its tests use a small repeated
  vocabulary. The skill's stated scope leaves out sync, so only this mapping belongs there.
- wenmarks: BACKLOG D83, D98; [core reference](../reference/core.md) §Call plans.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `references/hosted-backends.md` §Edits as calls. Changed on the way: reorder the calls first, and write per resource only where no order works.

### 20. Empty tags and descriptions need a home, and it can be lost

Applied (D9, D90, D104). `pool.empty-tags` is a MUST, but a backend with tags only on resources cannot
hold an empty tag, a description or a saved query. wenmarks keeps them in one reserved resource, the
Tag catalog. What that home needs:

- It is hidden from every view, count and form; its collection once showed in the add form (D9).
- Each write reads it first and changes only its own entries, so another device's entries survive, and
  keys an older client does not know stay.
- It can be deleted from outside. The client keeps its cached copy, asks once before rebuilding, and
  first looks for a copy another device has already made. Asking at every sync gave three dialogs and
  three catalogs (D90); treating "not found" as an ordinary error blocked every later write (D104).
- It has a size limit; an edit past it is refused before any call.

- Proposed → taganize-design: `references/model.md`, under `pool.empty-tags`: guidance for a backend
  that cannot store a node by itself.
- wenmarks: BACKLOG D9, D90, D104.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `references/hosted-backends.md` §A home for what tags cannot hold; shared writes and the rebuild are `wens-dev-principles` `sync.shared-record`.

### 21. Which optional rules one owner took up

Data for the CONSIDER grades, not a rule. On 2026-12-22 the owner went through the optional rules left
open (D62) and took `op.cleanup-empty` and, of `view.derived`, Pivot and Saved query. Not offered: Copy
(`op.fork`; the duplicate check would report the copy), aliases (`op.alias`) and the crosstab.
Facets and the timeline got no view of their own: keyword filtering and the date order serve for them.
Too little time has passed to say whether anything declined is missed.

- Proposed → taganize-design: one line in `references/interface.md` §Field evidence.
- wenmarks: BACKLOG D62; the MVP spec's rule coverage records each.
- Absorbed (2026-12-23): `taganize-design` 2.3.0 `references/interface.md` §Field evidence.

### 22. The tree and the keywords are filters that stack in one view

Applied (D134, [ADR 0008](../adr/0008-one-view-with-stacked-filters.md)). wenmarks followed `view.primary`
(MUST) with two views to switch between, the Tag tree and the keywords. After about 12 days of use the owner
found the switch not intuitive, and both layouts were rebuilt as one view (`a097f4c` desktop, `b5f6f94`
phone). What the one view needed:

- The list is what matches the place, the keywords, the text and the collection together.
- Keywords fall in three groups (must, any, exclude), not a chain of and, or and not.
- The counts of each part take in the other filters but not its own selection, and the selected place stays
  shown at 0.
- The box takes plain text; picked keywords are chips. A tag chip on a resource always opens its place.
- A saved query keeps every part in force, place and text included. `view.saved-query` stores only the query
  text (`025c447`).

Not tested: one owner, and the view went live on 2026-12-29, so there is no long use yet. The price is that
fragments and a second OR group can no longer be typed.

- Sent (2026-12-29) → taganize-design: correct `view.primary` (one view, tree and keywords as stacked filters) and
  `view.saved-query` (keeps every part); `references/interface.md` and the query reference follow.

### 23. Under direct listing, a filter says how many matches lie below

Applied (D134, `a097f4c`). With only direct members listed (`view.leaf-placement`), a text search at root lists
no bookmark while matches sit below, and it looks like no result. The agent proposed switching to the subtree
by itself; the owner refused, since a mode should not change unasked. A line over the list now gives the
subtree total with a button that lists all of it, and only the user changes the switch.

Not tested: how it holds up over long use; one owner.

- Sent (2026-12-29) → taganize-design: add the line and "never switch by itself" to `view.leaf-placement` /
  `view.subtree-mode`.

### 24. Interface code never splits or rejoins a path by `/`

Applied (D136 `c97caa0`, D137 `2b3da71`). The core escaped `/` in a name correctly, yet with a tag named `I/O`
the interface failed in three places: the breadcrumb opened another tag and took drops there, the 移除 button
showed half the name, and a top-level tag could be dropped on root, where it already was. Each had cut a
stored path at `/`, or built one from shown names. A crumb, a button or a drop target carries the stored path
or the node ID. The audit probe of `path.escape` reads the segment back in the tree and in a query only, so it
passes with all three faults present.

Not tested: on the real account; seen over the fake Raindrop only.

- Sent (2026-12-29) → taganize-design: extend the `path.escape` probe to crumbs, buttons and drop targets.

## Cases

- 2026-12-21, wenmarks: the owner's UX feedback after daily use since M2. It is the source of
  lessons 1–10 and of BACKLOG D36–D46.
- 2026-12-21, wenmarks: follow-up feedback while checking D36–D46 on the real account. It is
  the source of lessons 11–13, the additions to lessons 4, 6, 9 and 10, and of BACKLOG D47–D56.
- 2026-12-21, wenmarks: the owner asked for a name for child nodes and their rows (D57) and for
  ancestor crumbs as drop targets (D58); the additions to lessons 6, 11 and 12.
- 2026-12-21, wenmarks: the owner asked for 移除 in the detail panel (D59) and for a review of
  the UI words against the operation concepts (D60, D61); the additions to lessons 5 and 12 and
  lesson 14.
- 2026-12-22 and 2026-12-23, wenmarks: saved query, pivot, clean-up and sorting built and used
  (D62–D81), then the [code audit](../audit/2026-12-22-code-audit.md) and its fixes (D82–D106). It is
  the source of lessons 15–21 and of [local-first-client.md](local-first-client.md).
- 2026-12-29, wenmarks: the owner asked for one view in place of two, and it was built on desktop and phone
  (D134); D136 and D137 were found on the way. It is the source of lessons 22–24.
