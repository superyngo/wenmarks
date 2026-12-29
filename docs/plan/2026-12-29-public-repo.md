# Make the repo public with a new history

Date: 2026-12-29. BACKLOG: D130. Status: approved and done 2026-12-29. A link to the privacy document in the app is BACKLOG D131.

## Owner's choices (2026-12-29)

1. Rename the GitHub repo to `wenmarks-archive` and keep it private; do not delete it.
2. License: MIT.
3. The documents name no other private repo and nothing about the owner's machines or former local
   hosting; this repo holds the web client only.
4. Add a gitleaks check before a push, and a privacy document.

Background: [evaluation](../audit/2026-12-28-public-repo-evaluation.md).

## Steps

### A. Clean-up, in the current repo

| Step | Change | Check |
|---|---|---|
| A1 | `LICENSE`: MIT, `Copyright (c) 2026 superyngo` | `gh` shows MIT in C4 |
| A2 | Third-party material in tracked files (icons, styles, fixtures, design scaffold): origin and license listed; a notice added where one is required. A file with no usable license stops the plan | the list, in the Log |
| A3 | `PRIVACY.md`, from the code: the token and settings in `localStorage`, the cache in IndexedDB, the sync log (no token, no search text), requests only to the site's origin and `api.raindrop.io`, links opened without a referrer, what Cloudflare as the host sees, what "clear" removes and how to revoke the token | each statement traced to code or a Cloudflare setting; what is served is checked for an injected analytics script |
| A4 | `README.md` rewritten for a visitor: what it is, the address, that it needs the visitor's own Raindrop token, how to build, links to license and privacy | links resolve |
| A5 | Names of hosts, networks and other private repos and the home path removed (a one-time edit of frozen records); two audits moved out | search for them: 0 |
| A6 | ADR 0007: the repo is public with a new history; supersedes ADR 0003 decision 2, ADR 0005 decision 1 (private repo) and ADR 0006 decision 3; says that commit ids in older documents are in `wenmarks-archive` | ADR index updated |
| A7 | `scripts/hooks/pre-push`: gitleaks over the pushed commits; the push stops on a finding or if gitleaks is missing. `git config core.hooksPath scripts/hooks`, documented in `scripts/README.md` and `secrets.md` | a push of a made-up key to a local bare repo is refused; a clean one passes |
| A8 | Every tracked document read in full for secrets and private facts; findings go to the owner before any change | list in the Log |
| A9 | CHANGELOG, commit, push | `git status -sb` even with origin |

### B. Keep the old history

| Step | Change | Check |
|---|---|---|
| B1 | `git bundle create ~/repos/wenmarks-history.bundle --all` | `git bundle verify`; a clone of it has the same head and commit count |
| B2 | `gh repo rename wenmarks-archive`, then `gh repo archive` | private, archived, same head |

### C. New history

| Step | Change | Check |
|---|---|---|
| C1 | `mv .git ~/repos/wenmarks-history.git` (moved, not deleted); `git init -b main`; set `core.hooksPath` again; one commit of the tracked files | tree id equals the old head's tree id; `secrets/` not tracked |
| C2 | gitleaks over the new history; searches of A5 again | no findings |
| C3 | `gh repo create superyngo/wenmarks --private --source=. --push` | head on GitHub equals local; 1 commit |
| C4 | **Stop: the owner looks at the private repo and says to publish.** Then `gh repo edit --visibility public --accept-visibility-change-consequences` | read without a login: repo and `LICENSE` load, the archive gives 404 |
| C5 | `scripts/deploy` (the build stamp names a new commit) | served `app.js` hash equals the release; `/` returns 200 |
| C6 | BACKLOG D130 closed; the owner's private index says wenmarks is public | read back |

## Rollback

Before C4: rename the new repo aside, unarchive the archive and rename it back to `wenmarks`, move
the new `.git` aside and move `~/repos/wenmarks-history.git` back. Nothing is deleted. After C4 the
repo can be made private again, but what was public may have been copied.

## Log

- 2026-12-29, A1–A7 done. A7: a push of a made-up key to a local bare repo was refused, a clean one
  passed. A5: 5 lines and 1 path replaced; the searches give 0.
- A2: no third-party file needs a notice. The design scaffold is the `ui-design` template and the
  taganize cases replay the `taganize-design` script, both the owner's own MIT repo; the icons were
  drawn for this design; the fixtures are probe data with substituted ids.
- A8: every tracked document and fixture read in full. No secret, address or personal contact. Four
  kinds of private fact wait for the owner; see the next entry.
- 2026-12-29, owner: all four kinds are settled. Other private repo names, the owner's machines, the
  work computer and the former local hosting are removed from the documents; tag names and counts
  stay.
- 2026-12-29, B1–C3 done. The bundle verifies and a clone of it has the old head and 271 commits.
  `wenmarks-archive` is private and archived at that head. The new repo started from one commit with
  the same tree as the old head, without `secrets/`; gitleaks and the searches found nothing. It is
  private on GitHub. C4 waits for the owner.
- 2026-12-29, owner said to publish. Read without a login: the repo and `LICENSE` load, the archive
  gives 404. The local copies of the old history are in the Trash (owner); the archive holds it.
