# The web app without the old scaffold code (D126)

Status: approved and done 2026-12-26, with one shared runtime. Covers D126 of the [backlog](BACKLOG.md).

Goal: no code that came from `waterblower/opencut` (no license) is left in `web/`. The app looks and
works as before.

| Step | Approach | Check |
|---|---|---|
| 1. Runtime | `web/tsconfig.json` points `@app/jsx/jsx-runtime` at `design/system/jsx/jsx-runtime.ts`, already the 1.3.0 version; `git rm web/src/jsx/jsx-runtime.ts`. No import in the app changes | `tsc`; no file under `web/src/jsx/` |
| 2. Stylesheet | In `web/build.ts`, write the token and stylesheet part again: the two Tailwind files come in through `@import … layer()` and `loadStylesheet`, as in the design build. The dark theme, the focus rule of D68 and the class scan stay | `app.css` of the old and the new build differ only as listed below |
| 3. Docs | `docs/reference/core.md`: the app shares the design runtime, so a scaffold update also needs `scripts/check-web`. Close D126, changelog | Links resolve |
| 4. Release | One commit, push, `scripts/deploy` ([ADR 0004](../adr/0004-push-and-deploy-without-asking.md)), which runs `check-core` and `check-web` first | The served `app.js` has the hash of the new build; `/` returns 200 |

## Tried first

On a copy of the repo at `0d757cc`, 2026-12-26:

- `tsc` passes with the shared runtime.
- A build that ran both runtimes side by side and threw on any difference passed the 12 smoke and 156
  browser tests (Chrome and WebKit). It also threw on the old `Markup.toString()`, which 1.3.0
  drops; nothing calls it.
- `app.css` loses two things. `.static` was there only because a comment in the old runtime has that
  word; no source uses it. The `@layer theme, base, components, utilities;` line goes, and the order
  stays, because the theme and base layers are imported in it.

## For the owner to decide

1. One runtime for the design pages and the app. Recommended: yes; `web/build.ts` already takes
   `theme.ts` and `styles.css` from `design/system/`. The cost: a scaffold update can change the app,
   which `check-web` covers. The other way is a second copy in `web/src/jsx/`, which goes stale as
   this one did.

## Limits

- The old code stays in the git history. That is fine while the repo is private; before it is made
  public, start a new history or rewrite this one. Not part of this plan.
- Rollback: revert the commit and deploy; no stored data changes.
