# Local-first web client

What building and auditing a local-first web client showed about typed text, pointer events,
sync and verification, gathered to feed back into the `wens-dev-principles` skill (checked against
2.1.0). Lessons about the tag model are in [tag-organizer-ux.md](tag-organizer-ux.md).

Every lesson is **Applied** in wenmarks unless it says otherwise. Its **Proposed** line names the
principle it corrects, extends or adds; "new" IDs and grades are suggestions. An **Absorbed** line
replaces it once a skill has taken the lesson in (all of them, 2026-12-23).

## Corrections to the skill

### 1. Clearing the selection must look cleared

2.1.0 took in the first version of this (D54): a click on empty space clears the selection, the cursor
stays highlighted, and the detail panel keeps its item. In use the owner reported that the selection
*could not be cleared* (D78): with one row highlighted and its detail shown, nothing had visibly changed.

Now an empty click or Esc removes the row highlight too and empties the detail panel. The keys that act
on a row do nothing until a row is picked. The position is remembered: ↑ or ↓ brings the highlight back
where it was.

- Absorbed (2026-12-23): `wens-dev-principles` 2.1.1 `list-selection-model.md` §4 Clear all, and an
  exception in `ui.focus-visible`. Only for lists whose detail panel follows the cursor; other lists
  keep the cursor.

### 2. A background refresh is not a reason to clear the selection

`list-selection-model.md` §Edge cases says a data refresh clears both sets, because indices may have
changed. The same file keys items by a stable ID, and `ui.confirm-destructive` asks to restore
selection by identity on every reload. In a client that syncs every few minutes, clearing would throw
away a selection the user is still building. wenmarks drops only the rows that left the list, and
clears all only when another list is shown.

- Absorbed (2026-12-23): `wens-dev-principles` 2.1.1 `list-selection-model.md` §Edge cases (data
  refresh), tests 7 and 8. The skill adds what happens to the anchor of a Shift-selection in progress.

## Typed text

`ui.keep-work` (MUST) covers a failed paste and a cancelled add. Many findings were typed text lost in
ways it does not name. Lessons 3–6 became the deep reference `ui/typed-text.md`.

### 3. A form closes when the operation is accepted, not when it is confirmed

Five forms closed first and ran the operation after, so a refusal (offline, too long, invalid) lost
the text (D92). Run it first, close on acceptance, and otherwise stay open with the text, the focus
and the reason.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.typed-text-survives` (MUST) and `ui/typed-text.md` §1.
  A new ID, since `ui.keep-work` covers failures only.

### 4. Guard unsaved text at the one place every move passes

Guards had been added per gesture, and each new gesture was a new hole: a folder row, a right-click, a
search, tree keys, a view switch (D93). The guard now sits where intents are dispatched. Four causes are
not gestures and need their own answer:

- A layout change (a turned phone, a narrowed window) or a language change that rebuilds the page waits.
- A lost connection leaves the fields in place instead of turning them into plain text.
- Closing or reloading the tab asks first, also while a batch runs (D94). iOS Safari has no such question.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui/typed-text.md` §2.

### 5. A draft belongs to one record, and knows its own echo

- The field carries the record's ID, and saving goes to that ID, never to "the current row": a sync that
  moved the cursor had saved a title onto another bookmark (D10).
- When the record changes elsewhere, the typed text stays and a message says so; when it is deleted,
  the message says that (D103).
- The page's own save coming back is not a change from elsewhere. Compare with what was last sent, after
  the same trimming, or the user reads "not saved" about text that was saved.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui/typed-text.md` §3.

### 6. Debounced input is flushed by whatever reads it

A search ran 200 ms after the last key. A click within that time restored the old text, and "save this
query" stored the old one (D99). Text waiting for a debounce is state: a redraw leaves it alone, and every
action that reads or changes the value runs it first. Esc and the clear button discard it.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui/typed-text.md` §4.

## Pointer, focus and keys

