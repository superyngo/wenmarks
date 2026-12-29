# 2026-12-17 Raindrop live probe (MVP plan M0)

Answers the six unknowns of spec §11 against the owner's account. The answers live in the
[Raindrop reference](../reference/backends/raindrop.md#live-probe-answers-2026-12-17); this file
records the runs.

## Account and tools

- The account behind `secrets/raindrop.env` is the owner's real account (owner, 2026-12-17). The
  owner had deleted the bookmarks the one-time export left there. Before the probe:
  2 bookmarks in collection `0`, 0 collections, 2 tags, 102 raindrops in the trash.
- Tool: `scripts/raindrop-probe.py` (commit `5a1795f`). The token was loaded by the script and
  never printed. `scripts/check-no-token.py` over the run logs printed `0`.

## Runs

| Time (+08:00) | Mode | Calls | Result |
|---|---|---|---|
| 15:48 | `read` | 7 | All 200 |
| 15:57 | `write --execute`, after the owner approved the dry-run call list | 60 | All 200, no 429 |
| 15:58 | `read` (cleanup check) | 7 | All 200 |
| 16:13, 16:14 | `read`, after the sanitizer fix | 7 each | All 200; the 16:14 log feeds the fixtures |

Rate limit seen: `x-ratelimit-limit: 240` on general calls, with `remaining` 181 after the write
run; `/tags/0` reports its own `x-ratelimit-limit: 60` and also lowers the general count. No 429
occurred.

## Write run, by question

| # | Calls | Observed |
|---|---|---|
| 5 | 4 × `POST /raindrop` in a temporary collection: `https://wenmarks.invalid/tag-catalog` and `https://example.com/wenmarks/tag-catalog`, each with and without `pleaseParse: {}`; `GET` each 15 s later | All four kept `link` and `title` as sent; `type: link`, `broken: null`. Duplicate links were accepted |
| 2 | `POST` R tagged `wenmarks-probe/a b`, `…/I\/O`, `…/back\\slash`; `GET`; 3 searches; `PUT /tags/0` `a b`→`c d` and `I\/O`→`X\/Y`; `GET`; 2 searches | Strings exact after create and rename. The 3 searches right after the create returned `count: 0`; the 2 searches after the rename returned R |
| 1 | A tagged `…/Case`, `…/Del`; B tagged `…/case`, `…/del`; `GET /tags/0`; rename `…/Case`→`…/Case2`; `GET` A, B; `DELETE /tags/0` `…/del`; `GET` A, B | A and B kept their own case on create. `/tags` listed `…/case: 2` and `…/del: 2`. The rename turned both `Case` (A) and `case` (B) into `Case2`. The delete removed both `Del` (A) and `del` (B) |
| 4 | X in `-1`, Y in the temporary collection, both tagged `…/both`; `PUT /tags/0` →`…/both2` | Both changed |
| 3 | `PUT /raindrops/0` `{ids:[X,Y], tags:[…/bulk0]}`; `PUT /raindrops/-1` `{ids:[X,Y], tags:[…/bulk]}` | `0`: 200, `matched: 2, modified: 2`, tag appended to both. `-1`: 200, `matched: 1`; only X (in `-1`) got the tag, appended |
| 6 | Z untagged in `-1`; `GET`; `DELETE /raindrop/Z`; `GET`; `GET /raindrops/-99?search=lastUpdate:>2026-12-16` | `lastUpdate` moved from 07:58:00.579Z to 07:58:03.507Z; `collection: -99`; Z is in the `-99` delta |

## Cleanup check

- `DELETE /tags/0` with the 7 remaining probe tags, then the 9 probe raindrops moved to the trash
  one by one, then the temporary collection deleted. `GET /tags/0` afterwards listed no probe tag.
- The read run at 15:58: no tag starting `wenmarks-probe`, no collection named `wenmarks-probe`,
  collection `0` still holds the owner's 2 bookmarks (created 11:31, before the probe), trash 112
  (102 + 10 probe raindrops). Nothing was deleted permanently; the trash was not emptied.
- Still to check by the owner: the Raindrop app shows nothing new except the 10 trashed raindrops.

## Spec rules affected (owner approved 2026-12-17, applied to the spec)

| Spec place | Now | Proposed |
|---|---|---|
| §4 tag case paragraph | Raindrop keeps `Dev` and `dev` as two strings | Add: Raindrop's `/tags` rename and delete fold case (Q1) |
| §4.1 meta raindrop link | "exact URL settled by the live probe" | `https://wenmarks.invalid/tag-catalog`, created without `pleaseParse`; found by `link` inside the `wenmarks` collection, since duplicate links are allowed |
| §5 `create` | `POST /raindrop` with `pleaseParse: {}` | Unchanged for bookmarks; the meta raindrop omits `pleaseParse` |
| §5 `append_tag` | One call per collection, since bulk does not accept `0` | One `PUT /raindrops/0` with `ids` (Q3); per-bookmark fallback stays |
| §5 Case variants row | Per bookmark until M0 shows `/tags` is case sensitive | `/tags` is not case sensitive, so the rule stays: a path tag with a case variant in the pool is renamed or deleted per bookmark; drop "until M0 …" |
| §5 `rate_limit` | `X-RateLimit-Limit`, `RateLimit-Remaining`, `X-RateLimit-Reset` | `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset` (epoch s); `/tags` has its own 60 a minute |
| §7.3 trash | "If the move changes `lastUpdate` (§11), a delta over `-99` finds them" | The delta also runs over `-99` (Q6); the reconcile stays for permanent deletes |
| §7.4 rate limit | One bucket of 120 a minute, corrected by the headers | Keep 120 as the starting value (headers raise it to 240); add a second bucket of 60 for `/tags` calls, which also draw from the first |
| §7.6 Copy row | 1 per collection among the N | 1 |
| §11 | Six open questions | Each points to the dated answer |

## Follow-ups

- Fixed 2026-12-17 (owner approved): the probe's sanitizer kept any text containing `wenmarks`,
  so one of the owner's links stayed in two gitignored run logs, and it kept `collection.oid` and
  `sort`, which carry real ids. It now keeps only values the probe wrote, maps `oid` and `sort`,
  and keeps the JSON type of dropped fields. A read run at 16:14 confirmed the owner's link is
  replaced. The fixtures were recorded from that run and the write run, sanitized again. The two
  affected logs were moved to the macOS Trash at the owner's request.
- 2026-12-17: the owner checked the Raindrop app; nothing new apart from the trashed probe items.

## Fixtures (M0.4)

`crates/wenmarks-core/tests/fixtures/raindrop/`: 16 recorded endpoint shapes (one file each, with
its source run and call number) and `429-handwritten.json`, marked as hand-written since no 429
occurred. Lists of owner data are cut to 3 items. Leak check over the directory: `0`; no real
title, link or tag in it. `tags.json` lists one `t1` while the page holds `t1` and `T1`: the owner's
own data shows the case folding of Q1.

## Open checks

- A `#"…"` search for a backslash tag was not confirmed (search lag right after the create).
- Bulk remove on collection `0` was not tested.
