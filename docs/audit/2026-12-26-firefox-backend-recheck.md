# 2026-12-26 Firefox as a backend, checked again

The owner asked for three routes to be evaluated: a patch to Firefox, another way in to Firefox's
tags, and an existing Raindrop or IFTTT two-way sync. This follows the
2026-12-16 evaluation behind ADR 0001. No decision is made here;
[ADR 0001](../adr/0001-raindrop-first-pluggable-backend.md) stands.

## Result

| Route | Tags | iPhone | Finding |
|---|---|---|---|
| 1. Patch Firefox | After it lands | No | Wanted upstream, but blocked on internal work; no date |
| 2a. AutoConfig script in release Firefox | Read, write, change events | No | Works, run on 162.0.2 |
| 2b. Own Experiment add-on on ESR, Developer Edition or Nightly | Read, write | No | Allowed by the source; not run |
| 2c. Firefox Sync protocol | Read, write | Possible | Needs a borrowed Mozilla client id; not run |
| 2d. Copy of `places.sqlite` | Read only | No | Known to work |
| 3. Raindrop sync add-ons, IFTTT, floccus | None carries tags | No | No ready-made route |

## 1. Patch Firefox

- [Bug 1225916](https://bugzilla.mozilla.org/show_bug.cgi?id=1225916) is `NEW`, P3, unassigned, with
  no patch attached. Its whiteboard has said `design-decision-approved` since 2016-10-18, which the
  first evaluation missed. Its latest changes are only people joining the CC list.
- The Places owner (mak) accepted tags as part of the `bookmarks` API in comment 41 (2017), with
  `addTags` / `removeTags` suggested for updates. Comment 96 (2018) then asked to wait for the backend.
- A Mozilla developer wrote on 2024-07-24 that it is blocked on reworking how tags are handled
  internally ([bug 1909560](https://bugzilla.mozilla.org/show_bug.cgi?id=1909560) comment 2).
- That work is [bug 1448885](https://bugzilla.mozilla.org/show_bug.cgi?id=1448885). Open under it:
  1452069 (insert accepts tags, P2), 1452073 (update adds and removes tags, P2), 1479174 (move
  `getTagsForURI`, P3), 1449939. All are unassigned.
- There is a new reason upstream to do it: synchronous tag writes caused crashes. Bug 2079890
  (fixed 2026-10) calls its fix interim "until tags are moved to the async API", and 2098946
  (2026-11-28) and 2106329 (2026-12-16) need the same work.
- Patches go through Bugzilla and Mozilla's review, not a GitHub pull request. The
  [AI coding policy](https://github.com/mozilla-firefox/firefox/blob/main/docs/contributing/ai-coding.md)
  allows AI help, but the submitter must understand and be able to explain every change.

## 2. Other ways in

Run on 2026-12-26 with a copy of the owner's Firefox 162.0.2 (release) and an empty profile:

- `EXPERIMENTS_ENABLED` is false and signing is required, so 2b cannot run on the release channel.
- AutoConfig with `general.config.sandbox_enabled` false reached `PlacesUtils`. It wrote, read and
  removed `dev/web` and `作業系統/windows`, listed all tags, found a bookmark by tag, and received
  `bookmark-tags-changed` events.
- Changing a bookmark's URL with `PlacesUtils.bookmarks.update` left the new URL with no tags. The
  WebExtension `bookmarks.update()` calls the same function
  ([bug 1440988](https://bugzilla.mozilla.org/show_bug.cgi?id=1440988), open).

From the source (`main`, `esr140`, `esr153`), not run:

- ESR builds do not require signing, so they honour `extensions.experiments.enabled`. The first
  evaluation listed only Nightly, Developer Edition and unbranded builds.
- A tag belongs to a URL, not to a bookmark, and is at most 100 characters.
- A Sync bookmark record has a `tags` field.

Costs:

- 2a needs two files inside the Firefox application folder and uses internal functions that upstream
  plans to move. Whether the files survive an update was not checked.
- 2c uses the client id of an old Mozilla app, because Mozilla gives none to third parties
  ([hrolgar](https://hrolgar.com/blog/firefox-bookmark-keywords-without-an-api)). Whether a web page
  may call the Sync servers directly was not checked.
- Upstream's own profile shows tag writes blocking the main thread at 1,000 bookmarks (2098946), so
  a first fill of the whole account would have to go in small batches.

## 3. Ready-made sync

| Tool | Direction | Tags | Checked |
|---|---|---|---|
| [Raindrop Bookmark Sync](https://github.com/Beehtrix/raindrop-bookmark-sync) 1.2.0, 61 daily users | Two-way, folder to collection | Not synced: the source only declares the field. Deletes spread both ways; Raindrop wins a conflict | README and source |
| [Raindrop.io Sync](https://github.com/BXZ1/raindrop-sync-firefox) 1.6, 85 daily users | Raindrop to Firefox | A tag can pick what to sync; writing Firefox tags is impossible for an add-on. Toolbar Root mode overwrites the toolbar | README |
| [IFTTT](https://ifttt.com/raindrop) | Raindrop has 9 triggers and 1 action, "create a new bookmark"; no update or delete | No Firefox service page found | Service page |
| floccus | No Raindrop ([issue 2088](https://github.com/floccusaddon/floccus/issues/2088), open; the maintainer accepts a pull request) | No tags ([issue 28](https://github.com/floccusaddon/floccus/issues/28), open, upstream) | README and issues |

## Consequence for wenmarks

A Firefox add-on API, even once landed, does not reach the iPhone client. Only 2c could make Firefox a
full second backend. 2a and 2b fit a one-way mirror from Raindrop, so the address bar finds bookmarks
by tag, with Raindrop staying the only place that is edited.
