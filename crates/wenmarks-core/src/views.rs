//! Views computed from the trie (spec §8.1–§8.4; `view.*` rules). None stores its own copy of
//! the classification. A `filter` is a query result; `None` means the whole pool.
//!
//! The meta raindrop never reaches a view: the pool keeps it aside ([`Pool::upsert`]).

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};

use roaring::RoaringBitmap;
use serde::{Deserialize, Serialize};

use crate::path::{KeyId, TagPath, fold};
use crate::pool::{Ix, NodeId, Pool, ROOT};
use crate::record::{Collection, CollectionId, UNSORTED};

/// One tree row (spec §8.1).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TreeRow {
    /// Escaped path, the tag's identity for intents.
    pub path: String,
    /// The last segment as written.
    pub name: String,
    /// 0 for a first segment.
    pub depth: u32,
    /// Distinct bookmarks here or below, within the filter (`view.distinct-counts`).
    pub count: u64,
    /// Bookmarks tagged exactly here, within the filter (`view.leaf-placement`).
    pub direct: u64,
    pub has_children: bool,
    pub expanded: bool,
    pub description: Option<String>,
}

/// One keyword of the flat view (spec §8.2).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct KeywordRow {
    /// The case-folded keyword, the identity for queries.
    pub key: String,
    /// The spelling shown: the one on the tag with the most members.
    pub name: String,
    pub count: u64,
    /// The query term that selects it (quoted when needed), set by a click (spec §8.2).
    pub term: String,
    /// How the query names it: included, excluded, or not at all.
    pub mark: crate::query::Mark,
    /// Its section (`view.keyword-tiers`): the shallowest level it sits at, 1 for a first segment, 0
    /// for a plain tag.
    pub tier: usize,
    /// The plain tag of this name, as its escaped form, when there is one.
    pub plain: Option<String>,
    /// The plain tag's description.
    pub description: Option<String>,
    /// Whether the name is in the tree too.
    pub placed: bool,
    /// How many tags carry the name, both kinds (`op.rename-keyword`).
    pub tags: usize,
    /// How it shows against the query (`view.keyword-related`).
    pub level: KeywordLevel,
}

/// A keyword's level against the query (spec §8.2, `view.keyword-related`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeywordLevel {
    /// Named by a plain term of the query, an OR alternative included.
    Include,
    /// Named by a plain `-` term.
    Exclude,
    /// On one path with an included keyword, for a bookmark in the result.
    Related,
    /// In the result.
    Normal,
    /// Not in the result (count 0).
    Dim,
}

/// One collection of the facet (spec §8.4).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CollectionRow {
    pub id: CollectionId,
    pub title: String,
    pub count: u64,
}

fn count(b: &RoaringBitmap, filter: Option<&RoaringBitmap>) -> u64 {
    match filter {
        Some(f) => b.intersection_len(f),
        None => b.len(),
    }
}

/// Children of a tag, sorted by folded name then name. With a filter, children with no hit are
/// pruned (`view.filtered-tree`), but for those in `keep`; without one, empty tags show with a zero
/// count.
fn sorted_children(
    pool: &Pool,
    n: NodeId,
    filter: Option<&RoaringBitmap>,
    keep: &[NodeId],
) -> Vec<NodeId> {
    let mut kids: Vec<NodeId> = pool
        .children(n)
        .filter(|&c| filter.is_none() || count(pool.sub(c), filter) > 0 || keep.contains(&c))
        .collect();
    kids.sort_by_cached_key(|&c| (fold(pool.segment(c)), pool.segment(c).to_string()));
    kids
}

fn row(
    pool: &Pool,
    n: NodeId,
    filter: Option<&RoaringBitmap>,
    keep: &[NodeId],
    expanded: bool,
) -> TreeRow {
    TreeRow {
        path: pool.path(n).format(),
        name: pool.segment(n).to_string(),
        depth: (pool.depth(n) as u32).saturating_sub(1),
        count: count(pool.sub(n), filter),
        direct: count(pool.direct(n), filter),
        has_children: !sorted_children(pool, n, filter, keep).is_empty(),
        expanded,
        description: pool.entry(n).and_then(|e| e.description.clone()),
    }
}

/// One level of the tree: the children of `parent` (the top level for `None`). The phone's
/// drill-down list shows one level per screen (spec §8.1).
pub fn children(
    pool: &Pool,
    parent: Option<&TagPath>,
    filter: Option<&RoaringBitmap>,
) -> Vec<TreeRow> {
    let n = match parent {
        Some(p) => match pool.find(p) {
            Some(n) => n,
            None => return Vec::new(),
        },
        None => ROOT,
    };
    sorted_children(pool, n, filter, &[])
        .into_iter()
        .map(|c| row(pool, c, filter, &[], false))
        .collect()
}

