# wenmarks-core

Behaviour of the headless core (`crates/wenmarks-core`) that hosts and later steps rely on. The
design is in the [MVP spec](../spec/2026-12-17-mvp.md) §3–§8; this file records the contract as
built. Stack: [ADR 0002](../adr/0002-core-stack.md). Check: `scripts/check-core`.

## Paths (`path.rs`)

| Input | Parser | Rule |
|---|---|---|
| A path the owner types (add a tag, rename, create) | `TagPath::parse`, strict | A leading `/` makes a path tag, none a plain tag of one name. Refuses `a/b` (`PathError::Unrooted`), an empty tag, an empty or whitespace-only segment (`/a//b`, `/a/`), a backslash not followed by `/` or `\`, and `(untagged)` or `(unplaced)` as the first segment. Every accepted string round-trips: `format(parse(s)) == s` |
| A tag string read from the backend | `TagPath::parse_stored`, lenient | With a leading `/`, a path tag; without one, a plain tag whose one name is the whole string, `/` included. Drops empty segments and unescapes any character, as the `taganize-design` reference does. A string with no segment left, or starting with a reserved name, maps to no tag |

A bookmark keeps its stored tag strings unchanged; the parser only decides which tag each string
maps to. A string is rewritten only when an operation changes that tag, and then in the escaped
form of `TagPath::format`. So `/a//b` stays `/a//b` on the server until the owner edits that tag.

A new name the owner supplies passes `path.valid` (spec §8.9) inside `ops::plan`, after the strict
parse: every segment past the longest prefix that already exists is normalized by
`normalize_segment` (Unicode NFC, trimmed) and refused by `segment_problem` when it is empty, holds
a control character or line break, starts with `-` or `+`, or is exactly `*`; `(untagged)` as the
first segment is refused too. A tag that exists is used as stored, so `/工具/-舊` stays usable and
`/工具/-舊/新` is legal while `/工具/-新` is not. `Refusal::BadPath` names the segment at fault (the
whole path for an empty segment), escaping control characters in the message.

Segments are interned once with their keyword, the segment after full Unicode case folding
(`caseless`, so `ß` and `ss` are one keyword).

## Pool (`pool.rs`)

The truth is the bookmark records plus the Tag catalog's entries; the trie is an index over them,
equal to a rebuild after every change (`Pool::verify`, run by the tests after each step).

- Plain tags are nodes under a second hidden top, `PLAIN`, beside `ROOT` (`is_plain`; depth 0, no parent), so the children of
  `ROOT` are the tree alone while keywords, counts and bitmaps cover both kinds. `unplaced()` gives the bookmarks with plain tags only.
- A tag exists exactly when it is a stored path of a live bookmark, a catalog entry, or an ancestor
  of one. A tag emptied by a change from elsewhere disappears with its last member; an empty tag
  lives only through its catalog entry (spec §4). Entries sit on their tag, so they follow it.
- Bookmarks have dense indexes (reused after a delete) beside their backend `_id`. Each tag keeps
  direct and subtree roaring bitmaps; each keyword keeps the tags carrying it and the union of
  their subtree sets.
- A bookmark's membership in a subtree or keyword set depends only on its own tags, so a change to
  one bookmark unlinks and relinks along its own ancestor chains, then prunes tags it left empty.
- A prefix tag kept beside a deeper one (`/dev` next to `/dev/web`) stays as stored and makes the
  bookmark a direct member of both. Stored strings that map to the same tag (`/a//b`, `/a/b`) count
  once. A bookmark whose strings map to no tag is in the Inbox.
- Beside its record a bookmark keeps its title, URL, excerpt and note folded, for the text search.
- `upsert` and `remove` take server-confirmed records (spec §7.5); `set_entry` adds or clears a
  catalog entry.

## Query (`query.rs`)

The `taganize-design` grammar (spec §8.2): keywords, `-exclude`, `+include`, rooted `/a/b` and
`/a`, fragment `*/x/y`, `a|b` inside a term, double-quoted terms, `(untagged)` and `(unplaced)` as exact terms.
Spaces and commas separate terms; `\,` or quotes keep a comma in a term, and `format_term` escapes
one. Every term folds case with full Unicode folding; tags stay stored as written.

- An empty query matches every bookmark. A double quote left open (`QueryError::UnclosedQuote`) and `a/b` without the
  leading `/` (`QueryError::Unrooted`) are the parse errors; the host keeps the last result (design page 01).
- Terms are parsed leniently like stored tags: `/a//b` in a query is `/a/b`, and `/` alone matches
  nothing.
- Tests compare every query with a linear scan over the records (`query::brute`).
- The three groups of keywords (D134) live in this grammar: `rust wasm|async -待讀`. The first OR term
  of plain keywords is the 任一 group, `wasm|` a group of one. `chips(q)` gives the query as the
  search bar shows it; a term the groups cannot say (paths, fragments, `(untagged)`, a second OR term)
  is a chip with `plain: false` that only `drop_term` changes. `marks(q)` names the keywords with
  their `Mark` (include, any, exclude), the last term winning. `set_keyword(q, name, mark)` takes the
  keyword out of its group and puts it into the new one, in the same place where it can; other terms
  keep their text. A query with an open quote is left unchanged.

## Text search (`text.rs`)

`search(pool, text, exact)` (D134) reads the folded title, URL, excerpt and note. 模糊 wants every word,
split at white space, somewhere in them; 精確 the whole trimmed text in one of them. No character has a
meaning. A blank text gives `None` and filters nothing. Tests compare it with a linear scan.

## Views (`views.rs`)

| View | Contract |
|---|---|
| Tree (`tree`, `children`) | Rows depth first, children sorted by folded name then name. `count` is the distinct subtree count, `direct` the bookmarks tagged exactly there. Without a filter, empty tags show with 0; with one, tags with no hit are pruned, but for the shown place and its ancestors (D134), and counts are within the result |
| Bookmarks at a tag (`at_tag`) | Only those tagged exactly there (`view.leaf-placement`), newest first |
| Subtree mode (`in_subtree`, `under`) | Every bookmark of the tag's subtree once, newest first: the set its count measures (`view.subtree-mode`). `under` gives an entry's tags inside the subtree relative to the tag, formatted and sorted; empty when it is tagged at the tag itself |
| Keywords (`keywords`) | Every keyword (folded segment), empty tags included, shown in the spelling of its tag with the most members. Ordered by `tier` (`view.keyword-tiers`: the shallowest level it sits at, 1 for a first segment, 0 for a plain tag), then total count desc, then name, so a keyword keeps its place while the query changes. `count` is within the filter. `level` (`view.keyword-related`): `include` and `exclude` for plain terms of the query (OR alternatives included), `related` on one path with an included keyword for a bookmark in the result, `normal`, `dim` at count 0. Each row also carries the query's `mark` for a click (spec §8.2); one the pool lacks is not listed. `plain` and `description` give the plain tag of that name, `placed` whether the name is in the tree too, `tags` how many tags carry it |
| Inbox (`inbox`) | Bookmarks with no tag, newest first (`created`, then id) |
| Collections (`collections`, `in_collection`) | Unsorted (`-1`) first, then known collections by title, then ids the pool has but the list lacks; counts within the place, the keywords and the text, not the selected collection (D2). The facet is ANDed with them |
| Suggestions (`suggest`) | Keywords that contain a typed text, those starting with it first, then by count; picked ones left out |

