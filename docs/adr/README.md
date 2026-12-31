# Decisions

Decisions expensive to reverse, never edited, only superseded.

| # | Decision | Status |
|---|---|---|
| [0001](0001-raindrop-first-pluggable-backend.md) | Raindrop.io first, behind a pluggable backend | Accepted |
| [0002](0002-core-stack.md) | Core and host stack: serde, roaring, rustc-hash, caseless; wasm-bindgen, TS DOM host, Bun, esbuild | Accepted |
| [0003](0003-own-use-only.md) | Own use only; no public release, add-on, agent CLI or offline start | Decision 1 superseded by 0005, decision 2 by 0007 |
| [0004](0004-push-and-deploy-without-asking.md) | Every finished task ends with push and deploy, without asking | Accepted |
| [0005](0005-public-address-on-cloudflare.md) | A public address on Cloudflare, published by `scripts/deploy` | Decision 4 and part of 2 superseded by 0006, part of 1 by 0007 |
| [0006](0006-public-address-only-with-cf.md) | The public address only, deployed with `cf`; the repo stays private | Decision 3 superseded by 0007 |
| [0007](0007-public-repo-with-new-history.md) | The repo is public with a new history, MIT, gitleaks before a push | Accepted |
| [0008](0008-one-view-with-stacked-filters.md) | One view: the tree and the keywords are filters that stack; the search box takes plain text | Accepted |
| [0009](0009-plain-tags-and-path-tags.md) | Plain tags and path tags; no place lists every bookmark | Accepted; changes how 0008 clears a place |
