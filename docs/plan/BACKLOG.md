<!-- repo-guides template backlog v1 @5.7.1 -->
# Backlog
Status: In progress

## Open
| ID | Opened | Verified | Pri | Finding | Evidence | Effort | Acceptance |
|---|---|---|---|---|---|---|---|
| D131 | 2026-12-29 | 2026-12-29 | P4 | The app has no link to the privacy document; the owner put it off | [PRIVACY.md](../../PRIVACY.md), [plan](2026-12-29-public-repo.md) | S | A link in the app's settings opens it |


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
| D141 | The menu of a search chip offered 拿掉, which the × on the chip already does (owner) | Done 2026-12-29: chip menus on desktop and phone have no 拿掉; the menu of a keyword in the list keeps it (owner). The browser tests fail on the build of `2a5c982` in Chrome and WebKit and pass on the fixed one |
| D140 | Desktop: on a wide window the search bar stopped at 720 px and left the header empty up to the sync status (owner) | Fixed 2026-12-29: the bar takes all the room up to the status, in the design and the app. The browser test measures it at 1920 and 2560 px; it fails on the build of `2a5c982` and passes on the fixed one, in Chrome only, as the WebKit harness cannot resize |
| D139 | The text of a selected row (sidebar destination, collection) had less contrast than 4.5:1: 3.86 light, 3.39 dark | Fixed 2026-12-29 with D135's `accentOnSoft`: 4.60 light, 4.78 dark. The browser test measures both themes; it fails on the build of `2b3da71` in Chrome and WebKit and passes on the fixed one |
| D135 | The text of every tag chip had less contrast than 4.5:1: `accent` on `accentSoft` was 4.12 light, 3.97 dark | Fixed 2026-12-29: a new role `accentOnSoft` (`#2563cc` light, `#78a4f4` dark) for accent text on a soft fill: 4.90 light, 5.59 dark, in the design and the app. The browser tests measure desktop and phone chips in both themes; they fail on the build of `2b3da71` in Chrome and WebKit and pass on the fixed one. The dim `/` between segments is unchanged |
| D138 | Desktop: 描述… on a tag row of the list opened empty when its parent was closed in the Tag tree, and 儲存 then cleared the description | Fixed 2026-12-29: `askDescribe()` also reads the list's own tag rows. The browser test fails on the build of `3a7434a` in Chrome and WebKit and passes on the fixed one, over the fake. The phone did not have it |
| D137 | For a tag whose name holds an escaped `/`, the detail panel's button said 移除「O」 at `m/I\/O`, and a top-level tag `I\/O` could be dropped on root, where it already is | Fixed 2026-12-29: both read the tag's segments. The browser test fails in Chrome and WebKit without each of the two fixes and passes with them, over the fake |
| D134 | The owner found the two views (標籤樹, 關鍵字) not intuitive and proposed one view where the tree and the keywords stack as filters | Done 2026-12-29: [ADR 0008](../adr/0008-one-view-with-stacked-filters.md), [spec](../spec/2026-12-29-single-view.md), on the desktop per [plan](2026-12-29-single-view.md) and on the phone per [plan](2026-12-29-phone-one-view.md). Browser tests in Chrome and WebKit, desktop and phone, over the fake |
| D136 | At `m/I\/O/x` the breadcrumb `I/O` opened `m/I/O`, and a bookmark or tag dropped on it went there | Fixed 2026-12-29 per [plan](2026-12-29-phone-one-view.md) step 1: a crumb takes the stored path's own prefix. The browser test fails on the build of `025c447`, for the click and for the drop |
| D133 | Desktop: the level headings of the keyword list were plain text; the owner asked to fold them like a branch of the tag tree | Done 2026-12-29 per [plan](2026-12-29-keyword-level-folding.md): a click or ←, →, Enter folds and opens a level, ↑↓ stop at the headings, kept per device. Browser tests in Chrome and WebKit fail before and pass now, over the fake |
| D132 | Desktop: the destinations at the top of the left panel had a fixed height (owner) | Done 2026-12-29 per [plan](2026-12-29-destinations-divider.md): a divider over the tags moves the height, 82 to 164 px, the block scrolls and keeps the shown destination in sight, a double-click resets, kept per device. Browser tests in Chrome and WebKit fail before and pass now; dragged, scrolled and reset with real mouse input in Chrome, over the fake |
