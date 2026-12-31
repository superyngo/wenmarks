# Backend: Raindrop.io

What the Raindrop.io REST API offers and limits, as checked on 2026-12-17 against
[developer.raindrop.io](https://developer.raindrop.io/) and
[help.raindrop.io](https://help.raindrop.io/limitations). Re-check a row when the client relies
on it and behaves otherwise. Rows marked "probe" were measured on the live API.

## Access

| Item | Fact |
|---|---|
| Base URL | `https://api.raindrop.io/rest/v1/` |
| Auth | OAuth 2 with client secret (no PKCE), or a personal test token from the app settings. A personal client uses the token. The token is a secret: never written to the repo |
| CORS | Supported, so a static page can call the API directly. Checked 2026-12-17 with a preflight from a `http://localhost` origin: the origin is echoed, `Authorization` is allowed, and `x-ratelimit-limit`, `-remaining` and `-reset` are exposed to scripts |
| Rate limit | Docs say 120 requests per minute per user. Observed 2026-12-17 (M0 probe): `x-ratelimit-limit: 240` on general calls; `/tags/{id}` has its own limit of 60 and also counts against the general one. Headers `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset` (epoch seconds) |
| Push | None (no webhooks). Changes are found by polling |
| MCP | `https://api.raindrop.io/rest/v2/ai/mcp`, Streamable HTTP, OAuth 2.1 or the same Bearer token; beta, Pro only |
| Terms | No app that replaces or competes with Raindrop.io |

## Data model

| Item | Fact |
|---|---|
| Raindrop | One bookmark; belongs to exactly one collection |
| Collection | Nested through `parent.$id`; system ids `0` all, `-1` unsorted, `-99` trash |
| Tag | Free-form string, any characters including spaces and `/`; flat (no hierarchy). Path tags such as `/dev/web` are stored as is and the client builds the tree |
| Tag case | A raindrop keeps the case it was given (`Dev` on one, `dev` on another). `GET /tags` lists the case variants as one tag with the summed count, and `/tags` rename and delete match case-insensitively (probe Q1, 2026-12-17) |

## Reads

| Item | Fact |
|---|---|
| List | `GET /raindrops/{collectionId}`, `perpage` at most 50, `page`, `sort`, `search`, `nested` |
| Full pull | ~10,000 bookmarks ≈ 200 requests ≈ 2 minutes at the rate limit |
| Delta | Search operator `lastUpdate:>YYYY-MM-DD`; also `created:`, `#tag`, `notag:true`, `match:OR`. The named day itself is listed too, and with a time (`>2026-12-24T09:00`) the search found nothing though three matched (read-only check 2026-12-25) |
| Order by change | `sort=-lastUpdate` lists the latest change first, with or without a search (read-only check 2026-12-25; not in the API docs) |
| Deletions | A move to trash sets `collection` to `-99` and bumps `lastUpdate`, so `GET /raindrops/-99?search=lastUpdate:>…` lists it (probe Q6, 2026-12-17). Permanent deletes leave no record: find them by comparing the full id list. For a bookmark deleted for good, `GET`, `PUT` and `DELETE /raindrop/{id}` all answer 404 (`Not found`); in the trash, `GET` still answers 200, and a second `DELETE` removes it for good (probe 2026-12-23, one throwaway bookmark) |
| Search freshness | A `#"tag"` search right after a create returned nothing; the same kind of search 3 s after a rename found the raindrop (probe Q2, 2026-12-17). Do not rely on search right after a write. On 2026-12-23, with one throwaway bookmark: a `lastUpdate:>` search over `0` still missed it 90 s after its create; the search over `-99` that had just been polled still missed it 224 s after its move to trash, while the same search from another date listed it within 100 s, so an answer seems to be kept per query. `GET /raindrop/{id}` and the listing without a search showed both changes in the first call after them. The upper limit is not known |
| Tags | `GET /tags/{collectionId}` returns each tag with its count |

## Writes

| Item | Fact |
|---|---|
| Create many | Up to 100 raindrops per request |
| Duplicate links | Two raindrops with the same `link` are both accepted (probe Q5, 2026-12-17) |
| `pleaseParse` | On `https://wenmarks.invalid/tag-catalog` and `https://example.com/wenmarks/tag-catalog`, with or without `pleaseParse: {}`, `link` and `title` were unchanged 15 s later (probe Q5, 2026-12-17) |
| Update many | `PUT /raindrops/{collectionId}` with `ids` and/or `search`: `tags` **appends** tags, or removes all tags when `[]`; `collection` moves; `important`, `cover`, `media` |
| Collection `0` in writes | The API docs say bulk update and remove do not support `0`. In practice `PUT /raindrops/0` with `ids` and `tags` returned 200, `matched: 2`, and appended to raindrops in two collections. `PUT /raindrops/-1` with the same ids matched only the one in `-1` (probe Q3, 2026-12-17). Bulk remove on `0` is unchecked |
| Remove one tag from many | Not in bulk: update each raindrop, or remove the tag everywhere |
| Rename / merge tags | `PUT /tags/{collectionId}` with `replace` and `tags` (one tag renames, several merge); renaming a path node means one call per tag string under it. Strings with space, `\/` and `\\` are kept exactly through rename, and so is a leading `/` in the new name (one throwaway bookmark, 2026-12-31). `PUT /tags/0` changes raindrops in every collection. Matching folds case: renaming `Case` also renamed `case` on another raindrop (probe Q1, Q2, Q4, 2026-12-17) |
| Remove tags | `DELETE /tags/{collectionId}`; matching folds case: deleting `del` also removed `Del` (probe Q1, 2026-12-17) |
| Remove many | `DELETE /raindrops/{collectionId}` moves to trash; on `-99` deletes permanently |

## Live probe answers (2026-12-17)

Spec §11 unknowns, answered by the M0 probe on the owner's account. Run record:
[2026-12-17-raindrop-probe.md](../../audit/2026-12-17-raindrop-probe.md).

| # | Question | Answer |
|---|---|---|
| 1 | Do `/tags` rename and delete treat `Dev` and `dev` as one tag? | Yes. Both fold case and act on every variant; a rename writes the new string to all of them. `GET /tags` lists the variants as one entry |
| 2 | Are `/`, `\` and spaces kept exactly? | Yes, through create and rename (`wenmarks-probe/a b`, `…/I\/O`, `…/back\\slash`). Search found `c d` and `X\/Y` after the rename; searches right after the create found nothing, so the backslash search is unconfirmed |
| 3 | Does bulk `PUT /raindrops/0` refuse `0`? | No: 200, and it appends across collections. Per-collection bulk only touches raindrops in that collection |
| 4 | Do `/tags/0` calls act on every collection? | Yes: a rename changed a raindrop in `-1` and one in a user collection |
| 5 | Which fixed `link` for the meta raindrop; does `pleaseParse` alter it? | `https://wenmarks.invalid/tag-catalog` is accepted and stays unchanged, with or without `pleaseParse` (checked after 15 s) |
| 6 | Does a move to trash change `lastUpdate`? | Yes; the raindrop shows in the `-99` delta |

## Plans

Free: unlimited bookmarks, collections and tags. Pro adds full-text search, web archive, broken
link checker, duplicate finder, automatic daily backups, and MCP.
