# Making this repo public

Date: 2026-12-28, at `be89183`. Status: closed; the owner keeps the repo private (2026-12-28).

## Answer

Feasible, but not by switching this repo to public: publish a new history. The files of today can be
public after a small clean-up; the history cannot, because it holds code from a repo with no license.

## Findings

| Point | Result | Before going public |
|---|---|---|
| Unlicensed code | `web/src/jsx/jsx-runtime.ts`, `web/build.ts` and the design scaffold came from `waterblower/opencut`, which has no license. Replaced on 2026-12-26 (D126), still in the history | **Must:** a new history |
| Secrets | gitleaks over all 261 commits: none. `secrets/` was never tracked | — |
| Bookmarks | None. The design samples are invented and the API fixtures are probe data | — |
| License | No `LICENSE`. tagy is MIT; every Rust dependency offers a permissive license | Owner chooses; MIT suggested |
| Internal names | Host and network names, a home path | Remove them |
| Account facts | The bookmark count and one trash count, in the audit and sync notes | Owner's choice; low risk |
| Author email | In every commit, as in the owner's other public repos | — |
| README | Written for the owner | Rewrite for a visitor |
| Decisions | ADR 0003 decision 2 says no public release, ADR 0005 decision 1 says the repo stays private | A new ADR |

## What it brings

- **Good:** anyone who pastes a token at the public address can read what the code does with it; an example
  for path tags on Raindrop.
- **Cost:** issues and pull requests may come; every later push is public at once, and agents push without
  asking (ADR 0004), so a secret or private fact in a doc is out as soon as it is pushed.
- **No effect** on the deployed site: it is public already and does not depend on the repo.

## Ways

1. **New public repo, this one kept private as an archive (recommended).** Rename this repo on GitHub, then
   push the cleaned files as a first commit to a new `wenmarks`. The old commits stay readable to the owner;
   commit ids named in the docs point to the archive.
2. Rewrite this history and force-push. Commits can stay reachable by id on GitHub, so it is less certain.
3. Stay private. Costs nothing.

## Limits

gitleaks finds known secret formats only. Docs were searched for names, addresses, paths and URLs, not read
line by line; a full read belongs to the clean-up.