The meta raindrop never reaches a view: the pool keeps every record with the catalog's link
(`https://wenmarks.invalid/tag-catalog`) aside, in any collection, so a duplicate catalog record
does not show either. Other bookmarks in the `wenmarks` collection stay in the pool.

## Operations (`ops.rs`) and the Tag catalog (`catalog.rs`)

`ops::plan(pool, op)` checks an operation and returns the `Edit` it makes, or a `Refusal` with a
message in the session's language; planning never changes state. `ops::apply` applies an edit in full. An edit holds
the full new tag strings of each changed bookmark, the deleted bookmarks, and the catalog entries
set or cleared, plus the Inbox landings, the bookmarks it takes out of the Inbox, and the tags
removed (for the confirmation, spec §7.6, and the done toast).

| Operation | Local semantics |
|---|---|
| `AddTag` (Copy) | Adds the tag string; a bookmark that already carries the tag is left alone |
| `RemoveTag` | Drops every string that maps to the tag; the bookmark must carry it exactly |
| `MoveTag` | Replaces the source tag's strings with the target, in place; from the Inbox (`from: None`) it is a copy |
| `MoveWithin`, `RemoveWithin` | Subtree mode (`view.subtree-mode`, reference `move_listed`, `remove_listed`): every string under `root` goes (a target inside the subtree stays), the move puts the target once in place of the first; the bookmark must have a tag inside the subtree. Tags the edit empties inside the subtree stay as empty tags. `ops::tags_within` lists what an edit there acts on |
| `CreateTag`, `Describe` | A catalog entry; clearing the description of a tag with members drops its entry |
| `Rename`, `Reparent`, `Merge` | Every path under the tag is rebased onto the target, in bookmarks and catalog entries; an existing exact path merges, and on an entry clash the target's description wins. Into itself or below itself is refused; into an ancestor is legal. The kind never changes: `Refusal::OtherKind`; a plain tag as a place is `NoPlace` |
| `RenameKeyword { name, to }` | The name (case folded) changes in every tag that has it, plain and in paths, with the catalog entries; confirmed first with the tags listed, one undo step |
| `DeleteTag` | Drops every string under the tag and the entries under it; bookmarks left with none go to the Inbox |
| `DeleteBookmarks` | The bookmarks leave the pool (to the Raindrop trash) |
| `EditBookmark` | Sets title, link and note (`Edit::fields`); the link must be `http(s)://` and non-empty (`check_link`, else `BadLink`); the same values change nothing; tags change only through the tag operations |
| `CreateBookmark` | Adds a bookmark (`Edit::created`): the link checked as for an edit, the tags validated and case-fold deduplicated, an empty title left for the backend to parse; no tags puts it in the Inbox. It enters the pool when the backend returns it with its id |
| `CleanupEmpty` | Drops the catalog entries of every tag with no bookmark at it or below (`empty_tags`); refused (`NothingEmpty`) when there is none; `Edit::tags_removed` counts the tags |
| `SaveQuery`, `RenameQuery`, `DeleteQuery` | Saved queries (`Pool::queries`, `Edit::queries`), each a `catalog::SavedFilter { q, in, text, exact }`: the name trimmed and NFC; an unreadable or blank query and a rename onto an existing name are refused; `Snapshot::saved` counts each over all bookmarks, its place's subtree included, and lists the place that is gone and the parts that name no tag (`missing`, by `query::missing`; empty until the first pull ends) |
| `SetLang`, `SetTheme` | One account setting (`Edit::setting`, spec §8.10), `null` for 跟瀏覽器 / 跟系統; written as a catalog call only |

- Strings the operation does not touch stay exactly as stored. A rewritten string is the escaped
  `format` of its new path; duplicates on one bookmark are dropped.
- Operations address tags by exact spelling. A miss names the case variants the bookmark carries
  (`x/tools` → "it has x/Tools").
- An existing tag that an operation empties without removing it (the source of a move or
  remove, the old parent of a moved tag, the tags of a deleted bookmark) gets an empty catalog
  entry in the same edit (spec §4).
- `views::pivot` builds the Pivot from every live node with the keyword's folded segment: rows
  keyed by folded relative path, contexts per root node, and the bookmarks tagged exactly at the
  shown row. `View::pivot` holds the keyword, row and closed rows (`show_pivot`, `toggle_pivot`);
  a row that is gone falls back to its longest part that exists.
- The catalog is `{"version":1,"tags":{...},"settings":{"lang":…,"theme":…},"queries":{...}}`,
  compact, keys sorted; `queries`, `settings` and its keys are left out at their defaults. `catalog::parse` gives a
  `Catalog { entries, settings, queries }`, skipping a setting value or a shape of saved query it does not know.
  A saved query of keywords alone is a string, any other an object of its parts in use. The local `CatalogStore`
  keeps the strings in `queries` and the objects in `filters`, so an older client still starts on it. A write
  (`catalog::merge`) applies its changes onto the stored note, so top-level keys, tag keys and
  setting keys this client does not know stay as they were. An edit that changes the catalog is
  refused when the new `note` would pass 10,000 UTF-16 units.

Tests: hand cases per operation; random operation sequences on synthetic pools, with
`Pool::verify` after every step, a check that no tag vanishes unless the operation removes it,
and a query-versus-linear-scan comparison every 20 steps; and `tests/taganize_cases.rs`, the
reference's `check_known` cases in MVP scope (its header lists the skipped ones and why).

## Health (`health.rs`)

`health(pool, max_depth)` returns the numbers (bookmarks, untagged, tags, leaves, keywords, facet
roots, deepest leaf) and the findings of spec §8.6, sorted by check, then label. Each finding
carries its tags or bookmarks and the one `Offer` it makes; nothing runs by itself. Untagged
bookmarks are left to the Inbox count.

| Check | Finds | Offer (design action) |
|---|---|---|
| `SingleMember` | Leaf tags with one bookmark | `MergeIntoParent` (合併到上層…); a top-level leaf offers `Merge` |
| `NearDuplicate` | Segments equal after case folding, dropping spaces, `-`, `_` and one trailing `s` of a name longer than 3 | `Merge` (合併…) |
| `IdenticalMembers` | Tags with the same members (at least 2), one tag per ancestor chain | `Merge` |
| `OverDeep` | Leaf tags deeper than the limit (`DEFAULT_MAX_DEPTH` 4, a setting) | `Move` (移動…) |
| `KeywordReuse` | One keyword (case-folded) at more than one place, a root counting as a place: `status` beside `topic/status` (`path.facet-roots`), `閱讀/待讀` beside `開發/待讀`; parents compare case-folded, so case variants are one place; one finding per keyword listing every path | `View` of the keyword (檢視) |
| `DuplicateUrl` | Links equal after `normalize_url`: `http` = `https`, host case folded, trailing slash dropped, query kept | `View` of the bookmarks |
| `EmptyTag` | Tags with no bookmark | `DeleteTag` (刪除 tag…) |
| `PrefixTag` | A tag kept on a bookmark beside a deeper tag under it | `RemoveTag` from those bookmarks (移除 …) |
| `CaseVariant` | Paths equal after case folding | `Merge` |
| `PlainOnly` | Bookmarks with plain tags only, which no place in the tree lists | `View` of the bookmarks |
| `BothKinds` | A name that is a plain tag and also in the tree | `View` of the keyword |
| `Unrooted` | A stored tag that holds `/` but does not start with one (`a/b`) | `View` of the bookmarks |
| `BadName` | A tag whose own segment breaks `path.valid` (`-舊`, `*`, a control character), or is not normalized (not NFC, edge spaces) | `Rename` with the `problem` (重新命名…), or `Normalize` to the normalized name (轉成 NFC… / 去掉空白…), which runs `Rename` and so merges into a tag already spelled so |

