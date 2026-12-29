# MVP implementation plan — M0 to M4

Date: 2026-12-17
Status: Approved by the owner, 2026-12-17 (BACKLOG T3); executing, tracked as BACKLOG M0–M4
From: [MVP spec](../spec/2026-12-17-mvp.md) §10–§13; design pages 00–43 (`design/`, BACKLOG T2)
Detail: M0 and M1 are written step by step. M2–M4 are written at task level and refined into
steps when each milestone starts (owner 2026-12-17).

## Decisions (owner, 2026-12-17)

| Topic | Decision |
|---|---|
| Build | One script is the only build path: wasm-pack, then esbuild, then `web/dist`, with a build stamp shown in the UI. The pattern follows confy: `wasm-bindgen` + `serde-wasm-bindgen`, `wasm-pack --target web`, `wasm-opt = false`, and `esbuild` + `typescript` as devDependencies run by Bun. |
| Probe token | `secrets/raindrop.env` (`RAINDROP_TOKEN`), written by the owner. Rules: [secrets.md](../reference/secrets.md). |

## Spec changes, applied on approval (2026-12-17)

- §2, §9 and §10: the client is served over HTTPS from M2 on. M4 keeps the phone layout and the
  Home Screen app.
- §13: answered by the Decisions table above.

## Tracking

When this plan is approved, T3 moves to Done and each milestone M0–M4 becomes one BACKLOG row
whose acceptance is its "Done when" line here. Every step follows `conduct.task-commit` (a
changelog line, docs, one commit) and `conduct.verify-real` (checked on the real artifact).

---

## M0 — Live probe (spec §11)

Done when: each of the six unknowns is answered, with its date, in
[raindrop.md](../reference/backends/raindrop.md); fixtures are recorded and sanitized; the
leak check reports 0.

**M0.1 Token leak check.**
- Add `scripts/check-no-token.py`, run with `uv run`, stdlib only. It reads
  `secrets/raindrop.env` itself and counts occurrences of the value in `git diff --cached` and in
  any paths it is given. It prints only the count and exits 1 if the count is not 0.
- Add a row for it to `scripts/README.md`.
- → verify:
  - On a clean tree it prints `0`.
  - Given `secrets/raindrop.env` itself as the path, it prints `1` and exits 1, so no copy of the
    value is ever made.

**M0.2 Probe script, read-only part.**
- Add `scripts/raindrop-probe.py` (uv, stdlib `urllib`, no dependencies). It loads the env file
  itself and sends only `Authorization: Bearer` to `https://api.raindrop.io/rest/v1`.
- It never logs request headers.
- Its output is a JSON-lines log in `docs/tmp/claude-scratch/probe/` with method, path, status,
  rate-limit headers and a sanitized body.
- Read calls:
  - `GET /user`: status only, which confirms the token works.
  - `GET /collections` and `GET /collections/childrens`.
  - `GET /raindrops/0?perpage=50&page=0&sort=-created`.
  - `GET /tags/0`.
  - `GET /raindrops/0?search=lastUpdate:>YYYY-MM-DD` with yesterday's date.
- Pre-flight: the script refuses to go on if any existing tag starts with `wenmarks-probe`. That
  namespace must belong to the probe alone.
- → verify: a run lists every call with 200, and the leak check over the log directory prints 0.

**M0.3 Probe script, write part.**
- Behind `--write`. The script first prints its call list (method, path, tag strings) without
  sending anything. The owner approves that list in the conversation before the real run.
- Every `/tags` call is asserted to name only `wenmarks-probe/…` strings.
- Writes stay inside a temporary collection `wenmarks-probe` and Unsorted (`-1`). Probe bookmarks
  use links under `https://example.com/wenmarks-probe/`.
