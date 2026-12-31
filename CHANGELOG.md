# Changelog

## [Unreleased]

### 2026-12-31
- docs: D146 opened: follow `taganize-design` 4.0.0, plain tags and path tags
- docs: D146 has a plan, waiting for the owner: both kinds of tag, the account converted by a script first, a second click that clears the place, and rename everywhere
- docs: Raindrop's bulk rename keeps a leading `/`, checked on one throwaway bookmark
- feat: `scripts/slash-tags.py` puts `/` before every stored path tag; run on the account the same day (D146)
- feat: plain tags and path tags, `taganize-design` 4.0.0 (D146, ADR 0009). A path tag starts with `/` and has a place in the tree; a plain tag has none, comes first among the keywords, and its chip filters. With no place selected every bookmark is listed, and a second click on the selected row clears the place. 全部重新命名… changes a keyword in every tag, as one undo step. Health lists bookmarks with plain tags only, names of both kinds and tags stored without the leading `/`. Version 0.4.0

### 2026-12-30
- docs: update to repo-guides 5.13.0 (instructions v10: the pins name the pace the owner may set, `conduct.pace`; no new MUST; new SHOULD `docs.working-preferences`, `conduct.pace`)
- desktop: a button beside Tag tree and 關鍵字 folds or opens every branch or level, and its icon follows the state (D144); the first keyword level reads 第 1 層, in the four languages, on the phone too (D145). Version 0.3.0
- desktop: folding all folds the Tag tree to its root (owner), so its button follows whether root is open (D144). Version 0.3.1

### 2026-12-29
- design: page 26 shows a button beside Tag tree and 關鍵字 that folds or opens every branch (D144), and level 1 reads 第 1 層 (D145); not in the app yet
- docs: D144 and D145 opened with a plan: a button that folds or opens every branch in the left panel, and a shorter heading for level 1
- docs: update to repo-guides 5.11.0 (version stamps only; no new MUST, no template hunk applies; new SHOULD `conduct.route-work`)
- docs: lessons 22–24 and the one on messages outside git are absorbed (`taganize-design` 3.0.0, `repo-guides` 5.11.0); lesson 22 corrected on keyword counts and collections
- docs: harvest lessons through `7184a28`: one view with stacked filters, matches below under direct listing, `/` in names, and messages outside git, sent to the skill repo's inbox
- feat: version 0.2.0: the settings link to the privacy document, on desktop and phone (D131)
- fix: the heading of the collections reads 收藏集, without （篩選）, in all four languages (D142)
- fix: the version is raised on every deploy; `scripts/deploy` stops when it was not (D143)
- fix: desktop: the search bar fills the header up to the sync status on a wide window (D140)
- change: the menu of a search chip has no 拿掉, as × does it; the menu of a keyword in the list keeps it (D141)
- fix: the text of tag chips (D135) and of the selected destination and collection (D139) reaches a contrast of 4.5:1 in both themes, with a new colour role `accentOnSoft`
- fix: 描述… on a tag row of the list shows the description it has, also when its parent is closed in the Tag tree; saving no longer clears it (D138)
- fix: a tag whose name holds `/` is named whole on the 移除 button, and a top-level one is no longer dropped on root (D137)
- refactor: the keyword mode of the old search tab leaves the core and the client; the spec, ADR 0008, the reference and the phone's design pages show the one view (D134)
- docs: opened D138, 描述… can open empty from the list and clear a description on 儲存
- feat: one view on the phone: the tabs tag and 搜尋 become 書籤, with the text search, keyword chips and 只列這層 / 含子 tag on every level, a sheet to pick keywords, and the filters kept while another tab shows. The box no longer reads the query grammar (D134, step 7)
- fix: the breadcrumb of a tag whose name holds `/` opens that tag, and a drop on it goes there, not to a path split at that `/` (D136)
- docs: plan the one view on the phone and the fix of D136 (D134, D136)
- design: page 13 proposes the one view on the phone, for review (D134, step 7); not in the app
- design: the desktop pages show the one view: its left panel, search bar and places; every page says "tag" (D134, step 6)
- feat: a saved query keeps its place, keywords, text and 模糊 / 精確, and opens with them on the desktop and the phone; one whose place is gone names it (D134, step 4)
- feat: 標籤 is "tag" in 繁體中文 and 简体中文, on the desktop, the phone and in every message; the halves of a switch stay on one line (D134, step 5)
- feat: one view on the desktop: the Tag tree under root, the keywords in three groups (必須, 任一, 排除) and a text search stack as filters; keyword chips in the search bar, 模糊 / 精確, a line with 全部列出, and the switch kept per device. The box no longer reads the query grammar (D134, steps 1 to 3)
- docs: the one view is approved: ADR 0008, the spec and the plan (D134)
- docs: ADR 0008, spec and implementation plan proposed for the one view (D134); not in the app yet
- design: page 12 keeps the keyword chips in the search bar, and a chip shows its group by look, not by a word (D134); not in the app yet
- design: page 12 shows one view on the desktop, with the Tag tree and the keywords as filters that stack, keyword chips and text search (D134); not in the app yet
- feat: the levels of the keyword list in the left panel fold and open like a branch of the tag tree, by click and by key, and stay so on the device (D133)
- design: page 26 shows the levels of the keyword list folding like a branch of the tag tree (D133); not in the app yet
- docs: D133 opened with a plan: fold the levels of the keyword list
- feat: the destinations at the top of the left panel can be dragged smaller and scroll, which gives the tags more room; a double-click brings all five back (D132)
- design: page 10 shows the destinations in the left panel dragged small, with a divider under them (D132); not in the app yet. The glossary has **Destinations**
- docs: a plan for D132, the divider under the destinations; waits for the owner
- docs: opened D132, a divider and scrolling for the destinations in the left panel
- docs: the repo is public with a new history; D130 closed
- docs: the documents keep to the web client: other private repos, the owner's machines and former local hosting are removed, two audits moved out, ADR 0003 renamed
- docs: D130, a plan to publish the repo with a new history; waits for the owner
- docs: opened D130, the owner reconsiders making the repo public with a new history

