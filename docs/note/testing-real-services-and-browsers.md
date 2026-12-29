# Testing against real services and browsers

What probing a real account and writing browser tests showed, gathered to feed back into the
`wens-dev-principles` skill.

## Lessons

### 1. A recorded response keeps only what the probe itself wrote

A probe of the owner's real account recorded responses for test fixtures. Its sanitizer kept any text that
contained the project's name, so one of the owner's own links stayed in two gitignored run logs; it also kept
real ids under keys it did not list (`oid`, `sort`). It now keeps only values that match what the probe wrote
(its own link and title prefixes), maps those ids, and keeps the JSON type of dropped fields so parsers still
see the shape (`ea16cb4`). Allow by ownership, not by a word that owner data can contain.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `debug.recorded-responses`

### 2. Try a browser driver's limits before the tests rely on it

A trial of `Bun.WebView` (Bun 1.5.0) before writing the browser suite, running an old and a fixed build side by
side, showed: its WebKit engine sends Enter, Tab and arrow keys as editing commands, so the page gets no
`keydown`, and it cannot drag; its Chrome views share storage within one process, so each test needs its own
origin. Chrome was always started with `url: false`, since otherwise it may attach to the browser the user is
running; that attach was not seen. A keyboard or drag test on an engine that cannot produce the event proves
nothing about it.

- Absorbed (2026-12-25): wens-dev-principles 2.5.0 `debug.every-engine`; the details about one driver version were left out

## Cases

- [Raindrop live probe](../audit/2026-12-17-raindrop-probe.md) §Follow-ups (1)
- [Browser test plan](../plan/2026-12-22-browser-suite.md) (2)