- Questions and the calls that answer them:

  | # | Calls | Answer recorded |
  |---|---|---|
  | 5 | `POST /raindrop` with `pleaseParse: {}` for each candidate catalog link (`https://wenmarks.invalid/tag-catalog`, then `https://example.com/wenmarks/tag-catalog`), then `GET` it back | The first link stored unchanged, and whether parsing changed `link` or `title` |
  | 2 | Create a bookmark tagged `wenmarks-probe/a b`, `wenmarks-probe/I\/O` and `wenmarks-probe/back\\slash`. `GET` it back. Rename one with `PUT /tags/0` (`replace`). Search for each with `search=#"…"` | Exact strings after create, rename and search |
  | 1 | Bookmark A tagged `wenmarks-probe/Case`, B tagged `wenmarks-probe/case`. Rename `…/Case` with `PUT /tags/0`, then `DELETE /tags/0` of `…/case`, re-reading A and B after each | Whether `/tags` folds case |
  | 4 | One bookmark in `-1` and one in the temporary collection, both tagged `wenmarks-probe/both`. Rename it with `PUT /tags/0` | Whether both bookmarks change |
  | 3 | `PUT /raindrops/0` with `ids` and `tags: ["wenmarks-probe/bulk"]`, then the same on `/raindrops/-1` | Status of each. Whether `tags` appends or replaces |
  | 6 | Note a probe bookmark's `lastUpdate`. `DELETE /raindrop/{id}`. `GET /raindrop/{id}` and `GET /raindrops/-99?search=lastUpdate:>…` | Whether the move to trash changes `lastUpdate` and shows in the `-99` delta |

- Cleanup:
  - `DELETE /tags/0` for every `wenmarks-probe/…` tag.
  - Remaining probe bookmarks are moved to the trash.
  - The temporary collection is deleted with `DELETE /collection/{id}`, which moves its bookmarks to
    the trash.
  - Nothing is deleted permanently (`conduct.no-destroy`). The owner empties the Raindrop trash in
    the app, if they want to.
- Expected cost: under 60 calls, well inside 120 a minute.
- → verify:
  - A second read-only run lists no `wenmarks-probe` tag and no probe bookmark outside the trash.
  - The owner sees nothing new in the Raindrop app except the trashed items.

**M0.4 Fixtures.**
- Run the probe's `record` mode over the call logs to write sanitized responses to
  `crates/wenmarks-core/tests/fixtures/raindrop/`:
  one file per endpoint shape, plus a 429 body and headers if one is seen, else a 429 written by
  hand and marked as such.
- Sanitizing replaces:
  - `_id`, with sequential values;
  - `link`, `title`, `excerpt`, `note`, `cover`, `media`, `domain`, and user and creator refs;
  - real tags, with placeholders that keep the segment structure.
- Rate-limit headers are kept. Request headers are never recorded.
- → verify: the leak check over the fixture directory and the staged diff prints 0. Reading the
  fixtures shows no real title, link or tag.

**M0.5 Record the answers.**
- Write the six answers, dated, into [raindrop.md](../reference/backends/raindrop.md).
- Write the run record to `docs/audit/2026-12-DD-raindrop-probe.md` (calls, statuses, answers,
  cleanup check).
- Mark the spec rules that change:
  - the §5 case-variant row, after Q1;
  - the §4.1 catalog link, after Q5;
  - the §7.3 trash detection, after Q6;
  - the §5 bulk row, after Q3.
- Each changed spec line waits for the owner's approval.
- → verify: §11 items 1–6 each point to a dated answer.

---

## M1 — `wenmarks-core` (spec §3–§8 logic, checks of §12)

Done when:
- `cargo test --workspace` passes.
- `cargo check -p wenmarks-core --target wasm32-unknown-unknown` passes.
- The in-scope `taganize-design` cases are replayed.
- The Bun smoke test drives the built wasm.

The commands live in one script, `scripts/check-core`.

**M1.1 Workspace scaffold.**
- Files:
  - `Cargo.toml` (`[workspace]`, edition 2024, release profile with LTO and `opt-level = "z"` for
    the wasm);
  - `crates/wenmarks-core` and `crates/wenmarks-ffi`;
  - `crates/wenmarks-core/tests/no_fs_gate.rs`, after confy's gate. It forbids `std::fs`,
    `std::env`, `std::process`, `std::net`, `SystemTime` and `Instant` in runtime code.
- Core dependencies, pinned:
  - `serde` and `serde_json`;
  - `roaring`;
  - `rustc-hash`, a deterministic hash with no `getrandom`, so it builds on wasm32;
  - `caseless`, for full Unicode case folding;
  - `proptest`, as a dev-dependency.
- Write `docs/adr/0002-core-stack.md` recording these dependencies and the host stack
  (wasm-bindgen, TS DOM host with no UI framework, Bun, esbuild). Under the dev profile's decision
  scope, core dependencies become an ADR once code builds on them.
