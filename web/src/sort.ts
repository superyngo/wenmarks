// The order of every bookmark list (spec §8.1): the core lists newest first; the other orders are
// made here, since comparing titles needs the browser's `Intl.Collator`.
import type { Bookmark, Lang, Snapshot } from "./types.ts";

export const SORTS = ["newest", "oldest", "title"] as const;
export type Sort = typeof SORTS[number];

/// The last title order. ↑↓ makes a snapshot per step, so it is kept while ids and titles stay.
let kept: { lang: Lang; list: Bookmark[]; order: number[] } | null = null;

/// Numbers by value; an untitled bookmark by its link, as its row shows it; equal titles stay
/// newest first (the sort is stable).
function titleOrder(list: Bookmark[], lang: Lang): number[] {
  const name = (b: Bookmark) => b.title || b.link;
  const old = kept;
  if (
    old === null || old.lang !== lang || old.list.length !== list.length ||
    list.some((b, i) => b._id !== old.list[i]._id || name(b) !== name(old.list[i]))
  ) {
    const { compare } = new Intl.Collator(lang, { numeric: true });
    kept = { lang, list, order: list.map((_, i) => i).sort((a, b) => compare(name(list[a]), name(list[b]))) };
  }
  return kept!.order;
}

/// The core's snapshot with `list`, and `under` beside it, in the chosen order.
export function sorted(core: Snapshot, sort: Sort): Snapshot {
  if (sort === "newest") return core;
  const order = sort === "title" ? titleOrder(core.list, core.lang) : core.list.map((_, i) => i).reverse();
  return { ...core, list: order.map((i) => core.list[i]), under: order.map((i) => core.under[i]) };
}
