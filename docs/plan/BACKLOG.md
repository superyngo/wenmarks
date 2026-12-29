<!-- repo-guides template backlog v1 @5.7.1 -->
# Backlog
Status: In progress

## Open
| ID | Opened | Verified | Pri | Finding | Evidence | Effort | Acceptance |
|---|---|---|---|---|---|---|---|
| D131 | 2026-12-29 | 2026-12-29 | P4 | The app has no link to the privacy document; the owner put it off | [PRIVACY.md](../../PRIVACY.md), [plan](2026-12-29-public-repo.md) | S | A link in the app's settings opens it |
| D132 | 2026-12-29 | 2026-12-29 | P4 | Desktop: the block of destinations at the top of the left panel (標籤樹 to 設定) has a fixed height; the owner asks for a divider to drag between it and 標籤, scrolling inside it, and a glossary term for it | `frame()` and `applySections()` in `web/src/main.tsx`: `#nav` is `shrink-0`, about 156 px by its classes, and the tags section has no divider; [plan](2026-12-29-destinations-divider.md) approved, its mock-up waits for approval | S | Mock-up on page 10 approved, then: the divider drags, a double-click resets it, the height survives a reload, the shown destination stays in sight; term in the glossary |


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
| D130 | The owner reconsidered making the repo public (after D128) | Done 2026-12-29 per [plan](2026-12-29-public-repo.md): public with a new history, MIT; the old repo is archived and private |
| D129 | The owner wanted another way to gather resources from other services | Owner 2026-12-28: collecting is not work of this repo. Nothing changes here |
| D128 | The owner considered making the repo public | Owner 2026-12-28: stays private; what it would take is in the [evaluation](../audit/2026-12-28-public-repo-evaluation.md) |
| D127 | The local service was retired (owner), so `scripts/deploy` published nothing and still exited 0 | Done 2026-12-28 per [plan](2026-12-28-publish-only-deploy.md): it publishes to the public address only, with `cf` (ADR 0006) |
| D126 | The web app still had code that `ui-design` before 1.3.0 took from `waterblower/opencut`, a repo with no license | Done 2026-12-26 per [plan](2026-12-26-web-runtime-and-stylesheet.md): the app uses the runtime of `design/system/`, and the stylesheet part of `web/build.ts` is written again. The old code stays in the git history, which matters only if this repo is made public |
| D125 | Desktop: the status line said 同步中 without a percentage during a full comparison; the phone showed it | Fixed 2026-12-26: `status` in `render.tsx` adds `line.meter`, as the phone does. A browser test in Chrome and WebKit fails on the build of `5c808c1` and passes on the fixed one, over the fake |
| D124 | Two skills were newer than the versions this repo was checked against | Checked 2026-12-26: `rust-crossplatform-app` 1.3.0 has nothing that applies here; the `sync` rules of `wens-dev-principles` 2.6.0 are met but one, D125 ([check](../audit/2026-12-26-skill-versions-check.md)) |
| D123 | iPhone: only the sync of a start worked; after it 立即同步 and 完整比對 did nothing until the app was started again, before and after D122, and after a while 連不上 showed (owner) | Closed by the owner 2026-12-25: everything works there on `20261225T010519Z-152fe8c`. That release gives up a request the browser never ends after 30 s, reproduced over the fake in Chrome and WebKit, and the phone's settings show the sync status, a full comparison's percent and time, and a sync record to copy. The cause on the iPhone was never seen: the Mac's WebKit does not show the fault, also over the real account's data, and no record of a failure was read. Watched above as "Sync stuck on the iPhone" |
| D122 | Phone: 連不上 api.raindrop.io stayed after a sync, and only signing out and in helped (owner) | Fixed 2026-12-25: a delta or a reconcile that loses its connection or meets a server error goes on from the same page, after 30 s or at once on focus or by hand, and the old error goes while it does; before, one lost request started it over. A delta lists the latest change first and stops an hour before the last one: all 9,563 bookmarks were changed on 2026-12-24, so each took about 192 pages. With one request in eight lost, the built client ends a full comparison of 1,206 bookmarks and its deltas in WebKit, over the fake, where the deployed `4ed3606` started over each time; browser tests in Chrome and WebKit, desktop and phone, fail on that release and pass now. What breaks the requests on the owner's iPhone, and why the first pull stopped at about 4,000, is not known. Deployed 2026-12-25. On the owner's iPhone everything works, and he closed it with D123 (2026-12-25) |
| D119 | Desktop: the panel toggles looked like back / forward buttons of the list (owner) | Done 2026-12-24 (owner picked A): panel icons at the two ends of the top bar (page 10), filled while the panel is open; the left one also on the health and settings pages, the right one only where there is a detail panel; clicks, ⌘B / ⌥⌘B and a 701 px window checked on the built client in Chrome over the fake. Deployed 2026-12-24 |
| D118 | Desktop: in a short or zoomed window the tag tree in the left panel shrank to nothing | Fixed 2026-12-24: the tree keeps 160 px, the saved queries and the collections shrink to two rows first, then the whole panel scrolls. With 15 collections and 6 saved queries in a 1440×900 window the tree was 42 px at 125 % and 0 at 150 %, and is now 160 px up to 175 %; the test fails on `56f8324` and passes now, in Chrome over the fake. Zoom was tried as window size only. Deployed 2026-12-24 |
| D114 | Some browser tests waited a fixed 250 ms for a result they expect, so a slower but right answer could fail them | Fixed 2026-12-23 in the tests alone: all 78 waits were checked; 20 stay, where nothing may happen, and the others wait for the result or for `Page.idle` (no API call, cache write or short timer under way). The slow clicks no longer time their reply either. 20 of 20 full runs pass, and 3 of 3 with replies of 300 ms instead of 10, where the old tests failed D90 and D91. On seven older releases the changed tests fail every test the old ones did |
| D117 | The WebKit test of D110 sometimes failed: the browser's own `autofocus` took the focus back to the link field while the test typed the title | Fixed 2026-12-23 in the tests alone: `Page.fill` waits two frames before it takes the focus. The D110 test passes 200 of 200 runs in WebKit (198 before); a first add typed at once goes wrong 0 of 450 times (21 before) |
| D116 | Desktop: a click did nothing when a reply from Raindrop was drawn between its press and its release | Fixed 2026-12-23: what a reply, a tick, a failed local save, a change of connection or a toast that times out shows waits for the release; the data itself does not wait. A press whose release never came ends at the next move with no button down. The slow-click test fails on `f1e5271` and passes now (Chrome); in 200 WebKit runs of the D110 test no click was lost, and the 2 that failed are D117. Against the fake. Deployed 2026-12-23 |