- Add a Rust row to [workstation.md](../reference/workstation.md): rustc 1.98.1, the
  `wasm32-unknown-unknown` target, wasm-pack.
- → verify:
  - `scripts/check-core` passes.
  - A temporary `use std::fs;` in core makes the gate fail; it is then reverted.

**M1.2 Paths.**
- Parse and format path tags with the `\/` and `\\` escapes.
- Refuse empty segments and the reserved `(untagged)` name.
- Intern segments.
- → verify:
  - A proptest round-trips `format(parse(s)) == s` for every valid string.
  - The escape cases (`m/I\/O`) are hand-written.

**M1.3 Pool and trie.**
- Nodes with integer IDs, a child map per node, and direct and subtree `RoaringBitmap`s.
- Bookmarks as dense indexes, each with its Raindrop `_id`.
- Loading from cached records keeps prefix tags as stored.
- Ancestor-chain refresh.
- `Pool::verify()` recomputes everything from the records and compares.
- → verify: `verify()` passes after loading synthetic pools of 10 to 10,000 bookmarks.

**M1.4 Query.**
- The `taganize-design` grammar: keywords, `-exclude`, `+include`, rooted `a/b`, fragment
  `*/x/y`, `a|b`, quoted terms, `(untagged)`.
- A folded-segment index for case-folded matching. Tags are stored case-sensitive; queries fold
  case.
- A brute-force linear scan to compare against.
- → verify: a proptest compares query against linear scan over random pools and random queries.

**M1.5 Views.**
- Tree rows with distinct counts, leaf placement and empty tags.
- The filtered tree.
- Flat keyword counts.
- The Inbox, newest first.
- The collection facet, ANDed with the query.
- The meta raindrop is excluded everywhere.
- → verify:
  - Hand-written cases for each `view.*` rule in spec §8.1–§8.4.
  - The meta raindrop is absent from every count.

**M1.6 Operations and the Tag catalog.**
- Local semantics:
  - add, move and remove a tag;
  - rename;
  - move a tag with its subtree (merging on a name clash);
  - merge;
  - delete a tag;
  - delete a bookmark.
- Every refusal comes with a core-owned message. A refused or failed operation leaves state
  unchanged.
- The Tag catalog model:
  - JSON v1 parse and serialize;
  - empty tags;
  - descriptions;
  - an emptied tag is added in the same operation;
  - the 10,000-character budget, with refusal past it;
  - renames, merges, moves and deletes rewrite catalog entries.
- Port `check_known` from `~/.omp/agent/skills/taganize-design/scripts/taganize.py` to
  `tests/taganize_cases.rs`.
  - Cases kept: queries, distinct counts, move/copy/remove, Inbox, refusals, the case-variant miss,
    rename, reparent-merge, merge into an ancestor, delete tag, delete bookmark, and the health hand
    case.
  - Cases skipped, because they are out of MVP scope (spec "taganize-design rule coverage"):
    `copy_folder`, `fork`, `restore`, `cleanup_empty`, and the case-sensitive switch. Each is
    listed in the file header with its reason.
- → verify:
  - The ported cases pass.
  - A random operation sequence (proptest) passes `verify()` after every step, with a query and
    linear-scan comparison every 20 steps, as `selftest` does.

**M1.7 Health (spec §8.6).**
- Checks:
  - single-member leaves;
  - near-duplicate segments;
  - identical member sets;
  - over-deep paths (default limit 4);
  - facet-root reuse;
  - duplicate URLs, using the §8.5 normalization;
  - empty tags;
  - prefix tags kept beside their descendants;
  - case-only variants.
- Each finding names the single operation it offers.
- → verify:
  - The ported health case passes, with its own depth limit.
  - Hand-written cases cover prefix tags, case variants and URL normalization (`http` = `https`,
    host case folded, trailing slash dropped, `utm_*` kept).

**M1.8 Backend trait and the Raindrop planner (spec §5, §7.6).**
- A `Backend` enum with one `Raindrop` variant.
- Each capability plans `Request { method, path, query, body }` and parses responses into records.
- Rate-limit headers are parsed.
- Each operation becomes a call plan, following the §7.6 table.
- `Unsupported` falls back to per-bookmark calls.
- The case-variant route follows the M0 answer to Q1.
- → verify: fixture tests from M0 (responses in, expected requests out), covering every capability,
  a 429, and a malformed body refused with a message.

