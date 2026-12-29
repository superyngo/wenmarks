# Draft: a `sync` domain for wens-dev-principles

Absorbed (2026-12-23): `wens-dev-principles` 2.2.0, with five changes made in review, so the skill's text is
the one to follow. This is the draft as it was, written against 2.1.0. It comes from lessons 12–16 of
[local-first-client.md](local-first-client.md) and lesson 20 of [tag-organizer-ux.md](tag-organizer-ux.md).

## Changes to `SKILL.md`

- Domains table, a new row:

  | Domain | Principle list | Scope |
  |---|---|---|
  | Sync (a local copy of remote data) | `references/sync/principles.md` | 9 principles (7 MUST / 2 SHOULD) + Common Mistakes: what to send, retries, deletions and older records, first load, deadlines, periodic work |

- §Audit step 1: a client that caches or edits remote data → `sync`.
- Frontmatter `description`: add "clients that sync a local copy of remote data".
- Version: 2.2.0, since new principles are added and no existing ID changes.

## `references/sync/principles.md`

Everything from here to §Evidence is the file's content, its headings one level deeper than in the skill.

### Sync Principles

For a client that keeps a local copy of data owned by a server, shows it at once and writes changes back, while
other devices change the same data. The failures here are quiet: the screen looks right and the data is wrong.
How a dialog or a form behaves when a write fails belongs to the `ui` domain (`ui.keep-work`).

### Index

| ID | Grade | Principle |
|---|---|---|
| `sync.changed-fields` | MUST | Send only what the user changed |
| `sync.retry-rechecks` | MUST | A retry checks the current state first; it never just resends |
| `sync.shared-record` | MUST | A record holding many entries is read, merged and written, never overwritten |
| `sync.absence-is-not-deletion` | MUST | A record missing from a listing is asked for before it is dropped |
| `sync.never-older` | MUST | An older copy never replaces a newer one |
| `sync.complete-before-write` | MUST | No writes until the first load is complete |
| `sync.skip-gone` | SHOULD | A target deleted elsewhere is skipped and reported; the batch goes on |
| `sync.deadline` | MUST | Every request ends, by an answer or a deadline |
| `sync.due-while-open` | SHOULD | Periodic work runs in an app that is never restarted |

### A. Writing

- **`sync.changed-fields`** **[MUST]** Send only the fields the user changed, on the first try and on every retry. A
  form that sends all its fields writes back old values over what another device changed since the form opened.
  Compare with the value the form was opened with, after the same normalization (trimming, line breaks), or an
  untouched field counts as changed. For a set, such as tags, carry the additions and removals, not the whole
  set, as far as the server's API allows.

- **`sync.retry-rechecks`** **[MUST]** After a network error the request may have landed and only its answer been
  lost. Before a retry, sync, then judge each remaining write again: already in place → drop it; the record
  changed since → apply only the user's own difference to the current value; otherwise send it. A blind resend
  creates a second copy, repeats a delete that may mean something stronger the second time (trash, then
  permanent), or overwrites newer data. Until the check is done, say that it is *not certain* whether it was
  written, never that nothing was.

- **`sync.shared-record`** **[MUST]** When one remote record holds many entries (settings, a catalog, an index),
  a write reads the current record, changes only its own entries and writes the result. Keys this version does
  not know stay as they are. If the record is gone, keep the local copy, look first for a replacement another
  device has made, and rebuild only once and only after the user agrees.

### B. Reading

- **`sync.absence-is-not-deletion`** **[MUST]** A record that a full listing did not return is not proven deleted.
  With offset paging, a delete between two pages shifts the rest, and a live record falls through. Ask for each
  missing record by ID; drop it only when the server says it is gone or in the trash. Any other answer keeps it.

- **`sync.never-older`** **[MUST]** Compare the server's update time before a listed record replaces a cached one,
  and ignore an older copy. Search indexes and listings can lag behind the client's own write. Where a write
  returns no new record (a bulk call), the cached time is still the old one, so an equal time must not win either
  until a newer one arrives. The answer to the client's own write always applies.