/// The desktop tree, depth first, descending into tags for which `open` is true. The selected
/// `place` and its ancestors stay under a filter that leaves them nothing (D134).
pub fn tree(
    pool: &Pool,
    filter: Option<&RoaringBitmap>,
    place: Option<&TagPath>,
    open: impl Fn(&TagPath) -> bool,
) -> Vec<TreeRow> {
    let mut keep = Vec::new();
    let mut at = place.and_then(|p| pool.find(p));
    while let Some(n) = at.filter(|&n| n != ROOT) {
        keep.push(n);
        at = pool.parent(n);
    }
    let mut out = Vec::new();
    let mut stack: Vec<NodeId> = sorted_children(pool, ROOT, filter, &keep);
    stack.reverse();
    while let Some(n) = stack.pop() {
        let is_open = pool.has_children(n) && open(&pool.path(n));
        out.push(row(pool, n, filter, &keep, is_open));
        if is_open {
            let mut kids = sorted_children(pool, n, filter, &keep);
            kids.reverse();
            stack.extend(kids);
        }
    }
    out
}

/// The plain keywords a query includes and excludes, OR alternatives included (reference
/// `keyword_levels`). An unparsable query names none.
fn selected_keywords(query: &str) -> (BTreeSet<String>, BTreeSet<String>) {
    use crate::path::{SEP, is_reserved, split_esc, unescape};
    let (mut inc, mut exc) = (BTreeSet::new(), BTreeSet::new());
    for t in crate::query::tokens(query).unwrap_or_default() {
        let neg = t.starts_with('-');
        let body = t.strip_prefix(['-', '+']).unwrap_or(&t);
        for a in split_esc(body, '|') {
            if !a.is_empty() && !is_reserved(&a) && split_esc(&a, SEP).len() == 1 {
                let k = fold(&unescape(&a));
                if neg {
                    exc.insert(k)
                } else {
                    inc.insert(k)
                };
            }
        }
    }
    (inc, exc)
}

/// The spelling a keyword shows: the one on the tag with the most members.
fn spelling(pool: &Pool, k: KeyId) -> String {
    pool.key_nodes(k)
        .max_by_key(|&n| (pool.sub(n).len(), Reverse(pool.segment(n).to_string())))
        .map(|n| pool.segment(n).to_string())
        .unwrap_or_default()
}

/// Keywords offered while a text is typed (D134): those that contain it, the ones that start with it
/// first, then by count `within` and name. `query` names the ones already picked, left out.
pub fn suggest(
    pool: &Pool,
    within: &RoaringBitmap,
    text: &str,
    query: &str,
    limit: usize,
) -> Vec<Completion> {
    let want = fold(text.trim());
    if want.is_empty() {
        return Vec::new();
    }
    let picked: BTreeSet<String> = crate::query::marks(query)
        .into_iter()
        .map(|(k, _)| k)
        .collect();
    let mut hits: Vec<(bool, Reverse<u64>, String)> = pool
        .keywords()
        .filter_map(|(k, b)| {
            let key = pool.names().key_str(k);
            (key.contains(&want) && !picked.contains(key)).then(|| {
                (
                    !key.starts_with(&want),
                    Reverse(b.intersection_len(within)),
                    spelling(pool, k),
                )
            })
        })
        .collect();
    hits.sort();
    hits.into_iter()
        .take(limit)
        .map(|(_, Reverse(count), path)| Completion { path, count })
        .collect()
}

/// Every keyword, empty tags included (spec §8.2): sectioned by tier, then most bookmarks overall
/// first, then by name, so a keyword keeps its place while the query changes. `count` is within
/// the filter; `level` sets how it shows.
pub fn keywords(pool: &Pool, filter: Option<&RoaringBitmap>, query: &str) -> Vec<KeywordRow> {
    use crate::query::Mark;
    let marks: BTreeMap<String, Mark> = crate::query::marks(query).into_iter().collect();
    let (inc, exc) = selected_keywords(query);
    let res = filter.unwrap_or(pool.alive());
    // Related: ancestors of an included keyword's node with a hit, and descendants with a hit.
    let mut related = BTreeSet::new();
    for k in &inc {
        let Some(k) = pool.names().key_of_folded(k) else {
            continue;
        };
        for nd in pool.key_nodes(k) {
            if pool.sub(nd).is_disjoint(res) {
                continue;
            }
            let mut a = pool.parent(nd);
            while let Some(n) = a.filter(|&n| n != ROOT) {
                related.insert(pool.key_of_node(n));
                a = pool.parent(n);
            }
            let mut stack = vec![nd];
            while let Some(d) = stack.pop() {
                if !pool.sub(d).is_disjoint(res) {
                    related.insert(pool.key_of_node(d));
                    stack.extend(pool.children(d));
                }
            }
        }
    }
    let mut rows: Vec<(u64, KeywordRow)> = pool
        .keywords()
        .map(|(k, b)| {
            let key = pool.names().key_str(k).to_string();
            let name = spelling(pool, k);
            let c = b.intersection_len(res);
            let level = if inc.contains(&key) {
                KeywordLevel::Include
            } else if exc.contains(&key) {
                KeywordLevel::Exclude
            } else if c == 0 {
                KeywordLevel::Dim
            } else if related.contains(&k) {
                KeywordLevel::Related
            } else {
                KeywordLevel::Normal
            };
            let plain = pool.key_nodes(k).filter(|&n| pool.is_plain(n));
            let plain = plain.max_by_key(|&n| (pool.sub(n).len(), Reverse(pool.path(n))));
            let row = KeywordRow {
                plain: plain.map(|n| pool.path(n).format()),
                description: plain.and_then(|n| pool.entry(n)?.description.clone()),
                placed: pool.key_nodes(k).any(|n| !pool.is_plain(n)),
                tags: pool.key_nodes(k).count(),
                mark: marks.get(&key).copied().unwrap_or_default(),
                tier: pool.key_nodes(k).map(|n| pool.depth(n)).min().unwrap_or(1),
                term: crate::query::format_term(&[&name]),
                key,
                name,
                count: c,
                level,
            };
            (b.len(), row)
        })
        .collect();
    rows.sort_by(|(ta, a), (tb, b)| {
        a.tier
            .cmp(&b.tier)
            .then_with(|| tb.cmp(ta))
            .then_with(|| a.name.cmp(&b.name))
    });
    rows.into_iter().map(|(_, r)| r).collect()
}