**M1.9 Sync and write batches (spec §7).**
- Sync paths:
  - first pull (collections, then pages, then the catalog);
  - delta with day-granularity re-read;
  - the `-99` delta (M0 Q6 showed it works);
  - reconcile (daily, or on every start for small accounts, or by hand).
- Catalog read-modify-write, and the trashed or missing catalog warning with confirmed recreation.
- Write batches:
  - start with a delta;
  - apply only server-confirmed bookmarks;
  - stop at the first failure;
  - report what is left;
  - show an estimate when a batch is over 20 calls.
- → verify: scripted response sequences for each path, including a 429 wait, a network error, a
  failure partway through a batch, and the catalog found in the trash.

**M1.10 Session (spec §3.2).**
- `Intent`, `Snapshot` and `Effect` (`Request`, `Persist`, `Toast`, `Confirm`), each with an id
  and emitted once.
- `Session::dispatch`.
- Time comes in only through intents.
- The user-facing strings module in zh-TW, copied from the design pages' text.
- → verify:
  - A serde round-trip for every variant.
  - Headless session scripts over fixtures: first pull, then Inbox triage, then rename, then
    delete tag.
  - The token never appears in any effect or snapshot: there is no token field, and a test asserts
    that.

**M1.11 FFI and wasm smoke.**
- `wenmarks-ffi` exposes `new`, `dispatch` and `snapshot` through `serde-wasm-bindgen`; it holds no
  logic.
- `wasm-pack build --target web` with `wasm-opt = false`.
- `web/smoke/session.test.ts`, run by `bun test`, loads the built wasm and runs the M1.10 session
  scripts.
- → verify:
  - The smoke test passes.
  - Loading 10,000 synthetic bookmarks into the wasm session takes under 1 s (spec §6), with the
    measured time printed.

---

## M2 — Read-only web host (spec §2, §6–§8, §10)

Done when:
- The owner browses their real account in desktop Firefox.
- Desktop Safari renders it.
- The leak check over the deployed release prints 0.

Tasks:

- **M2.1 Handoff list** (`ui-design` skill, references/handoff.md), written into this plan at
  M2 start. It lists:
  - the components used per page;
  - the tokens, from `design/system/theme.ts`;
  - every state union, which becomes a TS or Rust enum with the same names;
  - the substitutes for anything that cannot map.

  The list, written 2026-12-17:

  | Page | Components (`design/system/components/`) |
  |---|---|
  | 10 shell | `DesktopShell`, `TopBar`, `Sidebar` (`NavItem`, `GroupLabel`, `TreeRow`, `Count`, collection rows), `ListHeader`, `BookmarkRow`, `DetailPanel` (`BookmarkForm`: `TextField`, `TagsField`, `TagChip`, `Button`, read only), `KeyHints`, `QueryField` |
  | 20 flat and query | `Sidebar` keyword list (keywords as `TreeRow`), the filtered-tree label with 清除 |
  | 21 Inbox | `BookmarkRow` in the Inbox list (the checkbox and `TagPicker` come with M3), `Toast` |
  | 25 settings, read parts | `SettingsGroup`, `TextField` (masked), `Button`, the cache `dl`, `Meter`; the health list rows, with only 檢視 active |
  | 40 first run | The connect card (`TopBar` read only, `TextField`, `Button`), `Banner` with `Meter` for the first pull |
  | 41 offline and empty | `TopBar` offline status, read-only `DetailPanel`, `EmptyState` |
  | 42 errors | `TopBar` rate-limit status, `Dialog` with `CallNote` for every `Confirm` effect, the danger `Banner` for a refused token |

  - **Tokens.** Every group of `design/system/theme.ts` (`COLOR`, `TEXT`, `RADIUS`, `SHADOW`,
    `FONT`) and the `hatch` utility of `design/system/styles.css`. `web/build.ts` imports both from
    `design/`, so the names cannot drift; no token is added.
  - **States.** `RowState`, `BookmarkRowState`, `ChipState`, `ButtonTone`, `ControlState`,
    `FieldState`, `NavState` and `Tone` keep their names and members in `web/src/ui/`. `Tone` is
    the core's `Tone`. `Destination` (`tree`, `flat`, `inbox`, `health`, `settings`) maps onto the
    core's `Mode` (`tree`, `keywords`, `inbox`, `health`); `settings` is a host screen. `hover` and
    `pressed` become `hover:` and `active:` variants with the same tokens. The `focus` row is the
    core's selection, drawn with the same ring.
  - **Substitutes.**
    - The fixed 1280×800 `DesktopFrame` becomes the full window (`h-dvh w-full`), resize-aware.
    - `QueryField` and `TextField` draw text and a caret; the app uses real `<input>`s with the
      same frame classes. Masked fields are `type="password"`. The query term tinting (`-x` red,
      `+x` green) cannot show inside a plain input and is dropped.
    - Long lists render only the rows in view (52 px rows, `h-13`), so 10,000 bookmarks scroll.
    - Dates come from `created`: `M/D` this year, `YYYY/M/D` before.
    - Static labels live in one host catalog, `web/src/strings.ts`; messages with data come from
      the core in the snapshot.