Tests: the reference health hand case (`tests/taganize_cases.rs` `health_by_hand`, limit 3) and
hand cases for prefix tags, case variants, duplicate links, empty tags and bad names.

## Backend (`backend.rs`)

`Backend` is an enum with one variant, `Raindrop` (spec §5). Capabilities plan a `Request`
(`method`, `path` under `base_url()`, `query` pairs, JSON `body`) or parse a `Response` (`status`,
headers, body text); nothing performs I/O. `Request::bucket()` tells the host which rate-limit
buckets a call draws from (`/tags` calls: both).

| Capability | Request |
|---|---|
| `list_page(n)`, `list_ids(n)` | `GET /raindrops/0`, `perpage=50`, `page`, `sort=-created` |
| `list_changed_since(c, date, n)` | `GET /raindrops/{c}?search=lastUpdate:>date` (`c` = `0`, or `-99` for the trash) |
| `get`, `catalog_read` | `GET /raindrop/{id}` |
| `create` | `POST /raindrop`; `pleaseParse: {}` except for the meta raindrop's link |
| `update`, `catalog_write` | `PUT /raindrop/{id}` with the given fields; `tags` is the full array |
| `append_tag` | `PUT /raindrops/0` with `ids` and `tags: [tag]` |
| `delete` | `DELETE /raindrop/{id}` (to trash) |
| `rename_tag`, `delete_tags` | `PUT /tags/0` with `replace` and `tags: [from]`; `DELETE /tags/0` with `tags` |
| `collections`, `create_collection` | `GET /collections` and `/collections/childrens`; `POST /collection` |

Parsers (`parse_ok`, `parse_page`, `parse_ids`, `parse_item`, `parse_collections`,
`parse_collection`) return a `BackendError` with a `message()` in the session language: `RateLimited { reset }` on
429, `Unauthorized` on 401, `Status` on other errors, `Failed` on `result: false`, `Malformed`
for a body the client cannot read. A record's collection is `collection.$id`, or `collectionId`.
`rate_limit` reads `x-ratelimit-limit`, `-remaining` and `-reset` (epoch seconds).

### Call plans

`plan_calls(caps, pool, op, edit)` turns an operation's edit into `Call`s (spec §7.6), in this
order: `Catalog` (read, then write the note: 2 requests) when the edit changes an entry; bulk calls;
`Update`s (full tags, the end state) and `Delete`s, 2 requests each (the bookmark is read first). `cost` sums the requests.

| Operation | Bulk call tried |
|---|---|
| Copy | One `AppendTag` over the bookmarks that gain the tag |
| Remove | One `DeleteTags` with the removed strings |
| Delete tag | One `DeleteTags` with every string in the subtree |
| Rename, move with subtree, merge | One `RenameTag` per stored string under the tag |
| Move, create, describe, delete bookmarks | None |

An edit with `fields` adds one `Call::Edit` (`PUT /raindrop/{id}` with title, link and note); the
returned record replaces the cached one. An edit with `created` adds one `Call::Create`
(`POST /raindrop` with `pleaseParse`); the returned record is added to the pool. A retry never
sends the `POST` again once a bookmark with that link appeared after planning (see `Batch` below).

A bulk call is kept only when every bookmark carrying a string it matches (case-insensitively, as
`/tags` does) is in the edit and carries no case variant of those strings; otherwise it is dropped.
The planner then simulates the kept calls on each bookmark of the edit, and any bookmark whose
result differs from the edit (for example a merge onto a tag it already carries) gets an `Update`.
A backend without a capability (`Caps`) gets `Update`s throughout. Bulk calls carry the ids the
core updates to the edit's tags once the server confirms the call.

Tests: `tests/raindrop_fixtures.rs` (every capability against the M0 fixtures, the 429, a
malformed body); hand cases per operation; and a property test that runs the planned calls on a
model of Raindrop (bulk and `/tags` calls fold case and act on every bookmark) and requires the
server's tags to equal the edit for every bookmark, with and without the optional capabilities.

## Sync and write batches (`sync.rs`)

`Cache` is everything synced: the pool (meta raindrops kept aside), collections, the meta
raindrop's id, `SyncState` (last pull, delta and reconcile, ISO times from the host, and `superseded`,
the listed copies to ignore: `Cache::stale`), and a catalog
`Warning`. `Cache::load` takes the four stores of spec §6; `take_dirty` names what to persist
(bookmark ids to put or delete, and whether collections, the catalog or the sync times changed).

Jobs run one request at a time: `Job::next` gives the request (the same one until a response
arrives), `Job::receive` applies the response. A 429 (`SyncError::retry_at`) leaves the job where
it is; after any wait the host of the job calls `Job::reread`, so a write reads its bookmark or the
catalog again (D113). `Job::is_write` puts writes before background reads.

| Job | Requests | Effect |
|---|---|---|
| `FullPass::first_pull` | Collections (2), then every page of `/raindrops/0` | Fills the pool as pages arrive; then reads the Tag catalog from the meta raindrop's listed `note`; sets all three sync times. The session keeps it after an error and goes on from the same page (D84) |
| `FullPass::reconcile` | The same listing | Also asks for each cached id not listed (`GET /raindrop/{id}`) and removes it on a 404 or when trashed; any other answer keeps it (permanent deletes, spec §7.3, D85) |
| `Delta` | At a start (`Delta::at_start`) first the meta raindrop by id (D120); then `lastUpdate:>` the day before the last delta's day, latest change first, up to an hour before the last delta (D122), over `0` then `-99`; collections when a bookmark is in an unknown collection | Upserts changed records and removes trashed ones, ignoring a record older than the cached one, or not newer than what a bulk change or a removal superseded (`Cache::stale`, D91, D108, D111; the full passes do the same); re-reads the catalog (another device's changes arrive here) |
| `Batch` | A delta, then the calls of `backend::plan_calls`, planned against the result | Applies only confirmed results (the returned record; for bulk calls, `Call::effect` on the bookmarks it names); a 404 on a call for one bookmark skips it (`take_gone`, D97); each `Delete` first asks for its bookmark by id and sends nothing when it is already in the trash, since a second DELETE removes it for good and the delta may lag (D107); each `Update` reads its bookmark the same way and carries only its own added and removed tags onto the tags it has now (`Batch::fit`, D112), sends nothing when they are in place, and skips a trashed one; stops at the first other failure, keeping `remaining()`; `retry(cache, now)` runs a delta first (the failed call may have landed with its response lost, and other batches may have run), then rechecks what is left: a `Delete` whose bookmark left the pool is dropped, a `Create` whose link gained a bookmark since planning is dropped, an `Edit` already in place is dropped |
| `CatalogJob::recreate` | Create the meta raindrop (and the `wenmarks` collection if needed) | Run only after the owner confirms; writes the cached catalog |

