<!-- repo-guides template backlog v1 @5.13.0 -->
# Backlog
Status: In progress

## Open
| ID | Opened | Verified | Pri | Finding | Evidence | Effort | Acceptance |
|---|---|---|---|---|---|---|---|
| D146 | 2026-12-31 | 2026-12-31 | P2 | `taganize-design` 4.0.0 splits tags: a path tag starts with `/` and has a place in the tree, a plain tag has none. The app reads `/a/b` as `a/b`, writes tags without the `/`, and cannot rename a keyword everywhere | [Plan](2026-12-31-plain-and-path-tags.md), proposed; skill `references/migrations/v3-to-v4.md`; rules `path.kind`, `pool.unplaced`, `op.rename-keyword`, `op.convert`, `view.primary` (no place, no place filter); `TagPath::parse_stored` | L | Plan approved by the owner; the account converted by a script, then the app handles both kinds (order: owner 2026-12-31); a second click on the selected tag clears the place. Raindrop's bulk rename keeps a leading `/` (probe 2026-12-31) |


## Pending verification
| Item | Closed by | Verifies when | Fallback |
|---|---|---|---|

## Awaiting external
| Item | Blocked on | Ready when |
|---|---|---|

## Watching
| Item | Why not now | Trigger | Re-read |
|---|---|---|---|
| Second backend (Karakeep or another, [ADR 0001](../adr/0001-raindrop-first-pluggable-backend.md) decision 2) | Raindrop serves the owner today | The owner asks, or Raindrop stops serving the need | Then: the backend interface in spec §5 |
| Whole branch vanished after a tag drag (owner 2026-12-21, from D45) | Not reproduced. The drop runs what the target showed at the last `dragover` (+ 連結 or 移到這裡), and Chrome repeats `dragover` while the pointer rests, so a released ⇧ does not turn a link into a move unseen. A plain drag that moves the branch under a collapsed tag looks like a vanish (the target does not open). Another candidate since 2026-12-22: D86, fixed the same day | Seen again with the steps | After D46 (undo makes it repeatable) |
| Sync stuck on the iPhone after a start (D123) | Not seen since `152fe8c`, but its cause is not known. Candidates: a request the browser never ends (fixed), or every request failing until a restart, as in WebKit's open report [257965](https://bugs.webkit.org/show_bug.cgi?id=257965) | 立即同步 does nothing again, or 連不上 stays | The sync record copied at that moment (設定 → 同步紀錄), then choose: reload the page by itself, another connection, or a fix |

## Done
| ID | Finding | Closed by |
|---|---|---|
| D145 | The heading 第 1 層 · 最上層 should read 第 1 層 (owner) | Done 2026-12-30 in the four languages, desktop, phone and design; the browser tests fail on the build of version 0.2.0 and pass on the new one |
| D144 | Desktop: no way to fold or open every branch of the Tag tree or every level of the keywords at once (owner) | Done 2026-12-30 per [plan](2026-12-29-toggle-all-branches.md): a button beside each heading; folding all leaves only root in the tree (0.3.1). The browser tests fail on the build of version 0.2.0 in Chrome and WebKit and pass on the new one |
| D143 | The version shown had stayed 0.1.0 since the start; no step or rule raised it (owner) | Fixed 2026-12-29: 0.2.0, a rule in [core.md](../reference/core.md), and `scripts/deploy` stops when another commit with the same version is served; seen stopping in a clone with 0.1.0 |
| D142 | The heading 收藏集（篩選） should read 收藏集 (owner) | Done 2026-12-29 in the four languages, desktop, phone and design; the browser tests fail on the build of `e5e862e` and pass on the new one |
| D131 | The app had no link to the privacy document | Done 2026-12-29: 隱私說明 in the settings opens [PRIVACY.md](../../PRIVACY.md) on GitHub, on desktop and phone; the browser tests fail on the build of `e5e862e` and pass on the new one |
| D141 | The menu of a search chip offered 拿掉, which the × on the chip already does (owner) | Done 2026-12-29: chip menus on desktop and phone have no 拿掉; the menu of a keyword in the list keeps it (owner). The browser tests fail on the build of `2a5c982` in Chrome and WebKit and pass on the fixed one |
| D140 | Desktop: on a wide window the search bar stopped at 720 px and left the header empty up to the sync status (owner) | Fixed 2026-12-29: the bar takes all the room up to the status, in the design and the app. The browser test measures it at 1920 and 2560 px; it fails on the build of `2a5c982` and passes on the fixed one, in Chrome only, as the WebKit harness cannot resize |
| D139 | The text of a selected row (sidebar destination, collection) had less contrast than 4.5:1: 3.86 light, 3.39 dark | Fixed 2026-12-29 with D135's `accentOnSoft`: 4.60 light, 4.78 dark. The browser test measures both themes; it fails on the build of `2b3da71` in Chrome and WebKit and passes on the fixed one |
| D135 | The text of every tag chip had less contrast than 4.5:1: `accent` on `accentSoft` was 4.12 light, 3.97 dark | Fixed 2026-12-29: a new role `accentOnSoft` (`#2563cc` light, `#78a4f4` dark) for accent text on a soft fill: 4.90 light, 5.59 dark, in the design and the app. The browser tests measure desktop and phone chips in both themes; they fail on the build of `2b3da71` in Chrome and WebKit and pass on the fixed one. The dim `/` between segments is unchanged |
| D138 | Desktop: 描述… on a tag row of the list opened empty when its parent was closed in the Tag tree, and 儲存 then cleared the description | Fixed 2026-12-29: `askDescribe()` also reads the list's own tag rows. The browser test fails on the build of `3a7434a` in Chrome and WebKit and passes on the fixed one, over the fake. The phone did not have it |