- **M2.2 Web scaffold.**
  - Files:
    - `web/package.json`: `esbuild`, `typescript`, and `tailwindcss` 4.1.18, the version the design
      pins;
    - `tsconfig.json`;
    - `web/src/`: `main`, `types` (serde mirror), `http` (the only reader of the token), `limiter`,
      `idb`, `render`.
  - CSS is compiled with Tailwind from the design tokens and `styles.css`. Class lists are copied
    from the design pages.
- **M2.3 Build.** `scripts/build-web` runs wasm-pack, then `bun web/build.ts`, producing `web/dist`.
  The build stamp is `git describe --always --dirty` plus the build time, shown in settings.
- **M2.4 Serve and deploy.**
  - `web/serve.ts`: a static server with `no-store` on every response and `application/wasm` for
    wasm files.
  - `scripts/deploy` publishes a tested release; see [core.md](../reference/core.md).
- **M2.7 Read-only screens**, matching the design pages:
  - shell and layout (page 10);
  - tree, flat view and query (20);
  - Inbox, read only (21);
  - collection facet;
  - settings: token entry, cache status, manual delta and reconcile, catalog space, sign-out, build
    stamp (25, read parts);
  - first run (40);
  - offline and empty (41);
  - errors (42).
- **M2.8 Sync wiring.**
  - IndexedDB stores per spec §6.
  - One request at a time through a 120-per-minute token bucket, corrected by the response headers.
  - A 429 waits until reset.
  - Delta on start, on focus, and every 5 minutes while visible.
  - First-pull progress, with views opening on what has arrived.

## M3 — Writes (spec §7.5–§8.8)

Done when every operation is checked against the Raindrop web app, and an exported file is opened
and its counts match the views. The tasks run in the spec's order:
- **M3.0 Handoff** (written 2026-12-18, owner approved M3 with BACKLOG F1 the same day):
  - Components copied from `design/system/components/` into `web/src/ui/`: `Checkbox` and the
    `checked` row (bookmark), `Menu` and `TagPicker` (menu), `TextField` as a real input and
    `TagsField` with removable chips (field), the `dropMove`/`dropCopy` tree rows.
  - Core additions, each with Rust tests and a smoke check:
    - a done toast when a batch finishes (page 21: "2 個書籤加上「閱讀/待讀」，已離開收件匣");
    - `Session::complete(text, limit)` for the tag picker (case-folded, as queries are);
    - `Op::EditBookmark` (title, URL, note; the tags change through the tag operations) and
      `Op::CreateBookmark` (URL, title, tags, collection), each one `PUT` or `POST`;
    - `Session::duplicates(link)` for the add form (`normalize_url`, spec §8.5);
    - `Session::export(now)`, the JSON of spec §8.7, built from the cache the core holds.
  - Multi-select is host screen state: a checked set beside the core's cursor (`view.selection`).
    Space, ⌘-click and Shift-click change it; the checkbox shows in the Inbox (page 21) and the
    rows fill in every list. An operation acts on the checked set, else on the cursor row.
  - After an operation removes the cursor row from the list (tagging an Inbox row), the cursor
    stays at the same index (page 21: "焦點移到下一列").
  - Cut, Copy and Paste (spec §8.8, `taganize-design` operations guidance): bookmarks cut in the
    tree view remember the tag shown, so Paste onto a tag is `MoveTag`; cut anywhere else, or
    copied, Paste is `AddTag`. A tag cut then pasted onto a tag is `Reparent`; a tag copied then
    pasted adds the target tag to the copied tag's bookmarks (`AddTag`). Paste targets the tag
    under the tree cursor or the tag the menu was opened on.
  - Creating an empty tag has no mock-up: the tag menu gains 新增子標籤…, and the sidebar's tag
    label gains ＋ for a top-level tag. The design page changes first.

