<!-- repo-guides template backlog v1 @5.7.1 -->
# Backlog
Status: In progress

## Open
| ID | Opened | Verified | Pri | Finding | Evidence | Effort | Acceptance |
|---|---|---|---|---|---|---|---|
| D131 | 2026-12-29 | 2026-12-29 | P4 | The app has no link to the privacy document; the owner put it off | [PRIVACY.md](../../PRIVACY.md), [plan](2026-12-29-public-repo.md) | S | A link in the app's settings opens it |
| D135 | 2026-12-29 | 2026-12-29 | P4 | The text of every tag chip has less contrast than the 4.5:1 this repo aims at: `accent` on `accentSoft` is 4.12 light, 3.97 dark | Computed from the tokens while drawing D134; `TagChip` in `design/system/components/tag.tsx` | S | Tag chip text reaches 4.5:1 in both themes, in the design and the app |
| D138 | 2026-12-29 | 2026-12-29 | P2 | Desktop: 描述… on a tag row of the list opens empty when its parent is closed in the Tag tree, though the tag has a description; 儲存 then clears it. The tree's own menu is not affected | Reproduced on the built client over the fake: a description saved at `開發/rust`, reopened empty, saved, gone. `askDescribe()` in `web/src/main.tsx` reads only `Snapshot.tree`, not `Snapshot.folders`. The description can come back with 復原 | S | The dialog shows the kept description from every menu that offers 描述… |
| D137 | 2026-12-29 | 2026-12-29 | P4 | For a tag whose name holds an escaped `/`, two places still cut the path at that `/`: the detail panel's button says 移除「O」 at `m/I\/O` (it removes the right tag), and a top-level tag `I\/O` can be dropped on root, where it already is | `removeButton()` in `web/src/render.tsx`, `onDragOver()` in `web/src/main.tsx`; read in the code while fixing D136, not tried in the app | S | The button names `I/O`, and root takes no top-level tag |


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
| D134 | The owner found the two views (標籤樹, 關鍵字) not intuitive and proposed one view where the tree and the keywords stack as filters | Done 2026-12-29: [ADR 0008](../adr/0008-one-view-with-stacked-filters.md), [spec](../spec/2026-12-29-single-view.md), on the desktop per [plan](2026-12-29-single-view.md) and on the phone per [plan](2026-12-29-phone-one-view.md). Browser tests in Chrome and WebKit, desktop and phone, over the fake |
| D136 | At `m/I\/O/x` the breadcrumb `I/O` opened `m/I/O`, and a bookmark or tag dropped on it went there | Fixed 2026-12-29 per [plan](2026-12-29-phone-one-view.md) step 1: a crumb takes the stored path's own prefix. The browser test fails on the build of `025c447`, for the click and for the drop |
| D133 | Desktop: the level headings of the keyword list were plain text; the owner asked to fold them like a branch of the tag tree | Done 2026-12-29 per [plan](2026-12-29-keyword-level-folding.md): a click or ←, →, Enter folds and opens a level, ↑↓ stop at the headings, kept per device. Browser tests in Chrome and WebKit fail before and pass now, over the fake |
| D132 | Desktop: the destinations at the top of the left panel had a fixed height (owner) | Done 2026-12-29 per [plan](2026-12-29-destinations-divider.md): a divider over the tags moves the height, 82 to 164 px, the block scrolls and keeps the shown destination in sight, a double-click resets, kept per device. Browser tests in Chrome and WebKit fail before and pass now; dragged, scrolled and reset with real mouse input in Chrome, over the fake |
| D130 | The owner reconsidered making the repo public (after D128) | Done 2026-12-29 per [plan](2026-12-29-public-repo.md): public with a new history, MIT; the old repo is archived and private |
| D129 | The owner wanted another way to gather resources from other services | Owner 2026-12-28: collecting is not work of this repo. Nothing changes here |
| D128 | The owner considered making the repo public | Owner 2026-12-28: stays private; what it would take is in the [evaluation](../audit/2026-12-28-public-repo-evaluation.md) |
| D127 | The local service was retired (owner), so `scripts/deploy` published nothing and still exited 0 | Done 2026-12-28 per [plan](2026-12-28-publish-only-deploy.md): it publishes to the public address only, with `cf` (ADR 0006) |
| D126 | The web app still had code that `ui-design` before 1.3.0 took from `waterblower/opencut`, a repo with no license | Done 2026-12-26 per [plan](2026-12-26-web-runtime-and-stylesheet.md): the app uses the runtime of `design/system/`, and the stylesheet part of `web/build.ts` is written again. The old code stays in the git history, which matters only if this repo is made public |
| D125 | Desktop: the status line said 同步中 without a percentage during a full comparison; the phone showed it | Fixed 2026-12-26: `status` in `render.tsx` adds `line.meter`, as the phone does. A browser test in Chrome and WebKit fails on the build of `5c808c1` and passes on the fixed one, over the fake |
