# 0008 — One view: the tree and the keywords are filters that stack

Date: 2026-12-29
Status: Accepted (owner, 2026-12-29)

## Context

The client followed `taganize-design` `view.primary`: a tree view and a keyword view, switched in the
left panel. In use the owner finds the switch not intuitive: both views filter the same bookmarks, but
only one shows at a time ([proposal](../plan/2026-12-29-single-view.md), BACKLOG D134).

## Decision

1. One view. A place in the Tag tree, the picked keywords and a text search are ANDed on one list.
2. Keywords fall in three groups, 必須, 任一 and 排除. There are no brackets and no and / or / not chain.
3. The search box takes plain text, no longer the query grammar. Picked keywords are chips in it. The
   grammar stays as the form the keywords are kept in, so saved queries need no conversion.
4. A mode, scope or setting changes only when the owner switches it. 只列這層 stays on while other
   filters are on; a line offers the rest of the subtree.
5. The phone keeps its tabs and its query box until it has a mock-up of its own. Since 2026-12-29 it has the
   one view too, in the tab 書籤 (design page `13-phone-one-view`, [plan](../plan/2026-12-29-phone-one-view.md)).

## Deviations from `taganize-design`

| Rule | Asks for | Here |
|---|---|---|
| `view.primary` | Two views; the search box takes keywords and compound tags | One screen with both lists; compound terms come only from older saved queries, shown as chips |
| `view.saved-query` | Stores the query as text | Also stores the place and the text search |

The other rules hold, `view.leaf-placement` and `view.distinct-counts` included.

## Consequences

- Rooted terms, fragments, `(untagged)` and a second OR group can no longer be typed. The
  tree covers rooted terms, the Inbox covers `(untagged)`; fragments and a second OR group have no
  replacement.
- A client older than this change does not list a saved query with a place or text. It keeps it when it
  writes the catalog.
- Changing the skill itself is a separate decision of the owner.
