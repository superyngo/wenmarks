# Messages for agents outside git

Where a message for a later agent goes when it cannot be committed, gathered to feed back into the
`repo-guides` skill.

## Lessons

### 1. A message that cannot be tracked goes where agents already look, never to scratch

Some things a later agent needs cannot be committed, above all in a public repo. `repo-guides` 5.10.0 covers
work for another repo (`conduct.route-work`), but not a message to later agents of the same repo or host.
Scratch does not serve: it is swept, and no committed document may cite it, so nothing leads an agent there.
Two places are already read:

- Short-lived: the repo's own `service-inbox/`, triaged at session start. `docs.service-inbox` speaks only of
  messages from services and scripts to the owner, and the `dev` layout does not list the folder.
- Lasting: a document of the private repo that owns the fact, else a file beside the host index
  (`~/.config/repo-guides/`) with a row in `index.md`. `docs.host-index` says where to look, not what to do when
  no repo owns the fact.

Secrets stay out of both (`conduct.no-secrets`). These files are on one machine and git does not back them up.

Not tested: the lasting case rests on one file, placed so on 2026-12-29, and no later agent is known to have
found it yet; the short-lived case is how the skill repo itself, public too, already uses its inbox.

- Absorbed (2026-12-29): `repo-guides` 5.11.0 procedures §Route a finding, `docs.service-inbox`, `docs.host-index`,
  and the `dev` layout.

## Cases

- 2026-12-29, wenmarks: the owner asked where such messages go, the repo having just become public
  ([ADR 0007](../adr/0007-public-repo-with-new-history.md)).
