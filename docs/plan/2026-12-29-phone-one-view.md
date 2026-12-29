# One view on the phone, and the breadcrumb of an escaped tag

Date: 2026-12-29
Status: Done 2026-12-29; approved by the owner the same day. From [the single view plan](2026-12-29-single-view.md) step 7 (D134), and D136.

The owner took the proposals of design page `13-phone-one-view` on 2026-12-29: one tab 書籤, keywords
picked in a sheet (A), filters put aside on the other tabs, no typed grammar.

## Step 1. D136: the breadcrumb of a tag whose name holds `/`

- Symptom: at `m/I\/O/x` the crumb `I/O` opens `m/I/O`, another path.
- Layer: `crumbs()` in `web/src/render.tsx`. It splits the path into display names, escapes dropped, and joins
  them again with `/`.
- Evidence: read in the code, not yet reproduced. It is the only such join in `web/src`; the phone's back uses
  `parentPath()`, which respects escapes, and the pivot's crumbs carry a list of names.
- The same value is the crumb's drop target, so a bookmark or tag dropped there would go to the wrong
  path. To be confirmed when reproducing.
- Fix: each crumb takes the escaped prefix of the stored path; the labels stay.
- Check: a browser test that fails first, for a click and a drop on the crumb, with `/` in a first-level and a
  second-level name; then the served build.

## Step 2. The phone's one view

| File | Change |
|---|---|
| `web/src/phone.tsx` | Tabs 書籤, 收件匣, 健康, 設定. Search field, chip row and the line with the switch and the order at every level, root included; the keyword sheet; suggestions while typing; the line with 全部列出; no-result state. The search tab, its result switch and the text row go |
| `web/src/ui/phone.tsx` | The parts of `design/system/components/phone-filter.tsx` |
| `web/src/main.tsx` | The box takes text (`set_text`) as on the desktop. Leaving 書籤 puts keywords and text aside, coming back restores them. Saved queries, health's 檢視, Pivot and back use the tree. The switch and 模糊 / 精確 are kept on the device |
| `web/src/render.tsx`, `strings.ts`, `types.ts` | The `Ui` fields and strings of the search tab go; new strings in four languages |

What changes for the owner besides the design page:

- A saved query without a place opens at root. Under 只列這層 it shows the tags with their counts and the line
  with 全部列出, as on the desktop; today the phone lists its bookmarks at once.
- Turning the phone or widening the window keeps the place, keywords and text in both directions.

Check: browser tests first, in Chrome and WebKit: stacking over levels and back, the sheet and its counts,
the three groups from a chip, suggestions, 模糊 / 精確, 全部列出, filters aside on 收件匣 and back, saved
queries (keywords, place, text, older grammar), reload, both layouts. The phone tests that use the search tab are
rewritten. Then `scripts/check-web`, `tsc`, and screenshots at 390 px beside page 13.

## Step 3. Clean-up and documents

- Core: `Mode::Keywords` and `ShowKeywords` go; the tests that use them move to the tree. Check:
  `scripts/check-core`, `scripts/check-web`.
- Spec 2026-12-29 (the phone lines), the pointers in the MVP spec, ADR 0008 (its point 5 is done), `core.md`,
  glossary; design pages 11, 30 and 35 to the new view, and page 13 no longer a proposal.

Each step ends with the checks, CHANGELOG, docs, one commit, push and deploy. No saved data changes shape, so
going back is a deploy of the commit before.

## Differences from the design page

- Offered keywords stand over the list instead of taking its place, so the result stays in sight.
- The line over the list says "N items" in English and "N 件" in 日本語, as the longer word finds no room beside
  the switch.
- The menu of a chip lies at the right edge, as every menu of the phone.