### 7. No redraw between press and release

Pressing the mouse outside a text box blurred it; the blur redrew the list; the pressed row was replaced;
the browser sent no `click`. The first click after every search did nothing (D105). Work caused by the
blur, and timers that come due during a press, wait for the release.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `pointer-ui-gotchas.md` item 22.

### 8. A drag source that is redrawn never says the drag ended

The redraw for the drop highlight removed the dragged row, so `dragend` never reached `document`. The
cancelled drag stayed armed, and dragging selected text later moved the first tag (D86). Listen on the
source node as well, and start every `dragstart` by clearing the last drag, whatever is being dragged.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `pointer-ui-gotchas.md` item 23.

### 9. A dialog nobody asked for gives no button the focus

A dialog opened by a failure in the background arrived while the user was typing. With the primary button
focused, Enter confirmed it (D15). With the cancel button focused, a space pressed "Later" and dropped the
rest of a batch (D89). Focus now goes to the dialog box itself, where Space, Enter and Esc do nothing; Tab
reaches the buttons. After an answer, the focus does not carry over into the next dialog.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.unasked-dialog` (MUST). Keys that do
  nothing are one way; Esc may close when nothing is lost.

### 10. Keys follow what is focused, not the pane that was last active

One mistake appeared three ways: list keys acted on a bookmark while a saved query had the focus (D69,
D77), and Enter on a button reached by Tab opened the bookmark under the cursor (D80). Check the focused
control first, then the pane. After a mouse click on a button, the keys go on belonging to the list.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.keys-follow-focus` (MUST).

### 11. A control does not move when the list is empty

A switch jumped sideways when its neighbour, the sort button, disappeared on an empty list (D79 follow-up).
Show the neighbour disabled when others sit beside it. Hide it only when it stands alone.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.controls-stay-put` (CONSIDER).

## Sync and writes

2.1.0 had no domain for a client that keeps a local copy of remote data. `wens-dev-principles` 2.2.0 adds
`sync` (2026-12-23), from lessons 12–16 through [sync-domain-draft.md](sync-domain-draft.md), and 2.4.0
adds lesson 24. Lesson 17 went to `ui`.

### 12. Send only what the user changed

Editing the title sent the title, the link and the note, so a note written on another device was erased
(D82). Send the changed fields only, on a retry too.

- Absorbed (2026-12-23): `wens-dev-principles` 2.2.0 `sync.changed-fields` (MUST).

### 13. A retry checks again; it does not resend

After a network error the request may have landed. Resending blindly created a second copy (D12), deleted
for good something that was only in the trash (D13), and overwrote newer tags (D14). Sync first, drop
what is already in place, and carry only the user's own difference onto the current value. Until that is
known, the message says "not certain it was written", not "nothing was written" (D18).

- Absorbed (2026-12-23): `wens-dev-principles` 2.2.0 `sync.retry-rechecks` (MUST). The skill adds
  that the check must not lag behind the writes; wenmarks does so for deletes (D107) and adds (D110).

### 14. Missing from a listing does not mean deleted, and older does not win

- A delete between two offset pages shifts the rest, so a full listing missed a live record and the cache
  dropped it (D85). Ask for that record by ID before removing it.
- A listing can return an older copy than the cache holds; compare the update times (D91).
- A record that is really gone is skipped, and the user is told, instead of stopping the batch at every
  retry (D97).

- Absorbed (2026-12-23): `wens-dev-principles` 2.2.0 `sync.absence-is-not-deletion` (MUST),
  `sync.never-older` (MUST) and `sync.skip-gone` (SHOULD). wenmarks missed two cases of the second,
  fixed the same day: a bulk change after a reload (D108) and its own delete (D111).

### 15. No writes until the first load is complete

One network error ended the first load for good, while editing was already allowed on the partial copy.
Deleting a tag then counted only what was loaded (D84). The load goes on from the page where it stopped, and
writes wait for its end. The write gate and the load's own gate are separate, or the load blocks itself.

- Absorbed (2026-12-23): `wens-dev-principles` 2.2.0 `sync.complete-before-write` (MUST), only for
  operations that count or change a whole set.

### 16. Every wait has an end, and every periodic job runs without a restart

- One request that never settled stopped all sync until a reload (D87). Each request has a deadline that
  turns it into an ordinary network error.
- The daily full check ran only at start, so an app left open for days never ran it (D97). Check what is due
  at focus, at reconnect and on the timer.

- Absorbed (2026-12-23): `wens-dev-principles` 2.2.0 `sync.deadline` (MUST) and
  `sync.due-while-open` (SHOULD).

### 17. A pending question carries its own subject

A single "stopped batch" slot meant that the second failure replaced the first, and both dialogs retried the
second (D88). A condition checked at every sync asked again at every sync (D90). Each dialog holds the work it
asks about, and one condition has at most one open question.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.dialog-owns-subject` (MUST).

