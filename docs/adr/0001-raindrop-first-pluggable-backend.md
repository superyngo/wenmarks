# 0001 — Raindrop.io first, behind a pluggable backend

Date: 2026-12-17
Status: Accepted

## Context

An earlier setup put ~9,863 bookmarks into a self-hosted Karakeep, classified with
`topic:`, `src:`, `kind:` and `flag:` tags. The owner finished it but found it unpleasant in daily
use (2026-12-17): mainly the Karakeep UI, and tags cannot be browsed as a tree. The goal is a
bookmark manager whose tags are hierarchical paths (`dev/web`) with a tree view and a flat view,
following the `taganize-design` model, that agents can read and write.

Evaluated 2026-12-16 to 2026-12-17:

- **Firefox bookmarks + a Firefox add-on.** WebExtensions cannot read or write native Firefox
  tags (bug 1225916, open 11 years); Firefox for Android has no `bookmarks` API; the live store is
  `places.sqlite`, and JSON exists only as backups whose restore replaces the whole tree.
- **Raindrop.io + a local-first web client.** The REST API allows CORS, so a static web page can
  call it directly. Tags are free-form strings, so path tags fit. Agents get a supported channel
  (REST with a personal token, and an MCP server in beta for Pro users).
- **Karakeep + a new web client.** Keeps the data in place, but stays on the self-hosted stack.

## Decision

1. Start with **Raindrop.io** as the backend.
2. The client talks to it through a **backend interface**, so Karakeep or another platform can
   be added later as a second backend: used instead of Raindrop, as a fallback, or as a backup.
3. Tags are path strings stored in the backend's own tag field. The client builds the hierarchy.
4. It is a personal client. Raindrop's API terms forbid apps that replace or compete with
   Raindrop.io, so it is not published as a product.

## Alternatives rejected

- **Firefox bookmarks as the base.** Native tags are out of reach of extensions. Folder-as-tag
  works but duplicates a bookmark once per tag, and the Android app cannot run the add-on.
- **Only a new client on Karakeep.** Possible later as the second backend; the owner chose to
  move off the self-hosted stack first.

## Consequences

- Raindrop limits shape the client: 120 requests a minute, 50 items a page, bulk update can only
  append tags or clear all of them ([reference](../reference/backends/raindrop.md)).
- Full-text search, broken-link checks, duplicate finding, daily backups and MCP need Raindrop
  Pro.
- Raindrop has no two-way sync with browser bookmarks, and floccus does not support it. Moving
  the existing Karakeep data in is a separate, later decision.
- The Karakeep setup is unchanged by this decision.
