# One button for every branch in the left panel (D144), and a shorter level heading (D145)

Status: done 2026-12-30, version 0.3.0. Approved 2026-12-29 (a mixed state folds first; no button in the pivot); the owner
approved the look on page 26 on 2026-12-30. Changed after his test the same day, version
0.3.1: folding all folds root too, so the button follows root alone. The rows on root below are superseded.

The owner asks for a small button beside the headings Tag tree and 關鍵字, shown while the section is open,
that folds or opens every branch, with an icon that follows the state; and for 第 1 層 · 最上層 to read 第 1 層.

## Behaviour proposed

| Case | What happens |
|---|---|
| Place | At the right of the heading, before the + of the Tag tree; none while the section is folded. It shows without edit rights too |
| Any branch or level open | The icon and tooltip say 全部收合; a click folds all |
| None open | They say 全部展開; a click opens all. So from a mixed state one click folds, two open all |
| root | Stays as it is when all fold, else only the row root is left; opening all also opens a folded root |
| The shown tag ends up in a folded branch | The place and the list stay; the breadcrumb still names it. The next ↓ or ↑ starts from root, as after folding a parent now |
| The cursor on a keyword whose level folds | It moves to the level's heading, as in D133 |
| A filter is on | The button acts on the whole tree, not only on the branches left. Folded ones stay folded |
| Kept after a reload | Levels are kept on the device, as in D133. The tree starts folded, as now |
| Pivot | No button in this plan; its branches start open |

## Findings

- The web client gets only the rows of open tags, so it cannot open all by itself. The core needs one
  intent that opens or folds every tag; `toggle_open` takes one tag.
- The levels need no core change: `layout.levels` in `web/src/main.tsx`.
- The tree draws every open row, so opening all on a large tag set must be measured.
- The heading text is `S.tier` in `web/src/strings.ts`, in four languages. The phone uses it too, so it
  changes there as well.

## Steps

| Step | Change | Check |
|---|---|---|
| 1. Mock-up | `design/`: two icons, the button in `SidebarSection`, the heading text; pages 12 and 26 | `deno task build` and `deno task shot`. **Stops here until the owner approves the look** |
| 2. Tests first | `web/browser/desktop.test.ts` in Chrome and WebKit: both buttons, mixed state, shown tag folded away, filter on, reload; a core test of the intent; the heading on desktop and phone | They fail on the current build |
| 3. App | `session.rs`: the intent. `web/src`: `types.ts`, `render.tsx`, `main.tsx`, `strings.ts`, `ui/icon.tsx` | `scripts/check-web` and the core tests pass; the time to open all is measured with 12,500 bookmarks |
| 4. Docs and release | Spec §8, `docs/reference/core.md`, CHANGELOG, the version raised, one commit, push, `scripts/deploy` | The served `app.js` hash; `/` returns 200 |