/// Subtree mode at a tag (`view.subtree-mode`): every bookmark of its subtree once, newest first.
pub fn in_subtree(pool: &Pool, path: &TagPath, filter: Option<&RoaringBitmap>) -> Vec<Ix> {
    let Some(n) = pool.find(path) else {
        return Vec::new();
    };
    let mut set = pool.sub(n).clone();
    if let Some(f) = filter {
        set &= f;
    }
    newest_first(pool, &set)
}

/// Where a bookmark listed in subtree mode at `root` sits below it: its tags inside the subtree,
/// relative to `root` and formatted. Empty when it is tagged at `root` itself (a direct entry).
pub fn under(pool: &Pool, ix: Ix, root: &TagPath) -> Vec<String> {
    let tags: Vec<TagPath> = pool.tags_of(ix).iter().map(|&n| pool.path(n)).collect();
    if tags.iter().any(|p| p == root) {
        return Vec::new();
    }
    let mut out: Vec<String> = tags
        .iter()
        .filter(|p| p.starts_with(root))
        .filter_map(|p| TagPath::new(p.segments()[root.len()..].iter().cloned()).ok())
        .map(|p| p.format()[1..].to_string())
        .collect();
    out.sort();
    out
}

/// Bookmarks of a set, newest first (by `created`, then id).
pub fn newest_first(pool: &Pool, set: &RoaringBitmap) -> Vec<Ix> {
    let mut v: Vec<(Ix, &str, i64)> = set
        .iter()
        .filter_map(|ix| pool.record(ix).map(|r| (ix, r.created.as_str(), r.id)))
        .collect();
    v.sort_by(|a, b| b.1.cmp(a.1).then(b.2.cmp(&a.2)));
    v.into_iter().map(|x| x.0).collect()
}

/// Bookmarks listed at a tag: those tagged exactly there (`view.leaf-placement`), newest first.
pub fn at_tag(pool: &Pool, path: &TagPath, filter: Option<&RoaringBitmap>) -> Vec<Ix> {
    let Some(n) = pool.find(path) else {
        return Vec::new();
    };
    let mut set = pool.direct(n).clone();
    if let Some(f) = filter {
        set &= f;
    }
    newest_first(pool, &set)
}

/// The pivot on a keyword (spec §8.2, `view.derived`): every tag holding it, re-rooted there.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pivot {
    /// The keyword as spelled on the largest tag that holds it.
    pub name: String,
    /// The shown row: case-folded segments below the keyword, empty for the root.
    pub path: Vec<String>,
    /// The merged tree, depth first, its root first; empty when no tag holds the keyword.
    pub rows: Vec<PivotRow>,
    /// Where the keyword sits: one entry per tag holding it that has a hit.
    pub contexts: Vec<PivotContext>,
}

/// One row of the merged tree; not a tag, since several may stand behind it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PivotRow {
    pub path: Vec<String>,
    pub name: String,
    pub depth: u32,
    /// Distinct bookmarks at or below the merged tags, within the filter.
    pub count: u64,
    pub has_children: bool,
    pub expanded: bool,
}

/// One tag that holds the pivot's keyword.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PivotContext {
    /// The tag's escaped path, to open it in the tree.
    pub tag: String,
    /// Its parent's escaped path, `None` for a top-level tag.
    pub parent: Option<String>,
    pub count: u64,
}

#[derive(Default)]
struct Merged {
    /// The spelling on the largest tag merged here, with that tag's size.
    name: (u64, String),
    direct: RoaringBitmap,
    sub: RoaringBitmap,
}

