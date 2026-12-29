# Folding levels in the keyword list (D133)

Status: approved 2026-12-29. Step 1 is done; steps 2–5 wait for the owner's approval of the mock-up.

The owner asks that the level headings of the keyword list in the left panel (第 1 層, 第 2 層, …)
fold and open like a branch of the tag tree. Now they are plain text (`GroupLabel` in `side()`,
`web/src/render.tsx`). The core already sends the level of each keyword (`tier`), so it does not change.

## Behaviour

| Case | What happens |
|---|---|
| Heading | The tree's chevron before the text: ⌄ open, › folded. The whole row is the button, as it has nothing else to do. No number: the tree's numbers count bookmarks, and a number of keywords would read as one |
| Start | Every level open, as now. What is folded is kept on the device, in `wenmarks.layout`, by level number |
| ↑ ↓ | Stop at the headings too and pass over folded keywords, as in the tree |
| → on a heading | Opens it; on an open one the focus goes to the list, as in the tree |
| ← | On an open heading folds it; on a keyword goes to its heading |
| Enter on a heading | Folds or opens it. ⇧Enter does the same |
| Folding the level that holds the cursor | The cursor moves to the heading, so no key acts on a hidden keyword |
| The key hints, with the cursor on a heading | Enter 開闔 in place of 加入/拿掉 and 排除, as those do nothing there (added with the mock-up) |
| A query is on | Folded levels stay folded. The query field still shows the terms |

## Steps

| Step | Change | Check |
|---|---|---|
| 1. Mock-up | `design/system/components/shell.tsx` and page 26: headings with a chevron, one level folded, the cursor on a heading | `deno task build` and `deno task shot` in `design/`; the shots are looked at. **Stops here until the owner approves the mock-up** |
| 2. Tests first | `web/browser/desktop.test.ts`, Chrome and WebKit: click, reload, each key above, the cursor in a folded level | The new tests fail on the current build |
| 3. App | `web/src/ui/parts.tsx`: the heading row. `web/src/render.tsx`: `side()` leaves out folded keywords. `web/src/main.tsx`: the folded levels in `layout`, the click, `onTreeKey()`. `web/src/strings.ts`: the key hint in four languages | `scripts/check-web`: all pass |
| 4. Docs | MVP spec §8.2 (it says every keyword stays listed), `docs/reference/core.md`, CHANGELOG, D133 to Done | Read against the built client |
| 5. Release | One commit for steps 2–4, push, `scripts/deploy` | `deploy: ok`; the public `app.js` has the hash of the build; `/` returns 200 |

## Not in this plan

- The phone, whose keyword list has the same headings.
- Folding or opening every level at once.

Rollback: revert the commit and deploy. The older code ignores the folded levels in `wenmarks.layout`.