### 2026-12-28
- docs: D129 closed; collecting from other services is not work of this repo
- docs: D127 closed; the first deploy with `cf` is live
- deploy: `scripts/deploy` publishes to `https://wenmarks.turkeyang.net` only, with `cf` and `cloudflare.config.ts`; the local service file and `wrangler.toml` are removed (ADR 0006, D127)
- docs: the owner keeps the repo private (D128)
- docs: the local service is retired (owner); opened D127, `scripts/deploy` publishes nothing without it, with a plan that waits for approval
- docs: making the repo public is evaluated (`docs/audit/2026-12-28-public-repo-evaluation.md`): only with a new history (D128)
- deploy: `scripts/deploy` also publishes the tested release to `https://wenmarks.turkeyang.net` (ADR 0005); the client gets security headers from `_headers`, and the wasm no longer names the home folder
- deploy: wrangler's `.wrangler/` folder is ignored, or the next `scripts/deploy` stops on it
- docs: hosting at `wenmarks.turkeyang.net` is evaluated (`docs/audit/2026-12-28-turkeyang-hosting-evaluation.md`)
- docs: the owner chose a public address published by `scripts/deploy`; the plan waits for approval

### 2026-12-26
- docs: update to repo-guides 5.7.1 (version stamps only; `docs.rewrite-compare` and `docs.adapted-source` apply to later changes)
- web: the app uses the JSX runtime of the design system, and the stylesheet part of `web/build.ts` is written again; nothing visible changes (D126)
- docs: plan for D126, the web app without the old scaffold code; waits for the owner
- design: the scaffold follows `ui-design` 1.3.0: `build.ts` and `jsx-runtime.ts` are replaced, the dark theme is kept, and the sheet colour behind the mock-ups now shows; opened D126, the web app still has a copy of the old runtime
- docs: update to repo-guides 5.6.1 (instructions v9): facts about the host or another repo are found through the host index
- docs: older Done rows of the backlog are in `docs/plan/BACKLOG-done.md`
- fix: the desktop status line shows how far a full comparison is (D125)
- docs: the repo is checked against `rust-crossplatform-app` 1.3.0 and the `sync` rules of `wens-dev-principles` 2.6.0 (D124); opened D125, the desktop status line has no percentage during a full comparison
- docs: `workstation.md` lists only what this repo requires; what the host offers is found through the host index (`AGENTS.md` names it)
- docs: update to repo-guides 5.5.0; the Development skills table says which version each skill was checked against
- docs: Firefox as a backend is checked again (`docs/audit/2026-12-26-firefox-backend-recheck.md`)