- **`sync.complete-before-write`** **[MUST]** Until the first load is complete, the client shows data but takes no
  edits: a bulk edit or a count on a partial copy misses what has not arrived. An interrupted load goes on from
  where it stopped, by itself. Keep the gate for user edits separate from the one that lets requests out, or the
  load waits for itself.

- **`sync.skip-gone`** **[SHOULD]** A write whose target was deleted elsewhere is skipped, reported by a message, and
  the rest of the batch goes on. Stopping there makes every retry stop at the same place. This holds for "gone"
  only; any other refusal still stops the batch and says how far it got.

### C. Time

- **`sync.deadline`** **[MUST]** Every request has a deadline that turns silence into an ordinary network error. In a
  one-at-a-time queue, one request that never settles stops all sync and all writes, with no error to show.

- **`sync.due-while-open`** **[SHOULD]** Work that is due once a day, or after some interval, is checked on focus, on
  reconnect and on the regular timer, not only at start. Installed apps and pinned tabs stay open for days. A sync
  asked for while one is running is either run afterwards or knowingly ignored; when ignored, write down how long a
  change can stay unseen.

### Common Mistakes

- A title edit that sends the whole form and erases a note written on another device (violates `sync.changed-fields`).
- Resending a create after a lost answer, leaving two copies (violates `sync.retry-rechecks`).
- "Nothing was written" shown after a network error that hid a success (violates `sync.retry-rechecks`).
- Offering to rebuild a lost catalog at every sync, and creating one per answer (violates `sync.shared-record`).
- Removing every cached ID the last full listing did not contain (violates `sync.absence-is-not-deletion`).
- Upserting whatever a listing returns (violates `sync.never-older`).
- Allowing "delete this tag everywhere" when half of the records have loaded (violates `sync.complete-before-write`).
- A batch that fails at the same deleted record on each retry (violates `sync.skip-gone`).
- Testing only answers and errors, never a server that stays silent (violates `sync.deadline`).
- A daily check scheduled in the start-up code alone (violates `sync.due-while-open`).
- A fake server that never delays, reorders, loses an answer or deletes between pages: it cannot show any of these.

## Evidence

Not part of the skill file. One client, one owner, one backend (Raindrop.io); IDs are rows of the
[BACKLOG](../plan/BACKLOG.md), which say what was reproduced and where.

| Principle | Found as | Tried on the real account |
|---|---|---|
| `sync.changed-fields` | D82 | No, fake server |
| `sync.retry-rechecks` | D12, D13, D14, D18 | No, fake server |
| `sync.shared-record` | D90, D104 | No, fake server |
| `sync.absence-is-not-deletion` | D85 | Partly: the 404 for a record deleted for good |
| `sync.never-older` | D91 | No; that the real search returns an older copy is inferred |
| `sync.complete-before-write` | D84 | No, fake server |
| `sync.skip-gone` | D97 | Partly: the same 404 |
| `sync.deadline` | D87 | No; how long a real browser holds a request is not known |
| `sync.due-while-open` | D97, D106 | No, fake server |

wenmarks sends full tag arrays in single-record updates, because Raindrop takes nothing smaller there; a retry
rebuilds the array from the current tags (D14).

## Cases

- 2026-12-23, wenmarks: the owner agreed to a `sync` domain and takes it into the wensdev repo himself.
- 2026-12-23, wenmarks: read against the 2.2.0 text, it breaks `sync.retry-rechecks` (D107), `sync.never-older`
  (D108) and `sync.shared-record` (D109); the other six hold. The delete part of the first was fixed the same
  day; the add part is D110. The lag was then measured: Raindrop's search was minutes behind.
- 2026-12-23, wenmarks: D108 is fixed, and two cases the text does not name: a deleted record leaves nothing to
  compare with, so its time is kept for a while (D111); a full array planned from a lagging listing drops what
  another device just set, also without a retry, so the record is read by ID before the write (D112).