- A catalog call is a read-modify-write of the meta raindrop: the edit's entry changes are applied
  to the server's current catalog, so another device's entries survive. The first catalog write
  creates the `wenmarks` collection and the meta raindrop, without `pleaseParse`, after a look at the
  root collections and the newest bookmarks for existing ones (`CatStep::FindCollection`, `FindMeta`, D110). A write that
  would pass 10,000 characters is refused (`CatalogFull`).
- A meta raindrop found in the trash or gone sets `Warning::CatalogLost`. The cached catalog stays,
  batches that change the catalog stop with `SyncError::CatalogLost`, and other writes still run.
  A 404 on the catalog call itself counts as gone. When the cache holds another one, made by
  another device since, the write goes on with that one instead (`CatalogJob::lost`, D104).
- `reconcile_due`: never run, a new UTC day, or an account of at most `SMALL_ACCOUNT` (1,000)
  bookmarks; read at the start. `reconcile_day`, the new UTC day alone, is read with every later
  delta (D97).
- `estimate`: requests, catalog requests and seconds at the rate limit (0.5 s a request, 1 s for
  `/tags`), rounded up to 5 s; shown first when over `ESTIMATE_OVER` (20).
- The delta's day boundary is the UTC date of the last delta. If Raindrop counts days in a time
  zone west of UTC, the day before is not re-read in full; the daily reconcile still catches up.
  The same goes for a change the search shows over an hour late, and for a device whose clock is over
  an hour fast. `sort=-lastUpdate` is not in Raindrop's docs, so a page out of order does not end
  the listing (D122).
- `SyncError::passing` (no answer, or a 5xx): the session keeps a delta or a reconcile and goes on
  from the same page after `READ_RETRY_MS` (30 s), or at once on `Focus`, `Online`, `SyncNow` and
  `ReconcileNow`; its error goes when it does. Any other error but a 429 ends it (D122).
- `status.meter`: how far a running reconcile is, in percent (`FullPass::percent`, D123); the desktop status line and the phone's settings show it (D125).

Tests run the jobs against `fake::Server` (test-only), a model of Raindrop as the M0 probe saw it:
first pull, delta with the trash and an unknown collection, reconcile, rename with a case variant
elsewhere, a failure mid-batch and its retry, a retry after a lost response (no second delete, create or update; writes made since are kept), deletes, bulk changes and full `tags` writes while the search lags (`Server::lag`; with `lag_all` the full listing too; D107, D108, D110, D111, D112), also after a reload, a 429 with a change made elsewhere during it (D113), the catalog's creation, read-modify-write,
loss and confirmed recreation, and a property test of random batches that requires the pool, the
server and the locally applied edit to agree after each batch.

## Session (`session.rs`) and strings (`strings.rs`)

`Session::dispatch(intent)` handles one `Intent`, sends the next request if it may, persists what
changed, and returns a `Snapshot` (spec §3.2). Effects in a snapshot are emitted once;
`Session::snapshot()` gives the same view without effects. Time enters only as `now` (epoch
milliseconds) on the intents that need it.

| Intent | Does |
|---|---|
| `Load` | Builds the cache from the four stores; then the first pull, or a delta and a reconcile when due |
| `TokenSaved`, `SignOut` | A token is stored (the core never sees it); sign-out resets the session |
| `Online`, `Focus`, `Tick`, `SyncNow`, `ReconcileNow` | Network state; deltas on focus, every 5 minutes, by hand, with the day's first reconcile; the end of a 429 wait. A delta asked for while one runs is ignored, so a change made elsewhere after its read shows at the next one (D106) |
| `Response`, `NetworkError` | The answer to a `Request` effect, by id; a stale id is ignored |
| `PersistFailed` | A toast |
| `Run { op }` | Plans against the cache: a refusal is a toast; delete tag, delete bookmarks, a subtree-mode edit that touches more tags than bookmarks (design page 26: the tags inside the subtree as chips, `移動` or a danger `移除`), and batches over 20 requests are confirmed first; otherwise queued |
| `Undo { record }`, `Redo { record }` | Runs the latest record as `Op::Restore` through `Run`; nothing to undo, a stale `record` or a running write is a toast (D46) |
| `Confirmed`, `Dismissed` | Answers to a `Confirm`: run, retry the rest of a stopped batch, rebuild the catalog |
| `ShowInbox`, `ShowHealth`, `ToggleOpen`, `OpenAll`, `SetQuery`, `SetCollection`, `Select`, `SetMaxDepth` | View state |
| `ShowTree { tag, root }` | A place, or with no `tag` the row `root` (`root: true`), else no place, which lists every bookmark (`View::root`) |
| `SetKeyword { name, mark }`, `DropTerm { term }` | Rewrite the query with `query::set_keyword` and `drop_term` |
| `SetText { text, exact }`, `ClearFilters` | The text search; clearing it and the keywords |
| `SetSubtree { on }` | The 只列這層 / 含子 tag switch; `list` is then the subtree of the shown tag, with each entry's relative paths in `under`, or every bookmark at the root. With no place it changes nothing in the list |
| `Locale { languages }` | `navigator.languages`, for 跟瀏覽器; kept across sign-out |

| Effect | Host does |
|---|---|
| `Request { id, base_url, method, path, query, body }` | One HTTP call, adding the token; answers with `Response` or `NetworkError` |
| `Persist { upserts, deletes, collections, catalog, sync_state }` | Writes IndexedDB |
| `Toast { text, tone, action }` | Shows it; `action` (`{ undo, record, label }`) is a 復原 or 重做 button that dispatches `Undo` or `Redo` with its `record` (D46) |
| `Confirm { title, tags, lines, note, confirm, cancel, danger, unasked }` | Shows the dialog; answers `Confirmed` or `Dismissed`. Focus starts on cancel when `danger`, and on the dialog itself when `unasked` (a stopped batch or a lost catalog, opened without the owner asking), where Space, Enter and Esc do nothing (D89); after an answer, focus never lands in the next dialog except by its autofocus |

- `can_edit` needs a token, a connection and a finished first pull; requests need only the first two
  (D84).
- One request at a time; writes go before background reads. `Held` hands back a request the host kept
  for over 2 s (`HELD_MS`), and the core asks anew; like a 429 or a lost connection, it makes the next
  write read again (D113). A 429 waits until its reset and the
  status line counts down; a 401 sets `auth: rejected`, shows the token banner and stops editing
  until `TokenSaved`.
- A batch that fails is kept by its own dialog, so two stopped ones stay apart (D88): the dialog says where it stopped, what is done and what is left, and
  offers to retry the rest; 稍後 (`Dismissed`) drops the batch and its red progress, leaving the
  rest undone. It and the progress count bookmarks (`Batch::bookmarks`, `bookmarks_left`), not
  calls: a bulk call counts each id, and names its bookmark when it has one. A network error may
  have landed with its response lost, so its dialog says 不確定有沒有寫入 and 還沒確認 instead of
  沒有寫入 and 沒動 (D18). A lost catalog asks to rebuild once per
  sync, never with a dialog already open, and builds nothing if a sync found it again (D90).
