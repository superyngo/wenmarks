# Privacy

wenmarks is a static web page that runs in your browser and talks to your own Raindrop.io account.
There is no wenmarks server or account, and no analytics or advertising code.

This describes the code in this repository as served at `https://wenmarks.turkeyang.net`
(2026-12-29). A copy that someone else hosts or changes may behave differently.

## Kept in your browser

| Where | What |
|---|---|
| `localStorage` | Your Raindrop token, the language and theme, the panel layout, the sort order, and the sync record |
| IndexedDB (`wenmarks`) | A copy of your bookmarks, collections and tag catalog, and the sync state, including changes not yet sent |

The data is not encrypted by the app. Anyone who can use this browser profile can read it, so do not
paste your token on a shared computer.

The sync record holds the last 100 entries: time, request method and path, page number, result and
duration. It holds no token, search text or bookmark content. It leaves the browser only if you copy
it; the copy also carries the app version and your browser's user agent.

## Sent over the network

The page connects to two places only, which its Content Security Policy enforces:

- **Its own address**, to load the app's files.
- **`https://api.raindrop.io`**, to read and change your bookmarks. Your token is sent only there.
  Raindrop's own privacy policy applies to what it holds.

wenmarks also writes to your Raindrop account: your edits, and one bookmark in a `wenmarks`
collection that stores empty tags, tag descriptions, language and theme.

Opening a bookmark goes to that site in a new tab, without telling it where you came from;
the privacy link in the settings opens this document on GitHub the same way. A backup
you export is a file saved on your device.

## The host

Cloudflare serves the files. Like any web host it receives your IP address, user agent and the
address requested, and shows the site's owner traffic figures. Its responses also ask your browser to
report failed page loads to Cloudflare (Network Error Logging). Cloudflare's privacy policy applies.
Your token and bookmarks are not sent to the site.

## Removing your data

- **Sign out** in the app's settings removes the token, the cache, the settings and the sync record
  from that browser, along with any change not yet sent. It does not change anything in Raindrop.
- Clearing the site's data in the browser does the same.
- A test token gives full access to your Raindrop account. To revoke it, delete it or its app under
  Raindrop's Settings, Integrations.
