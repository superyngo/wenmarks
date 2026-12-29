# Secrets

Where each secret is kept and how agents may use it (`conduct.no-secrets`). Documents name the
file, never the value.

## Files

`secrets/` is gitignored and never leaves the owner's machine.

| File | Key | Holds | Written by | Used by |
|---|---|---|---|---|
| `secrets/raindrop.env` (mode 600) | `RAINDROP_TOKEN` | Raindrop test token of the owner's account | The owner (2026-12-17) | Scripts: the M0 live probe, fixture recording |

The web app does not use this file. Its token is typed into the app's settings and kept in the
origin's `localStorage` ([MVP spec](../spec/2026-12-17-mvp.md) §9); the build never reads
`secrets/`.

## Agent rules

- **The owner writes values.** An agent never creates, copies, rotates or guesses one. A missing
  file or a `401` stops the work; ask the owner.
- **Never read a value out.** No `cat`, `less`, `head`, `grep` of the content, no `env`,
  `printenv` or `set -x` while it is loaded, and no value on a command line (`ps` shows it).
  Presence check, which prints only a count: `grep -c '^RAINDROP_TOKEN=.' secrets/raindrop.env`.
- **Scripts load it themselves**, parsing the file into their own process environment; the shell never holds it.
- **One destination.** The token is sent only as `Authorization: Bearer` to
  `https://api.raindrop.io`. Scripts never log headers or raw requests; recorded fixtures keep
  response bodies only, with ids and personal fields replaced.
- **Leak check before commit.** Before committing fixtures or build output, count occurrences of
  the value in the staged diff and in `web/dist`, printing only the count; it must be 0.
- **Scan before push.** The repo is public: `scripts/hooks/pre-push` runs gitleaks over the pushed
  commits (`git config core.hooksPath scripts/hooks`). It finds known formats only and is no leave to
  write a secret or a private fact anywhere tracked.
- **Never into a browser.** An agent does not type a token into any page; the owner enters it in
  the app's settings.
- **No backup.** Agents do not copy, move or back up `secrets/`. A lost token is regenerated on the
  Raindrop integrations page.