- A batch that finishes toasts what it did (`strings::done`, page 21: "2 個書籤加上「閱讀/待讀」，
  已離開收件匣").
- Undo (D46, spec `2026-12-21-undo.md`): a batch keeps an `ops::Record` when it plans (tags,
  catalog entries and fields before and after; none for deletes, adds and settings). When it
  finishes, the record goes on the undo stack (50 steps, memory only), the redo stack clears, and
  the toast carries a 復原 action. `Undo` / `Redo` (`record` set by a toast's button, which refuses
  when it is no longer the latest) run `Op::Restore`. Its plan does a three-way check per bookmark,
  path and field: at the state the change left → write the other state; already there → skip;
  anything else → `Refusal::Changed`, which also drops the record. `plan_calls` renames back in
  bulk after a subtree move, else one `DeleteTags` and an `AppendTag` per string when safe. A
  finished undo moves its record to the redo stack, and the toast offers 重做. ⌘Z while a write
  runs is refused with a toast.
- `Op::Group { ops }` (D55) carries several picks: `plan` plans each part on the pool the parts
  before it leave and merges the edits, skipping a folder op inside another picked folder; any
  refusal refuses the whole. One batch and one record; a group made only of subtree moves renames
  in bulk both ways (`backend::subtree_moves`), else per-bookmark updates. A group with a delete
  tag or Link folder is confirmed like one. After a rename, move with subtree or merge, the shown tag and the open tags
  follow to the new path; after deleting the shown tag (or one above it) the view goes to its
  parent.
- `Session::members(tag)` lists the bookmarks at an escaped path or below it (Paste of a copied
  tag).
- `Session::bookmarks(ids)` gives the cached bookmarks with those ids (a duplicate-URL finding's
  list).
- `Session::duplicates(link)` lists the bookmarks whose link matches after `normalize_url` (spec
  §8.5: scheme and host case fold, a trailing slash drops, queries stay), for the add form.
- `Session::complete(text, places, limit)`, path tags alone with `places`, gives the tag picker its completions (`views::complete`): tags
  whose escaped path contains the text, case folded; paths starting with it first, then a segment
  starting with it, then anywhere, each by count.
- `Session::export(now)` is the backup file of spec §8.7: pretty JSON `{ version: 1, exported,
  bookmarks, collections, catalog }`, the bookmarks every live record by id (the meta raindrop
  left out, so the count is the views' total), the catalog the Tag catalog's own JSON. The token
  never reaches the core, so it cannot be in the file. The web host names the download
  `wenmarks-export-YYYYMMDD.json` on the local date (Settings → 匯出, page 25).
- `Session::suggest(text, limit)` gives the search box its keywords; they count what a pick would
  leave, without the text being typed.
- The filters stack (D134): place AND keywords AND text AND collection. The tree and `root_count` count
  without the place, the keywords (`keywords`) and `matches` with it, the collections without the
  chosen one, always over the whole subtree. Only the switch decides what `list` and `folders` show.
- The snapshot carries the status line and banner (the first-pull banner with a `meter` percent),
  the batch progress, the catalog warning, the view, the query's `chips`, the tree (open tags expanded), the keywords, the list for the mode, totals, the
  collection facet, health findings with their labels (in that mode), the catalog space,
  the stored sync times, and `reconcile_calls`, the requests a reconcile would take now
  (`FullPass::calls`: two for collections, then one per 50 bookmarks plus the last page). The list
  holds every bookmark of the view; the web host renders only the rows in view (M2).

`strings.rs` holds every text the core produces, in 繁體中文, 简体中文, English and 日本語 (spec
§8.10): status lines, banners, dialog texts, call notes, operation labels, refusal and error
messages, and health check names. The 繁體中文 texts that appear in the design pages are copied
from them (`design/system/pages/*.tsx`, `design/system/sample.ts`). The language is ambient per
thread (`strings::set_lang`); the Session sets it at `dispatch`, `snapshot` and `tag_refusal` to
`Session::lang()`: the account's `lang` setting, else `Lang::from_browser(languages)`
(`zh-Hans`, `zh-CN`, `zh-SG` → 简体中文, other `zh` → 繁體中文, `ja`, `en`, else 繁體中文). A
stopped batch's counts name its action (page 42: "前 18 個已經加上 閱讀/書").

Settings (spec §8.10): `Run { op: SetLang | SetTheme }` shows the new value at once
(`Snapshot::settings`, `Snapshot::lang`) and queues a batch that writes it to the Tag catalog
(delta, then read-modify-write). The same value again does nothing; offline it is refused like any
edit. Once no settings batch is queued or stopped, the cache's value shows, so a dropped write
falls back to the account's value. A delta that reads another device's change updates the cache
and persists it in the `catalog` store (`CatalogStore::settings`).

Tests: a headless host runs the effects against `fake::Server` and keeps the stores: first pull,
Inbox triage, rename, delete tag with its confirmation, and a reload from the persisted stores;
refusals, a 429, a failure with retry, offline and a 401; a large batch and a lost catalog; the
views and health; language and theme settings (shown at once, written with unknown keys kept, read back from another device, refused offline, a dropped write falling back); serde round trips of every intent and effect and of a snapshot; and a check that
no intent, effect or snapshot key holds a token (only the `has_token` flag) and nothing mentions
`Authorization` or `Bearer`.

## wasm surface (`wenmarks-ffi`)

`wenmarks-ffi` (with `wasm-bindgen` 0.2.130 and `serde-wasm-bindgen` 0.6.5, as named in ADR 0002) exports one class, `Session`: `new Session()`, `dispatch(intent)` (returns the
snapshot with its effects), `snapshot()` (without effects), `complete(text, places, limit)` (tag-picker
completions, `[{ path, count }]`) `members(tag)` (ids, for pasting a copied tag), `duplicates(link)` (bookmarks, for the add form), `bookmarks(ids)`, `tag_refusal(text)` (`Session::tag_refusal`, `ops::path_refusal`: the refusal text for a typed tag path the op would refuse, by the same rules as `plan` (spec §8.9), checked before the picker or the new-tag dialog closes) and `export(now)` (the backup file's JSON text). Intents go in and snapshots come out
as plain JS objects through `serde-wasm-bindgen` (JSON-compatible: maps as objects, ids and
`now` as numbers). It holds no logic.

`wasm-pack build crates/wenmarks-ffi --release --target web --out-dir ../../web/pkg` builds the
bundle, without a `wasm-opt` pass. `web/smoke/session.test.ts` (`bun test --tsconfig-override web/tsconfig.json web/smoke`) loads it with
`initSync`, runs first pull, Inbox triage, rename and delete tag against a minimal in-memory
Raindrop whose items copy the M0 fixture, checks that nothing on the wire mentions a token, that the detail pane gives a `javascript:`
link no href and shows an escaped tag unescaped, and times a load of 10,000 synthetic bookmarks (68 ms on an Apple silicon Mac, 2026-12-17; the limit is 1 s,
spec §6).

## Web host (`web/`)

`scripts/build-web` builds the wasm, type-checks `web/` and runs `web/build.ts`, which writes
`web/dist/`: `app.js` (esbuild, the version from the workspace `Cargo.toml` and the build stamp
`git describe --always --dirty` plus the UTC time compiled in), `app.css` (Tailwind 4 over the
tokens of `design/system/theme.ts`, in the cascade order of the design build), `index.html` and the
wasm. The app and the design pages share one JSX runtime, `design/system/jsx/jsx-runtime.ts`, so an
update of the design scaffold also needs `scripts/check-web` (D126). `web/serve.ts <root> [port]` serves it with `no-store` on every response
and gzip for the page, script, stylesheet and wasm (D100: 0.55 MB a start, not 3.07 MB).
`scripts/deploy`
stops on an uncommitted or untracked file, or when another commit with the same version is served
(D143), runs `check-core` and `check-web`, stops again if the
files or the commit changed meanwhile (D101), then copies the tested `web/dist` into
`~/.local/share/wenmarks/releases/<UTC time>-<describe>/public/` and runs the leak check over it. It refuses a
build that names the home folder; `build-web` and `check-core` remap that path out of the wasm. Then it
uploads the release to `https://wenmarks.turkeyang.net` with `cf deploy` (`cloudflare.config.ts`,
[ADR 0006](../adr/0006-public-address-only-with-cf.md)) and compares every file served there. An expired
Cloudflare login needs `cf auth login`, by the owner.

The version is `version` in `Cargo.toml` (and the two `wenmarks-*` entries of `Cargo.lock`). Every
deploy of a new commit raises it: the middle number for a new feature (0.3.0), else the last one
(0.2.1). The changelog names it in the entries of that deploy; there are no tags or GitHub releases.

`web/static/_headers`, in Cloudflare's form, lists the headers for all files: no framing, `nosniff`, no
referrer, no indexing. `serve.ts` and the browser tests send them too. For the page alone it says
`no-transform`, so Cloudflare adds no script of its own.

A start that fails (D95) shows a message, the reason and a reload button: `web/build.ts` writes
`failed.ts` into `index.html` as `startFailed`, called by `start()` and by an `error` listener of
the inline script when `app.js` does not load.

`index.html` carries a Content-Security-Policy (D102), written by `web/build.ts` with the hash of
the inline script. Only `app.js`, that script and the wasm run, and the page reaches only its
origin and `https://api.raindrop.io`: a new backend needs its origin in `connect-src`. Inline
`style` attributes are allowed; inline handlers (`onclick=`) are not. It needs Safari 16 or later,
and a `<meta>` policy cannot stop framing, so `_headers` does. The browser tests run under it, and anything it blocks
fails them.

The host is `web/src/main.tsx`. It dispatches one intent per gesture and renders the snapshot
through the pure functions of `render.tsx`, putting each region into the page only when its
markup changed (scroll, typed input and focus are kept). It runs the effects:
- Requests go one at a time through `limiter.ts`: a bucket of 120 a minute, with `/tags` also
  drawing from one of 60. `x-ratelimit-limit` corrects the rate, and `remaining: 0` holds every
  request until the reset.
- Cache writes go to `idb.ts`.
- Toasts and dialogs are shown by the host.

Language and theme (spec §8.10):
- `strings.ts` holds the host's labels in four tables, one per language; `NAV`, `S`, `PHONE` and
  `HINTS` are live bindings that `setLang` swaps, and `num` formats counts with `Intl` in the
  current language. `browserLang` mirrors the core's `Lang::from_browser` for the 跟瀏覽器 label.
- The host dispatches `locale` with `navigator.languages` before `load` and on `languagechange`.
  After every snapshot it applies `snapshot.lang` (the tables, `<html lang>`; a new language
  remounts the page, once no typed text is unsaved) and the theme: the `theme-dark` class on `<html>` for 深色, or for 跟系統
  when `prefers-color-scheme: dark` matches (followed live), plus the `theme-color` meta.
- `web/build.ts` emits the `COLOR_DARK` roles under `.theme-dark`. `index.html` carries an inline
  script that applies `wenmarks.prefs` (`localStorage`, the last applied `{lang, theme}`, written
  while signed in) before the app loads; sign-out removes it.
- Settings: desktop has a 語言 `<select>` and a 主題 segmented switch (page 25); the phone has two
  rows that open a checked list each (page 33, `ui.settingsPage`, back returns). They run
  `set_lang` and `set_theme`; offline the core refuses with a toast and the menu goes back.

Writes (M3):
- Multi-select is screen state beside the core's cursor: Space, ⌘-click and Shift-click check rows;
  the Inbox shows the checkbox. An operation acts on the checked rows, else the cursor row. A new
  list clears the checks, and a row that leaves the list leaves them. When the cursor row leaves
  (tagged out of the Inbox), the cursor takes the row now at its index.
- The tag picker (T, ＋ 加 tag, 加 tag) floats by the last target row: completions from
  `complete`, a 建立「…」 row for a new path, Tab keeps a chip, Enter adds every chip plus the
  highlighted row, each as one `add_tag`. Its frame is drawn once and only the chips and options
  regions change, so typing never replaces the input and an input method keeps composing.
- A form or the picker runs its op first and closes only when the core took it (`accepted`): a warn
  or danger toast among the effects means refused, and what was typed stays (D92).
- Unsaved text (D93): `dispatch` stops every intent in `MOVES` while a detail field is edited, and
  `render` holds back a layout or language change while `unsaved()`. Host-only moves (a folder row,
  a screen) call `blockedByEdits()` themselves.
- A bookmark changed elsewhere while its field is edited (D103): `put` keeps the typed text as long
  as the field belongs to the same bookmark and toasts `editsKept`; `saved` holds the text last sent,
  so the page's own save is not taken for such a change. With the bookmark gone, `put` (the detail
  panel) or `settle` (the edit sheet) toasts `editsDropped`.
- A redraw between the press and the release of the mouse replaces the pressed row, and the browser
  then sends no `click` (D105, D116). So `whenReleased` holds back the search box's loss of focus
  (`ui.typing`, which moves the highlight), a typed query that comes due, a toast that times out, and
  what the intents in `UNASKED` (a reply, a tick, …) show; `dispatch` still runs those at once, so
  only the drawing waits. Only the left button counts, and a move with no button down ends a press
  whose release never came. During a drag, new data shows after the drop.
- The search box holds the text search. What is
  typed runs after `QUERY_DEBOUNCE_MS`; until then it is kept in `typed`, and `render` leaves the box
  alone (D99). An action that reads or changes the filters calls `runTyped()` first; `clearFilters()`
  (Esc, the ✕, a saved query) replaces text that has not run.
- Search bar (D134, page 12): `#exact`, `#chips`, `#chip-more` and `#suggest` are regions beside the
  input, so typing never redraws it. `fitChips()` hides the last chips while the text has less than
  `TEXT_MIN` and counts them on the `+N`. A chip's menu is the keyword menu with `chip` set, without 拿掉 (D141): from there a
  change filters the page that is shown, while a pick from the list (`pickKeyword`) opens the one view.
- The one view: `Ui.rootFolded` folds the root row, `takesKeys()` and `enterSection()` run the cursor
  through the tree, the keywords and the saved queries (`Ui.pane`). `wenmarks.view` in localStorage
  keeps the switch and 模糊 / 精確 (`keepView()`; cleared on sign-out).
- Dialogs, the popup and the toasts are three regions, so a toast or a batch step never redraws an
  input.
- The detail panel's chips remove a tag from the cursor row (`remove_tag`); with two or more
  checked rows it shows the selection summary with 加 tag and 刪除.
- The tag menu (page 23) opens on right-click, ⇧F10 or the context-menu key: 重新命名… (F2) and
  描述… ask in a one-field dialog; 移動到… and 合併到… use the picker to choose one existing tag
  (never the tag or one below it; 移動到… offers 最上層); 刪除 tag… (⌫) goes to the core's
  confirmation.
- ⌘Z / ⇧⌘Z dispatch `Undo` / `Redo` unless focus is in a text field, which keeps its own undo; a
  toast's 復原 / 重做 button dispatches them with its record and stays 8 s instead of 4 (D46).
- Folder rows multi-select with bookmarks (D55): `ui.picked` beside `ui.checked`, `anchor` a
  bookmark id or a folder path; `pickedGroup()` and `groupOp()` turn the picks into one `group` op
  for drag, Paste and the group menu and picker (MVP spec §8.8).
- Panels (D36): `layout` in `main.tsx`, kept in localStorage `wenmarks.layout` (cleared on sign
  out); `applyLayout()` sets the `#sidebar` / `#detail` widths and `hidden`, `[data-resize]` grips
  drag them, `togglePanel()` serves ⌘B / ⌥⌘B and the top bar buttons (`paneButton()`; MVP spec §8.8).
- Side panel sections (D121): `layout.sections` holds what is open and the dragged heights;
  the tags and the keywords share what is left until a divider beside them sets a height (`fills()`,
  D134). `applySections()` sizes them, again whenever the saved queries or the collections change;
  `[data-divider]` grips drag, `toggleSection()` folds. `layout.nav` is the dragged height of the
  destinations (`#nav`, D132), null for all of them; `showDestination()` scrolls the shown one into sight.
- Cut, Copy and Paste (⌘X, ⌘C, ⌘V): bookmarks cut in the tree view remember the tag shown and
  Paste moves them (`move_tag`); copied, or cut outside the tree view, Paste adds the tag. A cut
  tag pastes as `reparent`; a copied tag adds the target to its bookmarks (`members`). Paste goes
  to the tag under the tree cursor; a cut is used once.
- List order (D79, pages 29, 37): the core always lists newest first; `sorted` in `web/src/sort.ts`
  reorders `list` and `under` as each snapshot arrives, so rows, ranges and the cursor index need no
  other change. The title order is kept while ids and titles stay the same. `wenmarks.sort` in
  localStorage holds the choice (cleared on sign-out).
- The detail panel edits title, URL and note (page 22): E focuses the title, Enter (⌘Enter in the
  note) runs `edit_bookmark`, Esc puts every field back. Edits survive a redraw while the field
  still belongs to the same bookmark; while a field differs from the saved value, moving the cursor
  or the view is refused with a toast, so typed text is never dropped. 刪除 and Del run
  `delete_bookmarks` through the core's confirmation (focus on 取消).
- The header's 新增 opens the add form (page 22): URL, optional title, tags through the tag picker
  (mode `form`, raised over the dialog; Esc closes only the picker), collection (default
  Unsorted). The URL's duplicates show as it is typed and the button becomes 仍要新增; Enter in
  URL or title runs `create_bookmark`. A link the host's `safeLink` rejects keeps the form open
  with what was typed while the core's refusal toasts.
- Empty tags (page 23): the tag menu's 新增子 tag… and the ＋ beside the Tag tree heading ask
  for a name (a path; `/` makes levels) and run `create_tag` under the tag or at the top level.
- Tag names (page 27, spec §8.9): the create and rename dialogs ask `tag_refusal` before they
  close; a refused name keeps the dialog with what was typed, the field framed in danger and the
  core's reason in place of the note. The picker and the add form's tags toast the reason and stay
  open.
- Health (page 25): each finding's button runs its offer. Merge into parent, merge and move open
  the target picker (the parent or the finding's other tags listed first); delete tag goes through
  the core's confirmation; remove tag runs; 檢視 sets the query, or for duplicate URLs lists the
  bookmarks in a dialog where a row goes to its bookmark (its first tag in the tree, else the
  Inbox). A bad name's 重新命名… opens the rename dialog; 轉成 NFC… (or 去掉空白…) opens it with
  the normalized name filled in, so the rename merges into a tag already spelled so.
- Drag: bookmark rows and tag rows drag onto tag rows. The row under the pointer shows 移到這裡 or,
  with ⇧, + 連結 (adds the tag); a tag never drops on itself or below itself. Dropping runs the same operations
  as Paste. The drag image is the chip of page 23.
- The keyword list (pages 12, 26): a click or Enter on a row runs `set_keyword` include, ⇧-click or
  ⇧Enter exclude; a click on a picked one takes it out, whatever its group.
  The list keeps its own cursor (`Ui.keyword`), so ↑↓ never change the query. Rows come in the
  core's order under a 第 N 層 heading per `tier`, and show its `mark` and `level`: an accent `•`
  and a heavier name for related, a dim name at count 0.
- Folding levels (D133): `layout.levels` holds the folded tiers, shown through `Ui.foldedLevels`;
  `toggleLevel()` folds. `keywordRows()` in `render.tsx` gives the rows for drawing and for the
  keys. On a heading the cursor is `Ui.level` with `Ui.keyword` null, so no keyword key acts;
  `draw()` moves the cursor there when its keyword comes into a folded level.
- Folding or opening all (D144): `foldAll()` sends `open_all` for the Tag tree and sets `layout.levels` for
  the keywords. The root counts as a branch, so the tree's button follows `Ui.rootFolded` alone. Opening 1,220 tags over 12,500 bookmarks took about 25 ms
  in Chrome and 80 ms in WebKit on the development Mac (2026-12-30).
- Subtree mode (pages 12, 26): the list header's 只列這層 / 含子 tag switch runs
  `set_subtree`; indirect rows are dimmed with `↳` and their `under` paths. In subtree mode, Cut and
  Paste, drag and the picker's move send `move_within`, and Del in the list sends `remove_within`
  (移除 tag) instead of deleting bookmarks.

Phone (M4, pages 11, 13, 31–34, 43): at 700 px wide or less the host mounts the phone page instead
(`matchMedia`, swapped live on resize; listeners sit on the document so they survive the swap) and
draws it through `phone.tsx` from the same snapshot and `Ui`:
- A bottom tab bar (書籤, 收件匣 with its count, 健康, 設定). The tab follows the core's mode; the one view
  and the pivot are 書籤 (D134).
- 書籤 is a drill-down: a tag row runs `show_tree` and keeps the tag open (`toggle_open`), so its children are
  in `Snapshot.tree` for the menus. A level lists `Snapshot.folders`, then the list. The nav bar's back goes
  up one level; tapping the tab while on it goes to the root, the filters stay. The root adds the saved queries
  and the collections.
- Every level has the search field, `+ 關鍵字` and the row of chips (`p-search`, which typing never redraws;
  `p-exact` and `chips` are regions in it), then in the scrolling body the line with the count, the switch and
  the order, and the line with 全部列出 (`R.below()`). Offered keywords stand over the list, not in its place.
- The keyword sheet (`Ui.keywordSheet`, region `p-sheet`, under the menu): a tap runs `set_keyword` like a
  click, a long-press opens the three groups, Pivot and 拿掉; a tap on a chip opens the same without 拿掉 (D141). It stays open; its 清除
  takes the keywords, not the text; its button gives `Snapshot.matches` and only closes it.
- 收件匣 and 健康 show nothing of the filters, so `putAside()` keeps the place, the pivot, the query and the text
  in `Ui.aside` and clears them, and 書籤 takes them back. The desktop does filter its Inbox: `relayout()`
  puts them back when the page turns desktop, and aside when it turns phone.
- A bookmark's title is a plain link (tap opens it, long-press is iOS's preview). Lists show 100
  rows, then 再顯示 adds 100 (rows vary in height, so the phone list is not windowed).
- `⋯` on every tag and bookmark row opens the phone menu (page 31), hanging from the button at
  the right edge (above it when it would not fit). A long-press of 500 ms on a row outside its
  link and buttons opens the same menu over a dim; moving 10 px or scrolling cancels it, and the
  click after the release is swallowed. A right-click (or Android long-press) on a row does the
  same; a link keeps the browser's own menu. A tap outside only closes the menu. Offline every row
  shows disabled.
- The tag menu: 重新命名…, 移動到… (`reparent`), 連結到… (`add_tag` on the tag's `members`),
  合併到…, 描述…, 新增子 tag…, 刪除 tag…. The bookmark menu at a tag level: 移動到… (`move_tag`
  off that tag), 連結到… (`add_tag`), 移除「tag」 (`remove_tag`), 刪除書籤…; elsewhere 加 tag… and
  刪除書籤…. Cut, Copy and Paste are not on the phone.
- In subtree mode the
  menu's 移動到… and 移除 send `move_within` and `remove_within`.
- The tag picker is a bottom sheet on the phone (取消, title, the confirm button; 17 px input),
  modes `retag` and `copytag` beside the desktop's: one target, a new path allowed, never the tag
  itself. Health offers that pick a target open the same sheet.
- Inbox select mode (pages 11, 32): 選取 shows the checkboxes and a tap checks a row; the tab bar
  becomes 已選 N 個 · 加 tag, whose sheet adds the tag to every checked row. Applying, 完成, leaving
  the tab or an empty Inbox ends the mode.
- The bookmark menu's 編輯… opens the edit sheet (page 32): title, URL and note save with 儲存
  (`edit_bookmark`; a refusal keeps the sheet and what was typed), chips and 加 tag run at once,
  the excerpt only shows, 刪除書籤… sits apart at the bottom. The sheet keeps its bookmark from the
  core (`bookmarks`), so it stays when the bookmark leaves the list; it closes when the layout
  turns desktop. The nav bar's ＋ opens the add form as a sheet, its tags through the picker sheet.
- The core's confirmations: a destructive one is an iOS action sheet with 取消 apart and focused;
  the rest are alerts, and an unasked one (retry, the catalog lost) has cancel in bold and takes the focus itself (D89).
  Rename, describe and new tag ask in an alert with one field. Toasts sit above the tab bar, or at
  the top while a sheet or dialog covers the bottom.
- Health (page 33): the findings grouped by check, one row each (chips and the bookmark count, or
  the label); a row drills into its detail: what the action does, the chips (a merge shows
  source → target), the first three bookmark titles, and one button that runs the offer as the
  desktop does (the core still confirms). The detail is found again in each snapshot by check and
  label and closes once the finding is gone. The core's call count shows in the confirmation, not
  in the detail.
- Settings (page 33): an iOS grouped list (token masked and 更換 token…, bookmarks, sync status with
  a full comparison's percent, last sync, last full comparison, 立即同步, 完整比對, 同步紀錄, the catalog meter, the depth limit, 匯出 JSON, 關於, 隱私說明 (opens `PRIVACY.md` on GitHub, D131), 登出並清除…) with the
  build stamp under it.
- States (page 43): the phone has no status line. A banner under the nav bar shows the core's
  banner (first pull with its meter, a refused token with 到設定, which opens settings with the token field ready to replace), else offline (離線：可以瀏覽與
  搜尋，連線後才能編輯。), else a rate-limit wait or a sync error from the status line. While a
  batch runs, its toast carries the rate-limit wait instead. The connect screen is full screen
  with no tab bar; empty lists use the phone type sizes.
- Home Screen (page 34): `web/static/` holds the manifest (`display: standalone`) and the icons
  (apple-touch-icon 180, 192, 512, rendered from `icon.svg`); the build copies them into dist and
  adds `viewport-fit=cover` and the apple web-app metas. No service worker. In a Safari tab (not
  standalone) the phone shows a dismissible 加入主畫面 banner when no other banner is up; closing it
  lasts for that page load.

It sends `focus` on window focus and visibility, `online`, and a `tick` every 5 s while visible.
After a 429 it also ticks at the reset. The list renders only the rows in view.

Rules the host keeps (M2 review, BACKLOG D3–D8):
- Only `http:` and `https:` links get an `href` or are opened (`safeLink`); the token lives in
  this origin.
- Sign-out tells the core and drops queued dialogs and cache writes before it clears IndexedDB, so
  a late response is ignored rather than written back.
- A request is aborted after 30 s. One that does not end even then is given up at the next tick, or a
  second after the app comes back in front, where the sync goes on at once; a late answer is ignored (`giveUpLate`, D123).
- The sync record (`synclog.ts`, D123): the last 100 lines of requests (method, path, page, status or
  error, longest time, `x-ratelimit-remaining`) and of starts, taps on the sync buttons and changes of
  visibility or connection, in this origin's `localStorage`. Pages answered in a row are one line. No token, search or
  bookmark content; signing out clears it.
- Cache writes land in order. One that fails is said once, holds back the later ones, and is tried
  again over a new connection with the next write or tick (`save`, D120).
- Keys are ignored while an input method composes (`isComposing`, `keyCode 229`).
- A redraw keeps a focused button by its `data-act`/`data-arg`; `[autofocus]` applies only when
  the region had no focus.
- Tag chips and the breadcrumb split on unescaped `/` and show the segments unescaped.
- `serve.ts` answers a malformed path with 400 and never shows Bun's development error page.

Checked 2026-12-17 in headless Chromium against the built `web/dist`. `fetch` to api.raindrop.io
was stubbed in the page with an in-memory Raindrop built from the M0 fixture item. Checked:
- the connect screen;
- a refused token (banner, read-only);
- the first pull, with the progress banner and meter, and the views filling as pages arrive;
- the tree with keyboard pane moves, the flat view, a query with an exclusion and the filtered
  tree, the collection facet;
- the Inbox of 500, rows in view only, with sticky End;
- health;
- a reload from IndexedDB, with a delta of one request each over `0` and `-99` (since D120 also one for the catalog);
- offline read-only;
- the sign-out dialog, focus on 取消;
- a 429: the countdown, then it resumes.

With 12,500 cached bookmarks, the first full render came 112–123 ms after navigation start. On an
11,000-row list each ↑↓ (dispatch, snapshot through wasm, render) took about 25 ms.