/// The pivot and the bookmarks tagged exactly at any tag behind its shown row, newest first. A
/// `path` that no longer exists falls back to its longest part that does. With a filter, rows
/// with no hit are left out (the root stays).
pub fn pivot(
    pool: &Pool,
    keyword: &str,
    path: &[String],
    closed: &BTreeSet<Vec<String>>,
    filter: Option<&RoaringBitmap>,
) -> (Pivot, Vec<Ix>) {
    let roots = match pool.names().key_of_folded(&fold(keyword)) {
        Some(k) => pool
            .live_nodes()
            .filter(|&n| pool.key_of_node(n) == k)
            .collect(),
        None => Vec::new(),
    };
    // Keyed by folded relative path, so the map's order is the tree's depth-first order.
    let mut merged: BTreeMap<Vec<String>, Merged> = BTreeMap::new();
    let mut contexts = Vec::new();
    for &root in &roots {
        let hits = count(pool.sub(root), filter);
        if filter.is_none() || hits > 0 {
            let tag = pool.path(root);
            contexts.push(PivotContext {
                tag: tag.format(),
                parent: tag.parent().map(|p| p.format()),
                count: hits,
            });
        }
        let mut stack = vec![(root, Vec::new())];
        while let Some((n, rel)) = stack.pop() {
            let m = merged.entry(rel.clone()).or_default();
            let spelled = (pool.sub(n).len(), pool.segment(n).to_string());
            if spelled > m.name {
                m.name = spelled;
            }
            m.direct |= pool.direct(n);
            m.sub |= pool.sub(n);
            for c in pool.children(n) {
                let mut r = rel.clone();
                r.push(fold(pool.segment(c)));
                stack.push((c, r));
            }
        }
    }
    contexts.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.tag.cmp(&b.tag)));
    if filter.is_some() {
        merged.retain(|rel, m| rel.is_empty() || count(&m.sub, filter) > 0);
    }
    let mut shown = path.to_vec();
    while !shown.is_empty() && !merged.contains_key(&shown) {
        shown.pop();
    }
    let rows: Vec<PivotRow> = merged
        .iter()
        .map(|(rel, m)| {
            let has_children = merged
                .range(rel.clone()..)
                .nth(1)
                .is_some_and(|(next, _)| next.starts_with(rel));
            PivotRow {
                path: rel.clone(),
                name: m.name.1.clone(),
                depth: rel.len() as u32,
                count: count(&m.sub, filter),
                has_children,
                expanded: has_children && !closed.contains(rel),
            }
        })
        .collect();
    let mut set = merged
        .get(&shown)
        .map(|m| m.direct.clone())
        .unwrap_or_default();
    if let Some(f) = filter {
        set &= f;
    }
    let name = rows.first().map_or(keyword, |r| &r.name).to_string();
    let pivot = Pivot {
        name,
        path: shown,
        rows,
        contexts,
    };
    (pivot, newest_first(pool, &set))
}

/// The bookmarks at or below a row of the pivot's merged tree.
pub fn pivot_members(pool: &Pool, keyword: &str, path: &[String]) -> RoaringBitmap {
    let mut nodes: Vec<NodeId> = match pool.names().key_of_folded(&fold(keyword)) {
        Some(k) => pool.key_nodes(k).collect(),
        None => Vec::new(),
    };
    for s in path {
        nodes = nodes
            .iter()
            .flat_map(|&n| pool.children(n))
            .filter(|&c| fold(pool.segment(c)) == *s)
            .collect();
    }
    let mut set = RoaringBitmap::new();
    for n in nodes {
        set |= pool.sub(n);
    }
    set
}

/// The Inbox (spec §8.3): bookmarks with no tag, newest first.
pub fn inbox(pool: &Pool, filter: Option<&RoaringBitmap>) -> Vec<Ix> {
    let mut set = pool.untagged().clone();
    if let Some(f) = filter {
        set &= f;
    }
    newest_first(pool, &set)
}

/// The collection facet (spec §8.4): Unsorted first, then every known collection by title, then
/// any collection id the pool has but the list lacks. Counts are within `within`.
pub fn collections(
    pool: &Pool,
    known: &[Collection],
    within: Option<&RoaringBitmap>,
) -> Vec<CollectionRow> {
    let n = |id| pool.collection(id).map(|b| count(b, within)).unwrap_or(0);
    let mut rows = vec![CollectionRow {
        id: UNSORTED,
        title: "Unsorted".into(),
        count: n(UNSORTED),
    }];
    let mut list: Vec<&Collection> = known.iter().filter(|c| c.id != UNSORTED).collect();
    list.sort_by_cached_key(|c| (fold(&c.title), c.id));
    rows.extend(list.iter().map(|c| CollectionRow {
        id: c.id,
        title: c.title.clone(),
        count: n(c.id),
    }));
    let mut unknown: Vec<CollectionId> = pool
        .collections()
        .map(|(id, _)| id)
        .filter(|id| *id != UNSORTED && !known.iter().any(|c| c.id == *id))
        .collect();
    unknown.sort();
    rows.extend(unknown.into_iter().map(|id| CollectionRow {
        id,
        title: id.to_string(),
        count: n(id),
    }));
    rows
}