### 2026-12-25
- docs: 16 of the 17 lessons sent on this day are absorbed by the skill repo, one is declined
- docs: harvest lessons through `056b0bd`: colour roles across themes and testing against real services and browsers, sent to the skill repo's inbox; the third batch is marked sent
- docs: update to repo-guides 5.4.0; the push-and-deploy authorization moves to `AGENTS.md` under ADR 0004, `CLAUDE.md` is `@AGENTS.md`, and lesson state lines take the `Proposed → <skill>` form
- docs: third batch of lessons for the `wens-dev-principles` skill (`docs/note/sync-recovery-and-panes.md`)
- docs: that note keeps to what was seen (lessons 10 and 11)
- docs: D122 and D123 are closed, the owner's iPhone syncs; the unknown cause is watched
- docs: the owner's iPhone syncs by hand again on the deployed release (D123); it stays open for a day of use
- docs: D123's first part is deployed
- fix: a request the browser never ends no longer stops every later sync, and the phone's settings show the sync status, the last full comparison and a sync record to copy (D123; the cause on the iPhone is still open)
- docs: D123 (on the iPhone only the sync of a start works) is diagnosed
- docs: D122 is deployed
- fix: a sync that loses its connection goes on from the page it stopped at instead of starting over, and a sync after a large import reads only the changes, not the whole account (D122)
- docs: D122 (the phone's sync stuck on 連不上 api.raindrop.io) is diagnosed

### 2026-12-24
- feat: the tags, saved queries and collections in the left panel fold like sections in VS Code, with dividers to drag between them; long lists there keep their row height (D121)
- docs: D120 is deployed
- docs: D121 is deployed
- design: page 10 shows the left panel as folding sections, with dividers to drag (D121); not in the app yet
- fix: a deleted saved query no longer comes back after a reload when the browser could not write its cache: the write is tried again, and each start reads the Tag catalog by id (D120)
- test: `scripts/check-web` removes the browser profiles it makes, also after a failure or Ctrl-C; D120 (a deleted saved query comes back) and D121 (folding sections in the left panel) opened
- docs: D118 and D119 are deployed
- feat: the buttons that open and close the side panels are panel icons at the two ends of the top bar (D119)
- fix: the tag tree keeps its height in a short or zoomed window, and the whole left panel can be scrolled (D118)

### 2026-12-23
- test: the browser tests wait for what they expect, not for a fixed time (D114)
- test: filling a field waits for the browser's own autofocus (D117)
- docs: D116 is deployed
- fix: a click is no longer lost when a reply comes between its press and its release (D116); D117 opened: a test race with the browser's own autofocus
- docs: D116 is diagnosed: a reply drawn between the press and the release of a click loses it
- docs: D115 is deployed; D116 opened: a click right after a dialog closes can be lost in Safari
- feat: a saved query that names a missing tag is marked and says which, on desktop and phone (D115)
- docs: lessons 15–21 of the path-tag organizer note are in `taganize-design` 2.3.0; checking the app against it opened D115 (a stale saved query is not marked)
- docs: lessons 3–11 and 17–24 of the local-first client note are in `wens-dev-principles` 2.4.0; lesson 24 (a write that waited checks again) is new; D114 opened: some browser tests wait a fixed time
- fix: a delete, a tag edit or a catalog change that had to wait (rate limit, lost connection) reads again first, so it keeps what another device did meanwhile and never deletes a trashed bookmark for good (D113)
- fix: retrying an add whose answer was lost makes no second bookmark, and the tag catalog is created only once, also while Raindrop's search is behind (D110)
- docs: the spec says which change of the tag catalog can still be lost between two devices (D109)
- fix: a tag edit keeps the tags another device just set; each bookmark written one by one now takes 2 requests (D112)
- fix: a deleted bookmark does not come back, and a bulk tag change is not undone, while Raindrop's search is behind, also after a reload (D108, D111)
- docs: D108 and D111 reproduced; D108 can also remove tags on Raindrop. D112 opened: a single tag edit can remove a tag another device just set
- fix: a delete never removes a bookmark that is already in the trash, also while Raindrop's search is behind (D107)
- docs: the `sync` lessons (12–16) are in `wens-dev-principles` 2.2.0; checking the app against it opened D107, D108 and D109
- docs: lessons 1 and 2 of the local-first client note are in `wens-dev-principles` 2.1.1
- docs: draft of a `sync` domain for the `wens-dev-principles` skill (`docs/note/sync-domain-draft.md`)
- docs: second batch of lessons for the `taganize-design` and `wens-dev-principles` skills (`docs/note/`)
- fix: the page runs only its own scripts and connects only to Raindrop (D102)
- fix: the app downloads 0.55 MB at each start instead of 3.07 MB (D100)
- fix: a deploy runs all checks first, takes only committed files, and checks that the service answers with the new release (D101)
- test: the tests of a bookmark changed on another device no longer fail now and then (D106)
- fix: a tag catalog deleted for good elsewhere offers the rebuild, and one already rebuilt on another device is used (D104)
- fix: text typed in the search box stays when something else is clicked at once, and saving the query saves what was typed (D99)
- fix: on the desktop, the first click on a tag or a bookmark after using the search box works (D105)
- fix: an app left open notices bookmarks deleted for good once a day, and a batch skips them and says so instead of stopping at every retry (D97)
- fix: text typed in an edit field stays, with a message, when the bookmark changes on another device, and the phone's edit sheet says so when its bookmark is deleted there (D103)
- fix: a failed start shows the reason and a reload button instead of a blank page (D95)
- fix: the browser asks before a tab with an unfinished batch or unsaved text closes or reloads (D94)
- fix: unsaved edits stay through folder clicks, right-clicks, searches, tree keys, a turned phone, a narrowed window, a new language and a lost connection (D93)
- fix: a form or tag picker refused offline or by the core stays open with what was typed (D92)

### 2026-12-22
- test: browser tests of the desktop's and the phone's main paths, and tests of the request pace (D96)
- test: a browser test for each web bug of the audit fixed so far (D82, D84, D86-D91)
- test: browser tests of the web client in one command, `scripts/check-web` (D96)
- docs: plan for browser tests of the web client (D96)
- fix: a key typed as a stopped-batch dialog opens no longer drops the rest of the batch (D89)
- fix: a lost tag catalog asks once at a time and is rebuilt once (D90)
- fix: when two batches stop, each dialog retries or drops its own (D88)
- fix: an older record from a sync no longer overwrites newer tags or fields (D91)
- fix: deleting a bookmark during a full check no longer hides another one (D85)
- fix: a first sync that lost its connection goes on by itself, and nothing can be edited before it ends (D84)
- docs: plan for sync and batch interruptions (D84, D85, D88-D91); finding D103
- fix: saving a bookmark sends only the fields that were changed, so an edit made on another device is kept (D82)
- fix: merging or moving tags with a repeated nested segment no longer writes wrong tags to Raindrop (D83)
- fix: a cancelled tag drag no longer moves that tag when something else is dragged later (D86)
- fix: a request without an answer fails after 30 s instead of stopping all sync (D87)
- perf: planning a large tag move takes milliseconds instead of seconds (D98)
- docs: code audit of the whole repo; findings recorded as D82–D102
- fix: a phone tag level without bookmarks shows the sort icon greyed out and disabled instead of an empty place
- docs: the 7-day Home Screen check is closed; the owner accepts losing the sign-in and cache
- docs: the owner verified sorting the bookmark lists (D79)
- fix: the phone tag level's 只列這層 / 含子標籤 switch stays in place when the level has no bookmarks
- fix: the phone tag level drops the label beside 只列這層 / 含子標籤, which repeated the switch (D81)
- fix: Enter and Space press the button or link that Tab reached, instead of opening or checking a bookmark (D80)
- feat: sort every bookmark list by newest, oldest or title, one choice per device, desktop and phone (D79)
- design: sorting the bookmark lists, mock-ups (pages 29, 37) and plan (D79)
- docs: D79 opened to evaluate sorting the bookmark lists
- docs: the owner verified the D77 and D78 fixes
- fix: an empty click or Esc clears the row highlight and detail panel (D78); ⌘X/C/V/⌫ do nothing on a focused saved query (D77)
- docs: record D77 (tag chords on a focused saved query) and D78 (bookmark selection cannot be cleared)
- docs: the owner verified saved queries in the keywords view (D76)
- feat: saved queries in the keywords view too, pinned above the collections (D76)
- design: saved queries in the keywords view, mock-ups and plan (D76)
- docs: the owner verified saved queries and the Pivot (D65, D66); D76 proposed
- docs: the owner verified Clean up empty tags on the real account (D64)
- fix: undo on Health and Settings, ↑↓ into the saved queries (D67, D68)
- fix: saved query focus and phone update, pivot contexts, selection, Settings and empty state (D69–D75)
- docs: review findings on D64–D66 recorded as D69–D75
- feat: Pivot on a keyword, merging every tag that holds it into one tree, desktop and phone (D66)
- docs: handoff for D66 (Pivot) after D64 and D65; D68 opened
- feat: save the current query under a name; saved queries sync through the Tag catalog and can be renamed, updated, deleted and undone (D65)
- feat: Health can clean up all empty tags at once, confirmed and undoable (D64)
- design: mock-ups for Saved query, Pivot and Clean up empty tags (pages 28, 36), awaiting review; plan D64–D66 approved
- docs: D62 aligned (clean up empty tags, Saved query and Pivot to be offered; no Copy, no alias); implementation plan for D64–D66 awaiting approval
- docs: own use only (ADR 0003); public release, add-on, agent CLI and offline start dropped; D44 closed; D62 opened to align four optional taganize rules

### 2026-12-21
- docs: tag-organizer UX note marks every lesson absorbed (taganize-design 2.2.0, wens-dev-principles 2.1.0, tui-components 1.5.0)
- docs: design mock-ups use the D60 operation words (D61); tag-organizer UX note gains lesson 14 (one word per operation) and the D59/D60 additions
- feat: one UI word per operation across menus, hints, toasts and dialogs in all four languages; glossary gains Operations (D60)
- feat: the detail panel gains 移除「tag」 beside 儲存 and 刪除 at a tag, the same as Del (D59)
- docs: tag-organizer UX note adds ancestor crumbs as drop targets (D58) and the child tag / folder row terms (D57)
- feat: ancestor crumbs in the tree list header take drops for bookmarks, folder rows and selections (D58)
- docs: glossary gains Child tag and Folder row (D57)
- docs: tag-organizer UX note gains lessons 11–13 and the D46–D56 findings, for the taganize-design skill
- fix: a long tag no longer wraps the desktop list header; middle and last crumbs truncate with the full path as tooltip (D56)
- feat: side tree and detail panel collapse (⌘B / ⌥⌘B, header buttons) and resize by dragging, kept per device (D36)
- feat: multi-select folder rows with bookmarks, acted on as one batch and one undo step (D55)
- docs: V5 closed, undo verified by the owner (D46)
- docs: every finished task ends with push and deploy (owner rule)
- feat: undo and redo with ⌘Z / ⇧⌘Z and the toast's 復原 / 重做 button (D46)
- spec: undo design approved, decisions 1a–5a recorded (D46)
- spec: undo and redo design draft (D46)
- web: long tag chips truncate inside dialogs and the detail panel (D47)
- web, spec: a click on the list's empty space clears the selection (D54)
- web, spec: the side tree's + creates a child of the shown tag (D52)
- backlog: V4 closed by the owner; Done rows filed into Done
- web: clicking a bookmark row after a folder row picks the bookmark (D53)
- web, spec: a detail-panel tag chip opens its tag or toggles its path like a row chip (D50)
- web, spec: double-clicking a tree tag with children expands or collapses it (D51)
- web, spec: the 標籤 heading and the 標籤樹 crumb take tag drops to the top level (D48)
- web, spec: the detail panel shows the tag of a picked folder row (D49)
- design, web, spec: desktop menus on keywords and bookmarks, by right-click, ContextMenu or ⇧F10 (D39)
- core, design, web, spec: 只列這層 lists the child tags as folder rows before the bookmarks (D42)
- core, web, spec: tag chips on bookmark rows open the tag in the tree and toggle its rooted path in the keyword view (D38)
- design, web, spec: list header crumbs open each ancestor tag and the tree top (D41)
- backlog: D48, no root drop target in the side tree
- core, web, spec: linking a tag (⇧-drag, ⌘C/⌘V, 連結到…) is Link folder: subtags, empty tags and descriptions come along under the target, confirmed every time; `Session::members` removed (D45)
- web, spec: plain Del never deletes a bookmark: at a tree tag it removes that tag, elsewhere nothing; ⌘⌫ deletes (confirmed) in every view (D40)
- design, web: a bookmark row's tags take at most 45% of the row, so the title and domain stay readable (D37)
- design, web: side tree indents 16px more at every depth, not only the first four (D43)
- docs: owner UX feedback recorded as BACKLOG D36–D46 and the note tag-organizer-ux.md (lessons for taganize-design)
- backlog: owner decisions on D38, D40, D45, D46; D44 moved to Watching until it can be reproduced

### 2026-12-19
- backlog: D33 and D34 closed after the built-client check of four languages × three themes on desktop and phone; V4 opened for the iPhone status bar and real-account sync
- design, web: `dangerFill` colour role for filled danger surfaces (danger toast, pressed and hovered danger button, Inbox badge); dark `#cc4036` keeps white text at 4.82, light stays `#c4382f` at 5.31 (D33)
- web: host labels in 繁中, 简中, English and 日本語; 語言 and 主題 settings on desktop and phone; dark theme following the setting or the system, painted from `wenmarks.prefs` before load; toasts readable in dark (D33)
- core: core strings in 繁中, 简中, English and 日本語 chosen by the account setting or the browser; `SetLang`/`SetTheme` write `settings` to the Tag catalog keeping unknown keys; `Locale` intent; stopped-batch counts name the action (D33, D34)
- design, web: `accentFill` colour role for filled accent surfaces (primary button, checked box, selected tag); dark `#2f6bd8` keeps white text at 4.98 while accent text stays 4.79 on canvas (D33)
- design: dark app theme (`COLOR_DARK`, `theme-dark` class) with swatches on page 00; 語言與主題 settings on pages 25 and 33, the language menu open in dark, the phone language screen (D33)
- docs: spec §8.10 language and theme settings, synced in the Tag catalog (§4.1, §6, §8.7 amended); BACKLOG D33 acceptance
- docs: BACKLOG D33 records the owner's language and theme choices
- docs: BACKLOG closes the three M1 pending-verification rows (owner confirmed), opens D33 language and theme settings and D34 batch-count wording, keeps the desktop health layout (D35), notes the owner's stance on Raindrop terms
- web: a refused tag name frames the field in danger red while it keeps focus (desktop and phone); close D29–D32 after checks on the built client
- web: 連結 wording (+ 連結, 連結到…, ⌘C hints) and ⇧-drag to link; keyword sections 第 N 層 with related and dim levels on desktop and phone; refused tag names stay in the create and rename dialogs with the reason; health 重新命名… and 轉成 NFC… open the rename dialog (D29–D32)
- core: path.valid on new tag names (NFC, trimmed; refuses empty segments, control characters, leading - or +, a lone *, (untagged)), naming the segment; existing tags stay usable; health finding 名稱不合規 with 重新命名 or 轉成 NFC; keywords sectioned by tier with include, exclude, related, normal and dim levels, excluded keywords no longer pinned (D29, D31, D32)
- design: keyword sections by level and related levels (pages 20, 26, 30, 35); 連結 naming and ⇧-drag (pages 00, 01, 23, 31, 43); page 27 tag-name refusal; bad-name and NFC health findings (page 25) (D29–D32)
- docs(spec): pin taganize-design 2.1.0; tag names (§8.9 path.valid), 連結 naming and ⇧-drag (§8.8), keyword sections and related levels (§8.2), bad-name health finding (§8.6); open D29–D32

### 2026-12-18
- docs(backlog): close D25–D28 after checks on the built client
- feat(web): keyword rows join the shared query (click, ⇧-click, Enter, ⇧Enter; phone tap and long-press menu, 關鍵字 result switch); 只列這層 / 含子標籤 switch with subtree moves and removes on desktop and phone (D25, D27)
- feat(core): shared keyword query (`SetKeyword`, `query::marks`, `set_keyword`), comma separators, subtree mode (`SetSubtree`, `MoveWithin`, `RemoveWithin`, `Snapshot.under`) (D25–D27)
- docs(spec): phone 關鍵字 result switch and subtree switch placement (§8.1, §8.2)
- design: pages 26 and 35 for shared keyword query and subtree mode (D25, D27); shared Segmented, KeywordRow, PhonePlainRow, PhoneSearchHead
- docs(spec): pin taganize-design 2.0.0; keyword list and query share one query, comma separators, subtree mode (§8.1, §8.2); open D25–D28
- fix(core): a network error's stop dialog no longer claims nothing was written; pages 42 and 43 follow (D18)
- fix(core): the collection facet counts under the query alone, not its own selection (D2)
- docs: record the D2 and D18 diagnoses
- docs: rewrap a core.md line
- fix(core): the stop dialog and batch progress count bookmarks, not calls, and name the bookmark of a one-bookmark bulk call (D24)
- fix(web): 到設定 on the refused-token banner opens the token field ready to replace (D21)
- docs: close D22 and D23 (not reproduced)
- docs: record the D21-D24 diagnoses (D22 and D23 not reproduced)
- docs: record D24 (stop dialog without the bookmark title on desktop)
- fix(D20): 稍後 on a stopped batch drops it and its red progress toast; record D21-D23 from the M4.1e observations
- docs(M4): close M4 after the owner's iPhone check over Wi-Fi and cellular; release 20261218T081057Z-c121c2d
- feat(M4.2): Home Screen web app: manifest, icons from the tree glyph, apple web-app metas, viewport-fit=cover, .webmanifest MIME, dismissible 加入主畫面 banner in a Safari tab (page 34)
- feat(M4.1e): phone states (page 43): banner under the nav bar (first pull, refused token, offline, rate limit, sync error), rate-limit wait in the batch toast, full-screen connect, phone-size empty states
- fix(D19): the depth field no longer throws a page error on Enter (a nested redraw from the second `change`)
- feat(M4.1d): phone health as a findings list with a detail screen and one action, settings as an iOS grouped list (page 33); BACKLOG D19 (depth field page error, pre-existing)
- feat(M4.1c): phone Inbox select mode with 已選 N 個 · 加標籤, edit and add sheets, iOS action sheet for destructive confirmations and alerts for the rest (pages 11, 32)
- feat(M4.1b): phone `⋯` menus on tag and bookmark rows, long-press on a row outside its link, 移動到…/複製到… through a bottom-sheet tag picker (page 31)
- feat(M4.1a): phone layout at 700 px or less: tab bar, drill-down tag tree with the collection facet, search tab with keywords and list or tree results (pages 11, 30)
- docs(M4): M4.0 handoff in the MVP plan (phone layout at 700 px or less, no core change, no storage persist); BACKLOG Watching row for the 7-day check
- M3 closed: the real-account check (11 sandboxed steps against the deployed release — add, duplicate, Inbox tag, edit, rename, empty-tag create, move, merge, delete tag, delete bookmark, export) passed with no bug found; sandbox tags and bookmarks cleaned up
- D9 fix: the wenmarks catalog collection no longer shows in the collection facet or the add form's collection list
- D17 fix: checking a second row while a detail edit is unsaved is blocked like other moves; the note field keeps focus and text across a redraw, and a dropped edit is toasted instead of silent; a cut survives a no-op or refused paste and clears only once its move runs
- D16 fix: a typed tag path the core cannot accept, such as (untagged), shows its refusal and keeps the picker or dialog open instead of throwing
- D15 fix: dialogs that open without the owner asking (a stopped batch, a lost catalog) start on their later button, and focus never jumps into the next dialog's confirm
- D12-D14 fix: retrying a stopped batch runs a delta first and rechecks what is left, so a delete or add whose response was lost is not sent again (no permanent delete from the trash, no second copy) and tags other batches set since are kept
- D11 fix: with one checked row other than the cursor row, the detail panel shows the selection summary, so it shows what T and its buttons act on
- D10 fix: a detail edit can no longer be saved onto another bookmark when a batch or sync moves the cursor while a field has focus
- F1: a ✕ inside the search box clears the query and keeps focus there (design page 20 first); the box is a text field with the search key hint, so browsers draw no second clear button
- M3.6 Tag catalog and health actions: create empty tags (tag menu 新增子標籤…, sidebar ＋; design page 23 first), every health finding's button runs its operation (target picker with suggestions, delete confirmation, remove, query or duplicate list), `Session::bookmarks(ids)`; catalog refusal Watching row closed; D9 recorded
- M3.5 Add form: `Op::CreateBookmark` (one `POST`, the returned record enters the pool), `Session::duplicates(link)` (spec §8.5 normalization), the 新增 dialog of page 22 with live duplicates, tags through the picker and the collection (default Unsorted)
- M3.4 JSON export: `Session::export(now)` (spec §8.7: bookmarks by id without the meta raindrop, collections, the Tag catalog JSON), Settings → 匯出 downloads `wenmarks-export-YYYYMMDD.json`; host toasts now show at once
- M3.3 Edit and delete: `Op::EditBookmark` (title, URL, note; one `PUT`; non-http(s) links refused), the editable detail panel (E, Enter, ⌘Enter, Esc), edits kept across redraws and guarded against cursor moves, 刪除 through the core confirmation
- M3.2 Tag operations: the tag menu (right-click, ⇧F10) with rename (F2), move, merge, describe, cut, copy, paste and delete (⌫); Cut/Copy/Paste of bookmarks and tags; drag with ⌥ to copy; `Session::members`; the view follows a renamed, moved, merged or deleted tag; the first ⌘-click keeps the cursor row checked
- M3.1 Inbox triage: multi-select (Space, ⌘-click, Shift-click; Inbox checkboxes), the tag picker with completion (`Session::complete`), inline create and Tab for more tags, chips that remove a tag in the detail panel, the selection summary, and a done toast from the core when a batch finishes (`Edit::from_inbox`); `web/smoke/fake-raindrop.js`, an in-page fake Raindrop for browser checks
- M2 closed: the owner used the real account on desktop and iPhone; owner feedback recorded: F1 (one-click clear in the search box), next-version items for i18n and theme settings, tag tree and query filtering, and a browser add-on

### 2026-12-17
- fix(M2): web host review findings D3–D8: only http(s) links get an href or open; sign-out tells the core before clearing IndexedDB; serve.ts answers a malformed path with 400 and never shows the development error page; keys ignored while an input method composes; focus kept across redraws, one focus ring; escaped tags shown unescaped in chips and the breadcrumb
- docs(M2): BACKLOG D3–D8, findings of the M2 web host review (javascript: links, sign-out race, serve.ts error page, IME keys, focus on redraw, escaped tag chips)
- feat(M2.4, M2.5): `web/serve.ts` (static, no-store, wasm MIME, no path escape), `scripts/deploy` (release folder, leak check, `current` symlink, service restart)
- docs: BACKLOG D2, collection facet counts under a selected collection
- feat(M2.3, M2.7, M2.8): web build (`scripts/build-web`, `web/build.ts`, build stamp) and the read-only client: connect, shell with tree, keywords, query and filtered tree, Inbox, collection facet, read-only detail, health list, settings, offline, empty states, dialogs and toasts; sync wiring with IndexedDB, the rate limiter, focus, online and timer ticks; checked in headless Chromium against a stubbed Raindrop
- feat(M2.2): web scaffold: package.json (esbuild, TypeScript, Tailwind 4.1.18), tsconfig, the serde mirror `types.ts` with a snapshot-key guard in the smoke test, `http` (only token reader), `limiter`, `idb`, host strings, design components; the snapshot gains `sync`, `reconcile_calls`, the banner `meter` and the keyword `term`
- docs(M2.1): design handoff list for the web host; Raindrop CORS checked from the localhost origin
- feat(D1): health check "one keyword at more than one place" (同一關鍵字在多處) replaces facet-root reuse; covers `path.facet-roots` and one keyword under several roots; spec §8.6 and the design sample follow
- docs(M1): close BACKLOG M1 with its evidence; three M1 assumptions moved to pending verification for M2; README status
- feat(M1.11): wasm surface `wenmarks-ffi` (`new`, `dispatch`, `snapshot` through serde-wasm-bindgen), built by wasm-pack without wasm-opt; Bun smoke test on the built wasm runs the session script and loads 10,000 bookmarks in 68 ms; `scripts/check-core` builds the bundle and runs the smoke test
- feat(M1.10): Session with intents, a snapshot and once-only effects (request, persist, toast, confirm); time only through intents; writes before reads, 429 waits, 401 banner, stopped batches with retry, lost-catalog dialog; zh-TW strings module from the design pages; headless scripts against the Raindrop model, serde round trips, no-token check
- feat(M1.9): sync and write batches: first pull, delta over `0` and the trash with the last day re-read, reconcile, Tag catalog read-modify-write with a lost-catalog warning and confirmed recreation; batches start with a delta, apply only confirmed results, stop at the first failure and resume; estimates over 20 requests; tested against an in-memory Raindrop model
- feat(M1.8): Raindrop backend: capabilities as planned requests and response parsers with zh-TW errors (429, 401, malformed), rate-limit headers, and the spec §7.6 call planner with bulk tag calls checked against the edit and per-bookmark updates for case variants and missing capabilities; fixture tests on the M0 recordings
- feat(M1.7): health view: the nine checks of spec §8.6, each finding with its one offered operation; link normalization for duplicates; reference health hand case replayed
- feat(M1.6): operations planned as edits (copy, move, remove, create, describe, rename, move with subtree, merge, delete tag, delete bookmarks) with zh-TW refusals and no half edits; emptied tags kept by a catalog entry in the same edit; Tag catalog JSON v1 with the 10,000-character budget; reference `check_known` cases ported to `tests/taganize_cases.rs`; random operation sequences verified
- feat(M1.5): views: tree and drill-down rows with distinct counts and leaf placement, filtered tree, flat keywords, Inbox newest first, collection facet ANDed with the query; the meta raindrop is kept out of the pool; `scripts/check-core` also runs rustfmt and clippy
- feat(M1.4): query: keywords, exclude, include, rooted, fragment, OR, quotes, `(untagged)`, full case folding; proptest against a linear scan
- feat(M1.3): pool and trie: records and catalog entries are the truth, the trie with direct and subtree roaring bitmaps and keyword unions is kept equal to a rebuild (`Pool::verify`); synthetic pools of 10 to 10,000 bookmarks and random upsert/remove sequences verified
- feat(M1.2): path tags: strict parse for typed paths, lenient parse for stored strings, escaped format, segment interner with full case folding; proptest round trip; `docs/reference/core.md`
- feat(M1.1): Rust workspace (edition 2024) with `wenmarks-core` and `wenmarks-ffi`; `no_fs_gate` forbids I/O and clocks in core runtime code; `scripts/check-core`; ADR 0002 core and host stack; workstation Rust row; `/target/` ignored
- docs(M0): owner's Raindrop app check passed, pending-verification row cleared; the two run logs
  holding an owner link moved to the macOS Trash
- fix(M0): probe sanitizer keeps only values the probe wrote (it had kept an owner link containing
  `wenmarks`), maps `collection.oid` and `sort`, keeps dropped fields' JSON types; feat(M0): probe
  `record` mode writes 16 sanitized fixtures plus a hand-written 429 to
  `crates/wenmarks-core/tests/fixtures/raindrop/`; leak check 0; BACKLOG M0 closed, owner's app
  check pending
- docs(spec): apply M0 probe answers, owner approved — §4 `/tags` folds case; §4.1 catalog link
  `https://wenmarks.invalid/tag-catalog` without `pleaseParse`; §5 `append_tag` over collection
  `0`, case-variant rule kept, lowercase rate-limit headers; §7.3 delta also over `-99`; §7.4
  second bucket of 60 for `/tags`; §7.6 Copy costs 1; §11 points to the answers; plan M1.9 follows
- docs(M0): live Raindrop probe run (60 approved write calls, cleaned up to the trash); spec §11
  Q1–Q6 answered in the Raindrop reference (`/tags` folds case, bulk `PUT /raindrops/0` works,
  trash bumps `lastUpdate`, `https://wenmarks.invalid/tag-catalog` kept as sent); run record and
  proposed spec changes in `docs/audit/2026-12-17-raindrop-probe.md`
- feat(M0): `scripts/check-no-token.py` (token leak count) and `scripts/raindrop-probe.py` (read
  run, guarded write probe with dry-run call list); read run done: general rate limit observed as
  240 with lowercase `x-ratelimit-*` headers, `/tags` limited separately to 60
- docs(T3): close T3 — owner approved the MVP implementation plan; BACKLOG rows M0–M4 opened from
  its "Done when" lines; spec §2, §9, §10, §13 amended (HTTPS moved to M2, serve command
  answered); Watching re-read moved to M3.6
- docs(T3): draft MVP implementation plan `docs/plan/2026-12-17-mvp-implementation.md` — M0 live
  probe and leak check, M1 core step by step, M2–M4 by task; Bun no-store server serving a
  deployed release; waiting for the owner's approval
- chore(secrets): `secrets/` gitignored for owner-written env files (`secrets/raindrop.env`,
  `RAINDROP_TOKEN`); agent rules in `docs/reference/secrets.md`, pointed to from
  AGENTS.md, CONTEXT and the reference index
- docs(T2): close T2 — `design/` row in CONTEXT, README points to the mock-ups and T3, BACKLOG T2
  moved to Done, the undrawn Tag-catalog space refusal added to Watching; spec §8.6 now leaves
  untagged bookmarks to the Inbox count instead of naming them as a health check, as the owner
  decided in S2
- design(T2 S4): states — no-token connect screen and first-pull progress banner (40), offline
  read-only with disabled edit controls and four list empty states (41), rate-limited batch wait,
  write-failure dialog with retry of the rest, Tag-catalog-lost rebuild confirm and token-refused
  banner (42), the same states on the iPhone (43); new components `Banner`, `Meter`,
  `EmptyState`, `PhoneAlert`, read-only `TopBar`/`DetailPanel`/`TagsField`, `offline`/`alert`/`key`
  icons; pages 25, 33 and 34 reuse `Meter` and `Banner`. Owner decisions: offline keeps `⋯` menus
  with every item disabled; write failures never retry on their own while a 429 waits and resumes;
  「稍後」on a lost Tag catalog asks again at the next sync; the first-pull banner shows on every
  tab until the pull ends; the Tag-catalog space refusal is drawn once a tag-description UI exists
- design(T2 S3): iPhone pages — tag root with collection facets and the ＋ add entry, keyword
  search with list and filtered-tree results (30), bookmark `⋯` menu and long-press (title
  long-press left to the iOS link preview), tag menu, 移動到… sheet (31), Inbox tagging sheet,
  edit and add sheets, action-sheet delete confirm (32), health findings and grouped settings
  (33), Safari-tab 7-day banner and Home Screen icon (34); new or extended components
  `PhoneSheet`, `PhoneLevel`, phone sizes of `TagPicker`/`TextField`/`TagsField`/`Toast`, `share`
  icon; shared sample data `FINDINGS`, `RUST_CHILDREN`, `AT_RUST`. Owner decisions: the phone
  bookmark menu is 編輯…/移動到…/複製到…/移除「tag」/刪除書籤…; the tag menu swaps cut/copy/paste
  for 移動到…/複製到…; collections sit at the bottom of the tree root and add opens from ＋ on
  the tree tab; the Safari-tab banner can be dismissed and returns on the next Safari open
- design(T2 S2): desktop pages — keyword sidebar and filtered tree for a query (20), Inbox
  multi-select tagging (21), add with duplicate-URL warning and delete confirm (22), drag move
  and tag context menu (23), delete-tag and batch-call confirms (24), health findings and
  settings (25); new shared components `DesktopShell`, `DetailPanel`, `Dialog`, `Toast`,
  `CallNote`, `TagsField`. Owner decisions: the desktop tree lists only bookmarks tagged exactly
  at the selected tag (`view.leaf-placement`, same as the phone); the health view leaves
  untagged bookmarks to the Inbox count instead of listing them again (spec §8.6 still names
  untagged as a check; wording to align at T2 close-out)
- design(T2 S1): ui-design system scaffolded in `design/` (template 1.1.1) — light zh-TW theme
  tokens, shared components (buttons, path-tag chips, tree rows with move/copy drop states,
  bookmark rows, query bar, fields, menu, tag picker, desktop and iPhone chrome) on two
  design-system pages; layouts chosen by the owner: desktop three panes (sidebar, list, detail
  panel), iPhone bottom tab bar
- docs(spec): keep only wenmarks facts in the approved spec; no design change
- docs(spec): approve the MVP spec; close BACKLOG T1, open T2 (ui-design mock-ups for desktop and
  the iPhone 12) and T3 (implementation plan with the M0 probe and serve command); README points
  to the spec
- docs(spec): MVP spec draft after a grilling session — terms unified (Bookmark, Path tag, Tag,
  Keyword, Tag catalog, Inbox, Collection; glossary updated); Tag catalog re-read before each
  write, warned and rebuilt from cache when lost; emptied tags kept in the catalog; case variants
  renamed per bookmark until probed; Inbox triage leads M3; desktop Firefox, phone
  iPhone 12 as a Home Screen web app over HTTPS in M4 (WebKit 7-day storage
  cap); `⋯` menu on the phone; Raindrop reference records
  that tags keep case (owner test)
- docs(backlog): watch a public release — Raindrop API terms (extend yes, replicate or replace
  no, ask first), OAuth server, HTTPS hosting, ADR 0001 decision 4; triggered when the owner
  decides to publish, re-read after MVP M4
- docs(spec): draft the MVP spec `docs/spec/2026-12-17-mvp.md` (T1 stays open until the owner
  approves): Rust core with effects executed by the web host, Raindrop backend interface,
  IndexedDB cache, delta sync and id reconcile, meta raindrop for empty tags and descriptions,
  tree, flat, inbox, collection facet, health, bookmark add/edit/delete, JSON export, milestones
  M0–M4; Raindrop reference notes that bulk writes do not accept collection `0`
- chore(guide): finish the repo-guides 5.2.0 update — template markers (instructions, context,
  backlog, workstation) restamped `@5.2.0` and the AGENTS.md Guide line set to 5.2.0; no rule or
  template text changed, no new MUST to pin
- docs(context): record the development skills to load once development starts:
  rust-crossplatform-app, taganize-design, ui-design
- docs: re-pin to repo-guides 5.2.0 (5.1.2 nest-only, 5.1.3 work-only, 5.2.0 new SHOULDs conduct.sync-on-touch/conduct.backup-ledger — none apply here, no new MUST, no template change)
- chore: init repo with repo-guides 5.1.1 (dev profile), seeded from an earlier bookmark backend evaluation: ADR 0001 Raindrop.io first behind a pluggable backend, Raindrop API reference, workstation survey, BACKLOG T1 (MVP spec)