- **M3.1 Inbox triage** (page 21): multi-select, a tag picker with completion and inline create, and
  a keyboard flow (select, tag, next).
- **M3.2 Tag operations** (pages 23, 24):
  - drag to move and modifier-drag to copy;
  - Cut, Copy and Paste;
  - the `⋯` menu;
  - rename, move with subtree, merge, and delete tag, with counts and Inbox landings shown first;
  - the estimate for batches over 20 calls.
- **M3.3 Edit and delete** (page 22): title, URL, note and tags. Delete goes to the Raindrop trash
  and is named before it runs.
- **M3.4 JSON export** (page 25): `wenmarks-export-YYYYMMDD.json`, without the token. The leak check
  runs on a sample export.
- **M3.5 Add form** (page 22): URL, title, tags and collection (default Unsorted), with the
  duplicate check before saving.
- **M3.6 Tag catalog and health actions** (page 25): create and describe a tag, the space left, the
  refusal past 10,000 characters, and each health finding's single operation.
  - Re-read the BACKLOG Watching row "Tag catalog space refusal" here. Its trigger is an operation
    that may refuse.

## M4 — iPhone 12 (spec §2, §8.8)

Done when the owner uses wenmarks from the Home Screen at home and away.

- **M4.0 Handoff** (written 2026-12-18, owner approved the same day):
  - Phone and desktop share one core session and one `Ui` state; only the render path splits.
    The phone layout is used whenever the viewport is 700 px wide or less
    (`matchMedia("(max-width: 700px)")`, redrawn on change), so a narrowed desktop window shows it
    too. The desktop render is unchanged.
  - Components copied from `design/system/components/` into `web/src/ui/`: `PhoneNavBar`,
    `PhoneTabBar`, `PhoneTagRow`, `PhoneBookmarkRow`, `PhoneSheet`, `PhoneAlert`, and the phone
    sizes of `Menu`, `Toast`, `Checkbox`, `TagChip` and the fields.
  - No core change: a drill-down level is `show_tree(tag)` with `tag` in `view.open`
    (`toggle_open` when it is not); its child tags are the `snap.tree` rows one deeper directly
    under it, and its bookmarks are `snap.list` (`views::at_tag`, leaf placement). The root level
    lists tags and the collection facet, no bookmarks.
  - Back is the nav bar's button only (no History API entries).
  - Long-press: about 500 ms on a row outside its link, cancelled by movement, opens the `⋯` menu;
    the link keeps the iOS preview.
  - Inputs in sheets use 17 px text so iOS does not zoom.
  - `web/serve.ts` gains the `.png` and `.webmanifest` MIME types.
  - No `navigator.storage.persist()`: the Home Screen app's exemption from the 7-day cap is what
    spec §2 relies on (owner, 2026-12-18).
  - The 7-day survival check was a BACKLOG Watching row, closed 2026-12-22 (M4.3); M4 closes on M4.3's device check.
  - Each task is committed on its own; each is checked in headless Chromium at 390×844 with touch
    against the fake, and the desktop at 1440 is rechecked.

- **M4.1 Phone layout** (pages 30–34, 43):
  - the drill-down tree;
  - search;
  - `⋯` menus on every row and tag;
  - long-press outside the link as a shortcut that never suppresses the iOS link preview;
  - Inbox and edit;
  - health and settings;
  - states.
- **M4.2 Home Screen web app**:
  - `manifest.webmanifest` with `display: standalone`, icons and `apple-touch-icon`;
  - no service worker (spec §1).
- **M4.3 Acceptance**:
  - The Home Screen app works on Wi-Fi and on cellular.
  - The token and cache survive more than 7 days without use. Closed 2026-12-22 without the
    check: the owner accepts losing them after 7 unused days.

## Coverage of BACKLOG T3

| T3 asks for | Here |
|---|---|
| Task-by-task steps for M0–M4 | M0 and M1 by step; M2–M4 by task, refined at each start (owner 2026-12-17) |
| The M0 live probe (§11) | M0.2–M0.5; Q1–Q6 table in M0.3 |
| Build-and-serve command (§13) | Decisions; M2.3–M2.4 |
