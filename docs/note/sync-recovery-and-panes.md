# Recovering syncs and side panes

What a local-first web client showed between 2026-12-23 and 2026-12-25 about syncs that stop halfway, faults
only the owner's phone shows, and a side pane with several lists. Gathered to feed back into the
`wens-dev-principles` skill (checked against 2.4.1). The batch before is in
[local-first-client.md](local-first-client.md).

Every lesson is **Applied** in wenmarks. Its last line names the rule that took it
up, or why it was declined.

## Sync

### 1. Every long read goes on from where it stopped, not only the first load

`sync.complete-before-write` lets an interrupted *first* load resume. The later syncs started over after one lost
request (D122). A full comparison of 9,563 bookmarks is about 192 requests, so on a connection that loses one in
eight it practically never ends, and each new try makes the same requests again.

- A lost connection or a 5xx keeps the job and its page. It goes on after 30 s, or at once when the app comes to
  the front, the connection returns, or the user asks.
- Any other refusal still ends the job.
- The list may have moved while the job waited, so `sync.absence-is-not-deletion` matters more here.
- Test it with a lossy server and enough pages: one lost request in a list of one page proves nothing.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.bounded-reads`, as SHOULD: a short read may start over

### 2. An error is shown until work goes on, then it goes

連不上 stayed on the screen although a later sync was under way, and signing out seemed to be the only cure (D122).
An error is the state of the last attempt. It goes when the job goes on, and comes back if that fails too.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.status-visible`

### 3. An incremental sync stays short after a bulk change

The delta asked for everything changed since the day before the last sync, because the server filters by whole
days. After an import had touched all 9,563 bookmarks, every delta was the whole account again, about 192
requests, for as long as that day was in range (D122). It now lists the latest change first and stops an hour before
the last sync. Over the real account a delta then took 2 requests.

- The margin covers a lagging search and a wrong clock. What falls outside it is left to the daily full
  comparison; write that down.
- When the order is not documented by the server, one record out of order must not end the listing.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.bounded-reads`

### 4. The deadline belongs to the app, not only to the platform

Extends lesson 16 of the batch before. Each request had `AbortSignal.timeout`, and still one request whose promise
never settles stopped every later sync until a restart: the "busy" flag was cleared only after the `await` (D123).

- Keep the end time as a wall-clock value beside the request. Check it on the regular tick and when the app comes to
  the front, because a phone suspends timers in the background.
- Past it, free the queue first, then abort. An answer that comes later is ignored by the request's identity.
- An answer that arrived while the app was suspended gets a short grace (1 s) before the request is given up.
- With the browser's own timers and a request that never ends, the built client reported the failure after 38 s
  and had synced again after 73 s.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.deadline`, extended

### 5. A failed write to the local copy is a sync fault too

A saved query was deleted on the server, but the browser had not written its cache. After a reload the old copy
came back, and since the server's search was behind, the sync confirmed it (D120).

- A local write that fails is kept and tried again, in order. Order matters: an older write must not land after a
  newer one.
- At a start, the record that holds many entries is read by its ID, not through the search.
- That the owner's cache write had failed is inferred. The fault was reproduced in a browser made to refuse writes.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.local-write-fails`

## Status and diagnosis

### 6. "Sync now" shows that it ran, and how it ended

The owner reported that the button did nothing. The phone showed only the time of the last sync, so running, failed,
ignored and "done, still *just now*" all looked the same, to the owner and to the one looking for the fault (D123).

- Show the state on its own line: running (with a percent when the total is known), unfinished with the reason, done.
- A quick sync and a full comparison are different promises, so each has its own last time.
- A phone layout that leaves out the desktop's status bar has to show the same facts elsewhere.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync.status-visible`

### 7. A fault only the user's device shows needs a record that survives the restart

`debug.diagnostic-channel` describes a ring in the session. Here the restart cured the fault, so an in-session ring
would have been empty by the time anyone looked (D123). What the record needs:

- It is stored on the device, bounded (100 lines), and one tap copies it, with the version and the browser's name.
- It holds events as well as requests: start, front and background, connection, taps on the sync buttons. Without
  them, a gap could be a suspended app or a stuck one.