### 24. A write that had to wait checks again

A delete asked for its bookmark, then waited out the rate limit, and went out on the old answer: a bookmark
another device had trashed meanwhile was removed for good (D113). The same wait could drop another device's tags
or catalog change. It had two forms: the `429` in the core, and the web client's own limiter, which held the
request back when no calls were left. The core now reads again after a `429`, a
lost connection, or a request held back for over 2 s.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `sync.recheck-after-wait` (MUST).

## Start and delivery

### 18. A failed start says so, even when the app's code never arrived

A missing script, a wasm error and a refused database each left a blank page (D95). An error handler inside the
app cannot report that the app did not load, so the message and the reload button live in the HTML page.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `ui.start-failure` (SHOULD).

### 19. Ship the build that was tested, and ask the service what it serves

The deploy script ran no checks and accepted uncommitted files; `git describe --dirty` does not see untracked
ones (D101). Now it stops on either, runs all checks, stops if the tree changed meanwhile, ships that same
build, and passes only when the running service answers with it.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `debug.ship-tested-build` (SHOULD).

### 20. A security policy goes into the test build

The Content-Security-Policy is in the page the browser tests load, and any violation fails the test (D102). So
the policy cannot fall behind the code unnoticed. One more test injects a script, a handler, an image, a form and
a beacon, and fails on a build without the policy.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 inside `debug.ship-tested-build`.

## Verification

### 21. A regression test has to be seen failing

Every browser test of a fixed bug was run against the release from before the fix and had to fail there. For the
main paths, 26 handlers were removed one at a time and each removal had to be noticed (D96).

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `debug.test-seen-failing` (MUST).

### 22. Fix the class, not the reported path

Diagnosis before each fix widened most findings: "two forms" were five (D92), "five ways to lose an edit" were
ten (D93), and one failing start was three (D95). List all paths to the same outcome before planning the fix.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `debug.enumerate-siblings` (SHOULD).

### 23. A flaky test is a finding until it is traced

A test failed in 3 of 264 runs under load. The filed guess was a late message. The trace showed that the message
never came: a sync asked for during a running sync is ignored, by the app too (D106). The test now waits for a sync
that started reading after the change, and the limit is written down. A longer timeout would have hidden it.

- Absorbed (2026-12-23): `wens-dev-principles` 2.4.0 `debug.flaky-is-a-finding` (SHOULD).

## Evidence limits

One app, one owner, one backend (Raindrop.io), Chrome and WebKit on one Mac. Most sync findings were reproduced
against a fake server and not on the real account; the BACKLOG row of each says which. D86's `dragend` listener
has no test.

## Cases

- 2026-12-18 to 2026-12-23, wenmarks: D10, D12–D15 and D18 from the write features; D69–D81 from review and
  daily use; D82–D106 from the [code audit](../audit/2026-12-22-code-audit.md) and its fixes; D107–D113 from
  checking the app against `sync`. Evidence for each is in the [BACKLOG](../plan/BACKLOG.md).
