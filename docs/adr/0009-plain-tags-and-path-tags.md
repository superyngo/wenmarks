# 0009 — Plain tags and path tags; no place lists every bookmark

Date: 2026-12-31
Status: Accepted (owner, 2026-12-31)

## Context

`taganize-design` 4.0.0 has two kinds of tag: a path tag starts with `/` and has a place in the tree, a plain tag is a name
without one. Until 0.3.1 every tag was a path, stored as `a/b`, and a one-word tag always sat in the tree
([plan](../plan/2026-12-31-plain-and-path-tags.md), BACKLOG D146).

## Decision

1. The app reads and writes only the new form. `/a/b` is a path tag, `repo` a plain tag. `a/b` cannot be entered; one stored by
   another tool is read as a plain name and listed by the health check.
2. The account was converted once with `scripts/slash-tags.py`, not by the app.
3. With no place selected, every bookmark is listed, and the desktop starts so. A second click on the selected row clears the place.
4. A keyword can be renamed in every tag at once.

## Changes to ADR 0008

A click on `root` no longer clears the place: `root` is a row that can be selected, and "no place" is a state of its own. The
rest of ADR 0008 holds.

## Deviations from `taganize-design`

| Rule | Asks for | Here |
|---|---|---|
| `view.primary` | No place, no place filter | Followed; `root` can be selected beside it, for the folder rows of the first level. The phone's first page is `root`, as it has no tree to come back to |
| `op.convert` | CONSIDER turning one kind into the other | Not offered |

## Consequences

- An app older than 0.4.0 writes `a/b` back on the tags it edits and cannot read the new saved queries. Every open copy is
  reloaded after the release; the script can put such tags right again.
- Other tools that write tags to the account must write the leading `/` themselves.