- A request is written when it goes out, so one that never ends shows as "no answer".
- Repeats are merged into one line, or a long listing pushes out what matters.
- No token, no search text, no content. An error message can repeat a header, so those keep only the error's name.
  Signing out clears it.

It has not yet explained a fault: it was built for this one, which has not come back.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `debug.diagnostic-channel`, extended

### 8. "It works now" closes the symptom, not the cause

After the deploy the owner's phone synced again. The deploy also meant a restart, which had always cured the fault for
a while, and the suspected cause was reproduced only against a fake server. One answer from the owner had already
weakened it: after some time an error *did* show, so his requests ended as failures and did not hang (D123).

- Before choosing a fix, ask the question whose answer separates the candidates ("does it ever show an error?").
- Close with what was seen, name the cause as unknown, and leave a watch item with its trigger and the evidence to
  collect.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `debug.cause-unproven`

## Side panes

### 9. In a stack of lists, each one keeps a minimum height, then the whole pane scrolls

`ui.panes-adjustable` covers widths. In the left pane the tag tree was the flexible part and the lists below it were
not, so with 15 collections and 6 saved queries in a 1440×900 window the tree was 42 px high at 125 % zoom and 0 at
150 % (D118). The most important list was the one that vanished.

- Give every open section a minimum (three rows, or all it has). When the minimums do not fit, the pane scrolls.
- Zoom is a smaller window: test 125, 150 and 175 %, with full lists.
- Rows need a fixed height that may not shrink. In a flex column, a list longer than its section squashed its rows
  instead of scrolling (D121).

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `ui.stacked-lists`

### 10. Several lists in one pane are folding sections

How much room each list deserves depends on its length and on the work at hand, so a fixed split keeps being
wrong. Sections that fold, with a divider to drag
between open neighbours, as in VS Code, let the user decide (D121; the owner asked for it by that name).

- The open sections fill the pane. With all of them folded, the headings stay at the top.
- Double-click on a divider resets it. Folding and heights are kept per device.
- A folded section takes no keys and is skipped by ↓.
- The states (all open, one folded, all folded, short window) were drawn and approved before any app code.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `ui.stacked-lists`, as CONSIDER

### 11. A pane's toggle looks like a pane and sits on its side

The buttons that hid the side panes were taken for the list's back and forward (D119). They are now panel icons
at the two ends of the top bar, each on the side of its pane and filled while it is open. A page without that
pane does not show the button.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `ui.panes-adjustable`, as CONSIDER

## Pointer and tests

### 12. Nothing redraws between press and release, whatever its source

Item 22 of `pointer-ui-gotchas.md` names the blur and timers. A server reply drawn during a slow click lost it as well
(D116), and so can a tick, a failed local save, a change of connection or a toast that times out. Hold the drawing at one
place, not per source. The data does not wait. If the release never arrives, the next move without a button ends
the press.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `pointer-ui-gotchas.md` item 22

### 13. The fake server and the fake browser have to misbehave

The faults of these days were invisible to a fake that answers. Each needed its own kind of trouble:

| Trouble | Showed |
|---|---|
| One request in eight lost, over many pages | A sync that starts over (D122) |
| A request that never ends, even when aborted | A stuck queue (D123) |
| A browser that refuses cache writes, with a search that lags | A deleted item that comes back (D120) |
| A reply timed between press and release | A lost click (D116) |

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `sync` Common Mistakes

### 14. A test run ends the browsers it started, also after Ctrl-C

The profiles of the test browsers piled up in the temporary folder. Removing them was not enough: after Ctrl-C the
browsers ran on and wrote the folder again. One temporary folder per run, its name on every browser's command line, lets
the script end exactly its own processes first and then remove the folder.

- Declined (2026-12-25): a fix for one script, too small for a principle

## Evidence limits

One app, one owner, one backend, Chrome and WebKit on one Mac and one iPhone. Lessons 1, 4, 5 and 12 were
reproduced against a fake server; in lesson 3 only the 2 requests were measured on the real account. Zoom was tried
as window size. The cause of the fault behind lessons 4, 6, 7 and 8 is not known.

## Cases

- 2026-12-23 to 2026-12-25, wenmarks: D116 and D118–D123, from daily use on the desktop and the iPhone.
  Evidence for each is in the [BACKLOG](../plan/BACKLOG.md).
