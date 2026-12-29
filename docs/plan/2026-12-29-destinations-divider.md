# A divider under the destinations in the left panel (D132)

Status: approved 2026-12-29, mock-up included; done 2026-12-29.

The owner chose on 2026-12-29 a divider to drag and scrolling inside the block (over a folding
heading and over a row of icons), and the term **Destinations**, 導覽區 in Chinese. Desktop only.

## Behaviour

| Case | What happens |
|---|---|
| Never dragged | As now: all five rows, 164 px |
| Drag the line over 標籤 | The block is 82 px (two rows and a half, so the cut row shows there is more) to 164 px; the tags take the rest. Its rows scroll |
| Double-click the line | Back to all five rows |
| Reload | The height is kept on the device, in `wenmarks.layout`; a layout saved before this has none and gets the default |
| The shown destination changes, or the block is dragged | The block scrolls by itself until that row is in sight. The panel around it does not move |
| Tags folded | No divider, as between the other sections |
| Short or zoomed window | The block does not shrink by itself; the whole panel scrolls (D118). The divider still works both ways |
| Keywords and pivot views | The same: the section under the line is the first one there too |

## Steps

| Step | Change | Check |
|---|---|---|
| 1. Mock-up and term | `design/system/components/shell.tsx`: `Sidebar` takes a height for the destinations. `design/system/pages/10-layout-desktop.tsx`: one figure with the block dragged small and the line lit, one in a short window; the section's description names the block. `docs/reference/glossary.md`: **Destinations** | `deno task build` and `deno task shot` in `design/`; the shots are looked at. **Stops here until the owner approves the mock-up** |
| 2. Tests first | `web/browser/desktop.test.ts`, Chrome and WebKit: drag, both limits, double-click, reload, the shown destination in sight; Chrome: tags folded, short window in both directions. The D121 test expects every divider hidden once the saved queries are folded; it changes to the two lower ones, as the new line stays | The new tests fail on the current build |
| 3. App | `web/src/main.tsx`: `layout` keeps the height, `frame()` gives the tags section a divider and `#nav` its scrolling, `applySections()` sets the height, `dragDivider()` and `resetDivider()` serve the new line, and a small helper scrolls the shown destination into sight. The hint text exists in all four languages | `scripts/check-web`: all pass |
| 4. Docs | MVP spec §8.8, `docs/reference/core.md` (side panel sections), CHANGELOG, D132 to Done | Read against the built client |
| 5. Release | One commit for steps 2–4 (step 1 has its own), push, `scripts/deploy` | `deploy: ok`; the public `app.js` has the hash of the build; `/` returns 200 |

## Not in this plan

- The phone, the order of the destinations, their icons and counts.
- New keys: the destinations take none now.

Rollback: revert the commit and deploy. A height left in `wenmarks.layout` is ignored by the older code.

Beyond the plan: `NavItem` in `web/src/ui/parts.tsx` marks the shown destination with `aria-current`, which the
scrolling looks for.