/// A query result narrowed to one collection: the facet is ANDed with the query (spec §8.4).
pub fn in_collection(pool: &Pool, set: &RoaringBitmap, c: Option<CollectionId>) -> RoaringBitmap {
    match c {
        Some(c) => pool.collection(c).map(|b| b & set).unwrap_or_default(),
        None => set.clone(),
    }
}

/// One tag-picker completion (spec §8.3), or a keyword offered in the search box (D134).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Completion {
    /// Escaped path, as the picker shows and an operation takes it; a keyword as written.
    pub path: String,
    /// Distinct bookmarks here or below.
    pub count: u64,
}

/// Tags whose escaped path contains `text`, case folded (`query.case-fold`): paths that start
/// with it first, then a segment that starts with it, then anywhere; each group by count, then
/// path. Empty text lists the largest tags. A path that starts with the text but for its leading `/`
/// counts as starting with it; `places` leaves the plain tags out.
pub fn complete(pool: &Pool, text: &str, places: bool, limit: usize) -> Vec<Completion> {
    let want = fold(text.trim());
    let mut hits: Vec<(u8, Reverse<u64>, String)> = pool
        .live_nodes()
        .filter(|&n| !(places && pool.is_plain(n)))
        .filter_map(|n| {
            let path = pool.path(n).format();
            let have = fold(&path);
            let rank = if have.trim_start_matches('/').starts_with(&want) || have.starts_with(&want)
            {
                0
            } else if have.contains(&format!("/{want}")) {
                1
            } else if have.contains(&want) {
                2
            } else {
                return None;
            };
            Some((rank, Reverse(pool.sub(n).len()), path))
        })
        .collect();
    hits.sort();
    hits.into_iter()
        .take(limit)
        .map(|(_, Reverse(count), path)| Completion { path, count })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::{CATALOG_LINK, TagEntry};
    use crate::pool::tests::{bm, p};
    use crate::query::query;

    /// Subtree mode (`view.subtree-mode`): the subtree set once, indirect entries with their
    /// relative paths; the default lists direct members only.
    #[test]
    fn subtree_listing() {
        let pool = Pool::load(
            [
                bm(1, &["/dev/rust"]),
                bm(2, &["/dev/rust/async", "/dev/rust/wasm", "/read"]),
                bm(3, &["/dev/rust", "/dev/rust/async"]),
                bm(4, &["/dev/web"]),
                bm(5, &["/dev/rust/a\\/b"]),
            ],
            [],
        );
        let root = p("/dev/rust");
        let ids = |v: Vec<Ix>| {
            let mut out: Vec<i64> = v.iter().map(|&ix| pool.record(ix).unwrap().id).collect();
            out.sort();
            out
        };
        assert_eq!(ids(at_tag(&pool, &root, None)), [1, 3]);
        let all = in_subtree(&pool, &root, None);
        assert_eq!(ids(all.clone()), [1, 2, 3, 5]);
        assert_eq!(all.len() as u64, pool.sub(pool.find(&root).unwrap()).len());
        let ix = |id| pool.ix_of(id).unwrap();
        assert_eq!(under(&pool, ix(2), &root), ["async", "wasm"]);
        assert!(
            under(&pool, ix(3), &root).is_empty(),
            "tagged at the root: direct"
        );
        assert_eq!(
            under(&pool, ix(5), &root),
            ["a\\/b"],
            "formatted, escapes kept"
        );
        let f = query(&pool, "-read").unwrap();
        assert_eq!(ids(in_subtree(&pool, &root, Some(&f))), [1, 3, 5]);
    }

    /// The keyword list shares the query: marks follow it, excluded keywords come first with no
    /// count (spec §8.2).
    #[test]
    fn keyword_marks() {
        use crate::query::Mark;
        let pool = Pool::load(
            [
                bm(1, &["/dev/rust"]),
                bm(2, &["/dev/rust/async"]),
                bm(3, &["/read/Rust"]),
            ],
            [],
        );
        let q = "rust -async";
        let f = query(&pool, q).unwrap();
        let rows = keywords(&pool, Some(&f), q);
        let got: Vec<(&str, u64, Mark, KeywordLevel)> = rows
            .iter()
            .map(|r| (r.name.as_str(), r.count, r.mark, r.level))
            .collect();
        assert_eq!(
            got,
            [
                ("dev", 1, Mark::None, KeywordLevel::Related),
                ("read", 1, Mark::None, KeywordLevel::Related),
                ("rust", 2, Mark::Include, KeywordLevel::Include),
                ("async", 0, Mark::Exclude, KeywordLevel::Exclude),
            ],
            "the excluded keyword stays in its section"
        );
        assert!(
            keywords(&pool, None, "")
                .iter()
                .all(|r| r.mark == Mark::None)
        );
        assert!(
            keywords(&pool, None, "-nosuch")
                .iter()
                .all(|r| r.mark == Mark::None),
            "an excluded keyword the pool lacks is not listed"
        );
    }

    /// The reference's `keyword_tiers` and `keyword_levels` cases (taganize-design 2.1.0).
    #[test]
    fn keyword_tiers_and_levels() {
        use KeywordLevel::*;
        let mut pool = Pool::load(
            [
                bm(1, &["/lang/python", "/project/web"]),
                bm(2, &["/lang/rust", "/a/b/python"]),
                bm(3, &["/status/draft"]),
                bm(4, &[]),
            ],
            [],
        );
        let levels = |pool: &Pool, q: &str| -> BTreeMap<String, (KeywordLevel, u64, usize)> {
            let f = query(pool, q).unwrap();
            keywords(pool, Some(&f), q)
                .into_iter()
                .map(|r| (r.key, (r.level, r.count, r.tier)))
                .collect()
        };
        let lv = levels(&pool, "python");
        let tiers: BTreeMap<&str, usize> = lv.iter().map(|(k, v)| (k.as_str(), v.2)).collect();
        assert_eq!(
            tiers,
            BTreeMap::from([
                ("a", 1),
                ("b", 2),
                ("draft", 2),
                ("lang", 1),
                ("project", 1),
                ("python", 2),
                ("rust", 2),
                ("status", 1),
                ("web", 2)
            ]),
            "tiers: shallowest position, listed once"
        );
        let l = |lv: &BTreeMap<String, (KeywordLevel, u64, usize)>, k: &str| (lv[k].0, lv[k].1);
        assert_eq!(l(&lv, "python"), (Include, 2));
        assert_eq!(l(&lv, "lang"), (Related, 2));
        assert_eq!(l(&lv, "b"), (Related, 1));
        assert_eq!(
            l(&lv, "web"),
            (Normal, 1),
            "related: shares a path in the result"
        );
        assert_eq!(l(&lv, "rust"), (Normal, 1));
        assert_eq!(l(&lv, "status"), (Dim, 0), "dim: count 0 in the result");
        let lv = levels(&pool, "python -web");
        assert_eq!(l(&lv, "web"), (Exclude, 0));
        assert_eq!(l(&lv, "a"), (Related, 1));
        assert_eq!(
            l(&lv, "lang"),
            (Normal, 1),
            "excludes do not make relations"
        );
        let lv = levels(&pool, "web, draft|rust");
        for k in ["web", "draft", "rust"] {
            assert_eq!(l(&lv, k), (Include, 0), "OR alternatives are selected too");
        }
        assert!(
            lv.iter()
                .filter(|(k, _)| !["web", "draft", "rust"].contains(&k.as_str()))
                .all(|(_, v)| v.0 == Dim),
            "an empty result dims every other keyword"
        );
        let lv = levels(&pool, "/lang/python|status");
        assert_eq!(
            l(&lv, "lang"),
            (Normal, 1),
            "a compound term selects no keyword"
        );
        assert_eq!(l(&lv, "python"), (Normal, 1));
        assert_eq!(l(&lv, "rust"), (Dim, 0));
        assert_eq!(l(&lv, "status"), (Include, 1), "its plain alternative does");
        assert_eq!(l(&lv, "draft"), (Related, 1));
        let lv = levels(&pool, "web|draft");
        assert_eq!(l(&lv, "project"), (Related, 1), "any include relates");
        assert_eq!(l(&lv, "status"), (Related, 1));
        assert_eq!(
            l(&lv, "lang"),
            (Normal, 1),
            "a separate path is not related"
        );
        // An empty tag stays listed, dimmed; a renamed-away keyword is gone.
        let edit = crate::ops::plan(
            &pool,
            &crate::ops::Op::CreateTag {
                tag: TagPath::parse("/misc").unwrap(),
                description: None,
            },
        )
        .unwrap();
        crate::ops::apply(&mut pool, &edit);
        let lv = keywords(&pool, None, "");
        let misc = lv.iter().find(|r| r.key == "misc").unwrap();
        assert_eq!(
            (misc.tier, misc.level, misc.count),
            (1, Dim, 0),
            "empty tag listed"
        );
    }

    #[test]
    fn complete_ranks_prefix_then_segment_then_anywhere() {
        let pool = Pool::load(
            [
                bm(1, &["/read/later", "/Rust"]),
                bm(2, &["/read/later/papers", "/dev/rust"]),
                bm(3, &["/dev/rust", "/trust"]),
                bm(4, &["/I\\/O"]),
            ],
            [],
        );
        let got = |t: &str| -> Vec<String> {
            complete(&pool, t, false, 10)
                .into_iter()
                .map(|c| c.path)
                .collect()
        };
        // Prefix (`Rust`), then a segment start (`dev/rust`, by count), then anywhere (`trust`).
        assert_eq!(got("rust"), ["/Rust", "/dev/rust", "/trust"]);
        assert_eq!(got("/read/la"), ["/read/later", "/read/later/papers"]);
        assert_eq!(got("i\\/o"), ["/I\\/O"]);
        assert_eq!(complete(&pool, "", false, 2).len(), 2);
        assert_eq!(
            complete(&pool, "dev", false, 10)[0],
            Completion {
                path: "/dev".into(),
                count: 2
            }
        );
        assert!(got("nothing").is_empty());
    }

    fn sample() -> Pool {
        let mut b5 = bm(5, &["/dev/rust"]);
        b5.collection = 7;
        let mut meta = bm(99, &["/dev/rust", "/secret"]);
        meta.link = CATALOG_LINK.into();
        meta.collection = 8;
        Pool::load(
            [
                bm(1, &["/dev/rust/wasm"]),
                bm(2, &["/dev/rust/wasm", "/dev/rust/async"]),
                bm(3, &["/read/Rust"]),
                bm(4, &[]),
                b5,
                bm(6, &["/dev", "/dev/web"]),
                meta,
            ],
            [(
                p("/life/travel"),
                TagEntry {
                    description: Some("trips".into()),
                },
            )],
        )
    }

    fn names(rows: &[TreeRow]) -> Vec<String> {
        rows.iter()
            .map(|r| format!("{}{} {}", "  ".repeat(r.depth as usize), r.name, r.count))
            .collect()
    }

    fn ids(pool: &Pool, v: &[Ix]) -> Vec<i64> {
        v.iter().map(|&ix| pool.record(ix).unwrap().id).collect()
    }

    #[test]
    fn tree_counts_and_placement() {
        let pool = sample();
        pool.verify().unwrap();
        let rows = tree(&pool, None, None, |_| true);
        assert_eq!(
            names(&rows),
            [
                "dev 4",
                "  rust 3",
                "    async 1",
                "    wasm 2",
                "  web 1",
                "life 0",
                "  travel 0",
                "read 1",
                "  Rust 1",
            ],
            "distinct counts; empty tags with 0; meta absent"
        );
        let travel = rows.iter().find(|r| r.name == "travel").unwrap();
        assert_eq!(travel.description.as_deref(), Some("trips"));
        let dev = &rows[0];
        assert_eq!(
            dev.direct, 1,
            "a prefix tag kept as stored lists the bookmark at dev"
        );
        assert_eq!(
            ids(&pool, &at_tag(&pool, &p("/dev/rust"), None)),
            [5],
            "leaf placement"
        );
        assert!(at_tag(&pool, &p("/dev/rust/wasm"), None).len() == 2);
        let closed = tree(&pool, None, None, |_| false);
        assert_eq!(names(&closed), ["dev 4", "life 0", "read 1"]);
        assert!(closed[0].has_children && !closed[0].expanded);
        assert_eq!(
            names(&children(&pool, Some(&p("/dev")), None)),
            ["  rust 3", "  web 1"]
        );
    }

    #[test]
    fn filtered_tree() {
        let pool = sample();
        let s = query(&pool, "rust -async").unwrap();
        let rows = tree(&pool, Some(&s), None, |_| true);
        assert_eq!(
            names(&rows),
            ["dev 2", "  rust 2", "    wasm 1", "read 1", "  Rust 1"],
            "pruned and recounted; empty tags hidden"
        );
        // The selected place stays with 0, and so do its ancestors (D134).
        let rows = tree(&pool, Some(&s), Some(&p("/life/travel")), |_| true);
        assert_eq!(
            names(&rows),
            [
                "dev 2",
                "  rust 2",
                "    wasm 1",
                "life 0",
                "  travel 0",
                "read 1",
                "  Rust 1"
            ]
        );
        assert!(rows.iter().any(|r| r.name == "life" && r.has_children));
        let gone = tree(&pool, Some(&s), Some(&p("/life/nowhere")), |_| true);
        assert_eq!(gone.len(), 5, "a place that is gone keeps nothing");
    }

    #[test]
    fn suggested_keywords() {
        let pool = sample();
        let got = |t: &str, q: &str, taken: &str| -> Vec<(String, u64)> {
            suggest(&pool, &query(&pool, q).unwrap(), t, taken, 3)
                .into_iter()
                .map(|c| (c.path, c.count))
                .collect()
        };
        let want = |v: &[(&str, u64)]| -> Vec<(String, u64)> {
            v.iter().map(|(n, c)| (n.to_string(), *c)).collect()
        };
        assert_eq!(got("W", "", ""), want(&[("wasm", 2), ("web", 1)]));
        // Those that start with the text come first, whatever their count.
        assert_eq!(
            got("a", "", ""),
            want(&[("async", 1), ("wasm", 2), ("read", 1)])
        );
        assert_eq!(got("w", "async", ""), want(&[("wasm", 1), ("web", 0)]));
        assert_eq!(
            got("w", "", "wasm|"),
            want(&[("web", 1)]),
            "picked ones out"
        );
        assert!(got("  ", "", "").is_empty() && got("zz", "", "").is_empty());
    }

    /// Plain tags are keywords of level 0, first, and never in the tree or a relation.
    #[test]
    fn plain_tags_are_keywords() {
        let pool = Pool::load(
            [
                bm(1, &["rust", "/dev/rust"]),
                bm(2, &["repo", "/dev"]),
                bm(3, &["repo"]),
            ],
            [(
                p("repo"),
                TagEntry {
                    description: Some("code".into()),
                },
            )],
        );
        let rows = keywords(&pool, None, "repo");
        let got: Vec<_> = rows
            .iter()
            .map(|r| (r.name.as_str(), r.tier, r.placed, r.tags))
            .collect();
        assert_eq!(
            got,
            [
                ("repo", 0, false, 1),
                ("rust", 0, true, 2),
                ("dev", 1, true, 1)
            ]
        );
        assert_eq!(rows[0].plain.as_deref(), Some("repo"));
        assert_eq!(rows[0].description.as_deref(), Some("code"));
        assert_eq!(rows[2].plain, None);
        assert_eq!(
            rows[2].level,
            KeywordLevel::Normal,
            "a plain tag relates nothing"
        );
        let paths: Vec<String> = tree(&pool, None, None, |_| true)
            .into_iter()
            .map(|r| r.path)
            .collect();
        assert_eq!(paths, ["/dev", "/dev/rust"]);
        let got = |places| -> Vec<String> {
            complete(&pool, "ru", places, 9)
                .into_iter()
                .map(|c| c.path)
                .collect()
        };
        assert_eq!(got(false), ["rust", "/dev/rust"]);
        assert_eq!(got(true), ["/dev/rust"]);
        let (piv, _) = pivot(&pool, "rust", &[], &Default::default(), None);
        assert_eq!(piv.contexts.len(), 2, "the plain tag is a context");
    }

    #[test]
    fn keywords_view() {
        let pool = sample();
        let rows = keywords(&pool, None, "");
        let flat: Vec<String> = rows
            .iter()
            .map(|r| format!("{} {}", r.name, r.count))
            .collect();
        assert_eq!(
            flat,
            [
                "dev 4", "read 1", "life 0", "rust 4", "web 1", "travel 0", "wasm 2", "async 1"
            ],
            "by tier, then total count, then name; case variants are one keyword; meta's `secret` absent"
        );
        let tiers: Vec<usize> = rows.iter().map(|r| r.tier).collect();
        assert_eq!(tiers, [1, 1, 1, 2, 2, 2, 3, 3]);
        assert_eq!(rows[3].key, "rust");
        assert_eq!(rows[3].term, "rust");
        let spaced = Pool::load(vec![bm(1, &["/a b/c"])], Vec::new());
        assert_eq!(
            keywords(&spaced, None, "")[0].term,
            "\"a b\"",
            "quoted when needed"
        );
        let s = query(&pool, "wasm").unwrap();
        let f: Vec<String> = keywords(&pool, Some(&s), "")
            .iter()
            .map(|r| format!("{} {}", r.name, r.count))
            .collect();
        assert_eq!(
            f,
            [
                "dev 2", "read 0", "life 0", "rust 2", "web 0", "travel 0", "wasm 2", "async 1"
            ],
            "every keyword keeps its place while filtering"
        );
    }

    #[test]
    fn inbox_and_collections() {
        let mut pool = sample();
        let mut late = bm(10, &[]);
        late.created = "2026-12-17T09:00:00.000Z".into();
        pool.upsert(late);
        assert_eq!(ids(&pool, &inbox(&pool, None)), [10, 4], "newest first");
        let known = [
            Collection {
                id: 7,
                title: "Work".into(),
                parent: None,
            },
            Collection {
                id: 8,
                title: "wenmarks".into(),
                parent: None,
            },
        ];
        let rows = collections(&pool, &known, None);
        let flat: Vec<String> = rows
            .iter()
            .map(|r| format!("{} {}", r.title, r.count))
            .collect();
        assert_eq!(
            flat,
            ["Unsorted 6", "wenmarks 0", "Work 1"],
            "meta not counted in its collection"
        );
        let s = query(&pool, "rust").unwrap();
        assert_eq!(
            ids(
                &pool,
                &newest_first(&pool, &in_collection(&pool, &s, Some(7)))
            ),
            [5]
        );
        assert_eq!(pool.len(), 7, "meta outside the pool");
        assert_eq!(
            query(&pool, "secret").unwrap().len(),
            0,
            "meta tags not queryable"
        );
        assert_eq!(pool.metas().count(), 1);
    }
}
