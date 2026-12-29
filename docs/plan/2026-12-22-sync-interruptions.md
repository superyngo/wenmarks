# Sync and batches when something interrupts them

Status: approved and done 2026-12-22, both decisions below as recommended. Covers D84, D85, D88, D89, D90 and
D91 of the [code audit](../audit/2026-12-22-code-audit.md).

| Step | Approach | Check |
|---|---|---|
| 1. D84 | A first pull stopped by a network or server error stays queued and goes on from the page it stopped at: at once on focus, online or Sync now, else after 30 s. A rejected token still ends it. Until `last_pull` is set the session takes no writes; `pump` keeps its own condition, so the pull itself runs. The read-only message gains this case | Session test: an error on page 2, then a tick, finishes the pull; an op before that is refused and sends nothing. Browser: cut the network during a first pull |
| 2. D85 | An id the reconcile did not list is asked for with `GET /raindrop/{id}` before it is dropped. A 404 or collection `-99` drops it; a found record is kept and updated; any other answer keeps it. One more request per missing id | Session test: 1,200 bookmarks, a delete between two pages, every live one kept; a permanently deleted one is still dropped |
| 3. D91 | A listed record with an older `lastUpdate` than the cached one is ignored. After a bulk call the cached `lastUpdate` is still the old one, so a delta also ignores an equal `lastUpdate` for those bookmarks until a newer one comes. Answers to the app's own writes always apply | Session test: an older record, and an equal one after a bulk rename, change nothing; a newer one applies |
| 4. D88 | The stopped batch lives in its own dialog's `Pending::Retry`, not in the one `stopped` slot. The `retry_batch` intent, which has no caller, goes | Session test: two stopped batches; each dialog retries or drops its own |
| 5. D90 | No new lost-catalog dialog while one is open or a rebuild is queued. After 稍後 the next sync asks again, as now | Session test: 3 syncs give 1 dialog, and one rebuild creates 1 catalog |
| 6. D89 | A dialog the owner did not open takes focus on its box, not on a button; Enter, Space and Esc do nothing there. Tab reaches the buttons | Browser, desktop and phone: type while it opens, then Space, Enter and Esc; the dialog stays and the batch is kept |

Each step is reproduced first, then confirmed gone on the built client against the fake, and ends
with `scripts/check-core`, its docs and one commit.

## For the owner to decide

1. No editing during the first pull (about 2 minutes at 10,000 bookmarks; only on a device without a
   cache). Recommended: yes. Otherwise a tag delete or merge can miss bookmarks not loaded yet.
2. Esc does nothing on a stopped-batch dialog. Recommended: yes, since 稍後 drops the rest (D20).

## Limits

- Checked on the real account 2026-12-23: `GET /raindrop/{id}` answers 404 for a permanently deleted
  id, so step 2 drops it ([raindrop.md](../reference/backends/raindrop.md)).
- Not known: whether a bulk tag call changes `lastUpdate`. Step 3 works either way.
- A delete on another device during the first pull can still hide one bookmark until the next
  reconcile, at most about a day of use later.
- The equal-`lastUpdate` rule is kept in memory only; a reload right after a bulk call forgets it.
