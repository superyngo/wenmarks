# Deploy to the public address only, with `cf` (D127)

Status: approved and done 2026-12-28.

The owner retired the local service on 2026-12-28 and prefers `cf` over wrangler. Until this is
done `scripts/deploy` runs the checks, publishes nothing and still exits 0.

| Step | Change | Check |
|---|---|---|
| 1. Config | `cloudflare.config.ts` replaces `wrangler.toml`, same name, domain and switches; `.gitignore` takes `.cloudflare/` | `cf deploy <release>/public --dry-run` |
| 2. Script | `scripts/deploy` drops the service restart and local check, uploads with `cf deploy`, and compares the public files as now; releases stay as the record of what was deployed | A run ends in `deploy: ok` |
| 3. Clean-up | Remove the local service files; keep `web/serve.ts` for trying a build by hand | No reference left to the service |
| 4. Docs | ADR 0006 (supersedes ADR 0005 decision 4 and the wrangler login), AGENTS, README, CONTEXT, spec §2, `core.md`, `scripts/README.md`, CHANGELOG | Links resolve |
| 5. Release | Commit, push, deploy | Public `app.js` has the hash of the build; `/` returns 200 with the headers |

Tried 2026-12-28: a dry run of `cf` 1.1.0 on a copy of the live release, with that config and no wrangler
or `package.json`, passed. Not tried: a real upload, and whether `cf` takes over the Worker made by wrangler.

`cf` is installed on the Host and not pinned, unlike wrangler now; the script prints its version.

Rollback: revert the commit and run the old script. The wrangler login works again since 2026-12-28.

Result, 2026-12-28: `scripts/deploy` at `3195a68` ended in `deploy: ok`; `cf` 1.1.0 took over the Worker made
by wrangler, with the same domain. 12 smoke and 156 browser tests passed, and the public `app.js` has the hash of the build.
