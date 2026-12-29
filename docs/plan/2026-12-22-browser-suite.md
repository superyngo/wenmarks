# Browser tests for the web client

Status: approved and done 2026-12-22, both decisions below as recommended. Covers D96 of the
[code audit](../audit/2026-12-22-code-audit.md).

## Approach

`Bun.WebView`, built into the installed Bun 1.5.0, drives the built client (`web/dist`) over
`web/smoke/fake-raindrop.js`. No new dependency and no download. It has two engines on this Mac:

| Engine | Used for | Limit |
|---|---|---|
| Chrome (the installed one, headless, own temporary profile) | Every test | Not Safari |
| WebKit (the system's, as in Safari) | The tests that need no drag and no Enter, Tab or arrow key | Bun sends those keys as editing commands, so the page gets no `keydown`; no drag. Not Safari itself, nor an iPhone |

A trial on 2026-12-22 ran the deployed `13e88b8` and the new `808419c` side by side. D84 and D89 failed on
the old and passed on the new, in both engines; one run of both builds in both engines took 2.4 s. A
tag dragged onto another in Chrome wrote its `PUT /tags/0`, three runs of three.

What the trial showed the harness must do:

- Always pass `url: false` to Chrome, or Bun may attach to the owner's running browser.
- One server on its own port per test: Chrome shares storage between the views of a process.
- The test server adds the fake, the failure rules and a test clock to `index.html`; `web/dist` and
  the app are unchanged. The clock makes 30 s waits instant.
- Set the phone width through `Emulation.setDeviceMetricsOverride`; Chrome's window stops at 500 px.
- Repeat `dragOver` before a drop, as a real drag does, because the drop highlight redraws the row.
- Wait for a condition, never for a fixed time, except to show that nothing happened.

## Steps

| Step | Content | Check |
|---|---|---|
| 1. Harness | `web/browser/harness.ts`, `scripts/check-web` (builds, then runs the suite; a folder as argument tests that build instead), and one test: start, list, reload from the cache, no page error | The command passes; a broken build makes it fail |
| 2. Fixed bugs | One test each for D82, D84, D86, D87, D88, D89 (desktop and phone), D90 and D91 | Each fails on a release from before its fix, and passes now |
| 3. Main paths | Token screen, edit and undo, delete with its confirmation, add, tag move by drag, keys in the list, offline, a 429 wait, sign-out; the phone's list, edit and sheets. `limiter.ts` gets plain Bun tests | Each fails when the handler it covers is taken out |

Each step ends with `scripts/check-core`, `scripts/check-web`, its docs and one commit. D92-D95 are not
fixed here: each gets its test with its own fix. A new bug found on the way goes to the BACKLOG.

## For the owner to decide

1. `Bun.WebView` is marked experimental, so a Bun update may break the harness. Recommended: use it,
   with every call to it inside `harness.ts`, so a move to `puppeteer-core` changes one file.
2. A separate `scripts/check-web`, or part of `scripts/check-core`. Recommended: separate, since the core check
   needs no browser. D101 can then make `scripts/deploy` run both.

## Limits

- The D86 test covers the clean start of every new drag. Chrome sends no `dragend` for a drag the
  test cancels, so the part of the fix that listens for it has no test.
- Without a test: export, saved queries, pivot, clean-up, the group menus and the phone's long press.
- It runs on this Mac only; the repo has no CI.
- A fake answers as the M0 probe saw Raindrop; the real account is not tested.
