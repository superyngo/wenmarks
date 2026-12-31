//! The health view (spec §8.6; `view.health`, reference `health`). Every finding names the one
//! operation it offers; nothing runs by itself. The Inbox count stands in for the untagged check.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::ops::PathErrorKind;
use crate::path::{
    PathError, SEP, TagPath, UNPLACED, UNTAGGED, fold, normalize_segment, segment_problem,
    split_esc,
};
use crate::pool::{NodeId, Pool, ROOT};
use crate::record::BookmarkId;

/// Default limit for over-deep paths (spec §8.6, a setting).
pub const DEFAULT_MAX_DEPTH: usize = 4;
/// Smallest member set reported as identical.
pub const MIN_MEMBERS: u64 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Check {
    /// `view.health/single-member`: leaf tags with one bookmark.
    SingleMember,
    /// `view.health/near-duplicate`: segments equal after folding case, dropping spaces, `-`, `_`
    /// and one trailing `s` of a name longer than 3.
    NearDuplicate,
    /// `view.health/identical-members`: tags with the same members, one per ancestor chain.
    IdenticalMembers,
    /// `view.health/over-deep`: leaf tags deeper than the limit.
    OverDeep,
    /// One keyword (case-folded) at more than one place in the tree, a root counting as a place.
    /// Covers `path.facet-roots` (`status` beside `topic/status`) and one keyword under several
    /// parents (`閱讀/待讀` beside `開發/待讀`), since the flat view treats them all as one keyword.
    KeywordReuse,
    /// `pool.identity`: bookmarks whose links are equal after normalization (spec §8.5).
    DuplicateUrl,
    /// `pool.empty-tags`: tags with no bookmark.
    EmptyTag,
    /// A prefix tag kept beside a deeper tag on the same bookmark (spec §4).
    PrefixTag,
    /// Tags whose paths differ only in case (spec §4).
    CaseVariant,
    /// `path.valid`: a tag whose own segment breaks a name check or is not normalized (spec §8.6).
    BadName,
    /// `pool.unplaced`: bookmarks with plain tags only, which the tree never shows.
    PlainOnly,
    /// `view.health/both-kinds`: a name that is a plain tag and also in the tree.
    BothKinds,
    /// Tags stored as `a/b` without the leading `/`, read as one plain name.
    Unrooted,
}

/// The single operation a finding offers. Variants ending in a dialog let the owner pick the
/// target; `RemoveTag` is ready to run.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "offer", rename_all = "snake_case")]
pub enum Offer {
    /// Merge the tag into its parent (a dialog confirms).
    MergeIntoParent { tag: TagPath },
    /// Merge among these tags (a dialog picks source and target).
    Merge { tags: Vec<TagPath> },
    /// Move the tag with its subtree (a dialog picks the new parent).
    Move { tag: TagPath },
    /// Delete the tag (the delete confirmation).
    DeleteTag { tag: TagPath },
    /// Remove the prefix tag from these bookmarks.
    RemoveTag { ids: Vec<BookmarkId>, tag: TagPath },
    /// Rename the tag (the rename dialog); its name breaks `problem`.
    Rename {
        tag: TagPath,
        problem: PathErrorKind,
    },
    /// Rename the tag to its normalized name `name` (NFC, trimmed), merging into a tag already
    /// spelled so; a dialog confirms.
    Normalize { tag: TagPath, name: String },
    /// Show these bookmarks, or the result of this query.
    View {
        ids: Vec<BookmarkId>,
        query: Option<String>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Finding {
    pub check: Check,
    /// Short text: paths joined by ` ~ ` or ` = `, or the normalized link.
    pub label: String,
    /// The tags involved, as escaped paths.
    pub tags: Vec<String>,
    /// Bookmarks involved, for checks about bookmarks.
    pub bookmarks: Vec<BookmarkId>,
    pub offer: Offer,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Numbers {
    pub bookmarks: u64,
    pub untagged: u64,
    pub tags: usize,
    pub leaves: usize,
    pub keywords: usize,
    pub facet_roots: usize,
    pub max_leaf_depth: usize,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Health {
    pub numbers: Numbers,
    pub findings: Vec<Finding>,
}

fn near_key(s: &str) -> String {
    let k: String = fold(s)
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '_'))
        .collect();
    if k.ends_with('s') && k.chars().count() > 3 {
        k[..k.len() - 1].to_string()
    } else {
        k
    }
}

/// Normalized link for duplicate detection (spec §8.5): `http` and `https` alike, host case
/// folded, a trailing slash dropped; the query is kept, so `utm_*` variants stay distinct.
pub fn normalize_url(link: &str) -> String {
    let rest = link
        .strip_prefix("https://")
        .or_else(|| link.strip_prefix("http://"))
        .map(|r| r.to_string());
    let Some(rest) = rest else {
        return link.trim_end_matches('/').to_string();
    };
    let split = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (host, tail) = rest.split_at(split);
    let mut out = host.to_lowercase() + tail;
    if out.ends_with('/') {
        out.pop();
    }
    out
}

fn path_str(pool: &Pool, n: NodeId) -> String {
    pool.path(n).format()
}

pub fn health(pool: &Pool, max_depth: usize) -> Health {
    let nodes: Vec<NodeId> = pool.live_nodes().collect();
    let leaves: Vec<NodeId> = nodes
        .iter()
        .copied()
        .filter(|&n| !pool.has_children(n))
        .collect();
    let firsts: BTreeSet<String> = pool.children(ROOT).map(|n| fold(pool.segment(n))).collect();
    let mut f = Vec::new();

    // Single-member leaves.
    for &n in &leaves {
        if pool.sub(n).len() == 1 {
            let tag = pool.path(n);
            let offer = if tag.len() >= 2 {
                Offer::MergeIntoParent { tag: tag.clone() }
            } else {
                Offer::Merge {
                    tags: vec![tag.clone()],
                }
            };
            let ids = pool
                .sub(n)
                .iter()
                .filter_map(|ix| pool.record(ix))
                .map(|r| r.id)
                .collect();
            f.push(Finding {
                check: Check::SingleMember,
                label: tag.format(),
                tags: vec![tag.format()],
                bookmarks: ids,
                offer,
            });
        }
    }

    // Near-duplicate segments.
    // Plain and path tags apart here and below: the two kinds do not merge.
    let mut groups: BTreeMap<(bool, String), BTreeSet<String>> = BTreeMap::new();
    for &n in &nodes {
        groups
            .entry((pool.is_plain(n), near_key(pool.segment(n))))
            .or_default()
            .insert(pool.segment(n).to_string());
    }
    for ((plain, _), segs) in groups.iter().filter(|(_, g)| g.len() > 1) {
        let tags: Vec<TagPath> = nodes
            .iter()
            .filter(|&&n| pool.is_plain(n) == *plain && segs.contains(pool.segment(n)))
            .map(|&n| pool.path(n))
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        f.push(Finding {
            check: Check::NearDuplicate,
            label: segs.iter().cloned().collect::<Vec<_>>().join(" ~ "),
            tags: tags.iter().map(TagPath::format).collect(),
            bookmarks: Vec::new(),
            offer: Offer::Merge { tags },
        });
    }

    // Identical member sets, one node per ancestor chain.
    let mut same: BTreeMap<(bool, Vec<u32>), Vec<NodeId>> = BTreeMap::new();
    for &n in &nodes {
        if pool.sub(n).len() >= MIN_MEMBERS {
            same.entry((pool.is_plain(n), pool.sub(n).iter().collect()))
                .or_default()
                .push(n);
        }
    }
    for g in same.values() {
        let ps: Vec<TagPath> = g.iter().map(|&n| pool.path(n)).collect();
        let mut deepest: Vec<TagPath> = ps
            .iter()
            .filter(|p| !ps.iter().any(|q| q.len() > p.len() && q.starts_with(p)))
            .cloned()
            .collect();
        if deepest.len() > 1 {
            deepest.sort_by_key(TagPath::format);
            let names: Vec<String> = deepest.iter().map(TagPath::format).collect();
            f.push(Finding {
                check: Check::IdenticalMembers,
                label: names.join(" = "),
                tags: names,
                bookmarks: Vec::new(),
                offer: Offer::Merge { tags: deepest },
            });
        }
    }

    // Over-deep leaves.
    for &n in &leaves {
        if pool.depth(n) > max_depth {
            let tag = pool.path(n);
            f.push(Finding {
                check: Check::OverDeep,
                label: tag.format(),
                tags: vec![tag.format()],
                bookmarks: Vec::new(),
                offer: Offer::Move { tag },
            });
        }
    }

    // Keyword reuse: places are parents compared case-folded, so case variants are one place.
    let mut places: BTreeMap<String, (BTreeSet<String>, Vec<NodeId>)> = BTreeMap::new();
    for &n in nodes.iter().filter(|&&n| !pool.is_plain(n)) {
        let parent = match pool.parent(n) {
            Some(p) if p != ROOT => fold(&path_str(pool, p)),
            _ => String::new(),
        };
        let e = places.entry(fold(pool.segment(n))).or_default();
        e.0.insert(parent);
        e.1.push(n);
    }
    for (parents, ns) in places.values() {
        if parents.len() >= 2 {
            let mut tags: Vec<String> = ns.iter().map(|&n| path_str(pool, n)).collect();
            tags.sort();
            let word = pool.segment(ns[0]);
            f.push(Finding {
                check: Check::KeywordReuse,
                label: word.to_string(),
                tags,
                bookmarks: Vec::new(),
                offer: Offer::View {
                    ids: Vec::new(),
                    query: Some(crate::query::format_term(&[word])),
                },
            });
        }
    }

    // Names that are a plain tag and in the tree too.
    for &n in nodes.iter().filter(|&&n| pool.is_plain(n)) {
        let k = pool.key_of_node(n);
        let placed = pool.key_nodes(k).filter(|&m| !pool.is_plain(m));
        let mut tags: Vec<String> = placed.map(|m| path_str(pool, m)).collect();
        if tags.is_empty() {
            continue;
        }
        tags.sort();
        tags.insert(0, path_str(pool, n));
        let word = pool.segment(n);
        f.push(Finding {
            check: Check::BothKinds,
            label: word.to_string(),
            tags,
            bookmarks: Vec::new(),
            offer: Offer::View {
                ids: Vec::new(),
                query: Some(crate::query::format_term(&[word])),
            },
        });
    }

    // Bookmarks at no place, though tagged.
    let mut ids: Vec<BookmarkId> = (pool.unplaced() - pool.untagged())
        .iter()
        .filter_map(|ix| pool.record(ix))
        .map(|r| r.id)
        .collect();
    if !ids.is_empty() {
        ids.sort();
        let query = format!("{UNPLACED} -{UNTAGGED}");
        f.push(Finding {
            check: Check::PlainOnly,
            label: query.clone(),
            tags: Vec::new(),
            bookmarks: ids,
            offer: Offer::View {
                ids: Vec::new(),
                query: Some(query),
            },
        });
    }

    // Stored `a/b`: from another tool, or restored from the trash.
    let mut unrooted: BTreeMap<&str, Vec<BookmarkId>> = BTreeMap::new();
    for (_, r) in pool.records() {
        for t in &r.tags {
            if !t.starts_with(SEP) && split_esc(t, SEP).len() > 1 {
                unrooted.entry(t).or_default().push(r.id);
            }
        }
    }
    for (t, mut ids) in unrooted {
        ids.sort();
        f.push(Finding {
            check: Check::Unrooted,
            label: t.to_string(),
            tags: TagPath::parse_stored(t)
                .iter()
                .map(TagPath::format)
                .collect(),
            bookmarks: ids.clone(),
            offer: Offer::View { ids, query: None },
        });
    }

    // Duplicate URLs.
    let mut by_url: BTreeMap<String, Vec<BookmarkId>> = BTreeMap::new();
    for (_, r) in pool.records() {
        by_url.entry(normalize_url(&r.link)).or_default().push(r.id);
    }
    for (url, mut ids) in by_url.into_iter().filter(|(_, v)| v.len() > 1) {
        ids.sort();
        f.push(Finding {
            check: Check::DuplicateUrl,
            label: url,
            tags: Vec::new(),
            bookmarks: ids.clone(),
            offer: Offer::View { ids, query: None },
        });
    }

    // Empty tags.
    for &n in &nodes {
        if pool.sub(n).is_empty() {
            let tag = pool.path(n);
            f.push(Finding {
                check: Check::EmptyTag,
                label: tag.format(),
                tags: vec![tag.format()],
                bookmarks: Vec::new(),
                offer: Offer::DeleteTag { tag },
            });
        }
    }

    // Prefix tags kept beside a descendant.
    let mut prefix: BTreeMap<TagPath, (BTreeSet<TagPath>, Vec<BookmarkId>)> = BTreeMap::new();
    for (ix, r) in pool.records() {
        let ps: Vec<TagPath> = pool.tags_of(ix).iter().map(|&n| pool.path(n)).collect();
        for p in &ps {
            let below: Vec<&TagPath> = ps
                .iter()
                .filter(|q| q.len() > p.len() && q.starts_with(p))
                .collect();
            if !below.is_empty() {
                let e = prefix.entry(p.clone()).or_default();
                e.0.extend(below.into_iter().cloned());
                e.1.push(r.id);
            }
        }
    }
    for (p, (below, mut ids)) in prefix {
        ids.sort();
        let mut tags = vec![p.format()];
        tags.extend(below.iter().map(TagPath::format));
        f.push(Finding {
            check: Check::PrefixTag,
            label: p.format(),
            tags,
            bookmarks: ids.clone(),
            offer: Offer::RemoveTag { ids, tag: p },
        });
    }

    // Case-only variants of a whole path.
    let mut by_fold: BTreeMap<(bool, Vec<String>), Vec<TagPath>> = BTreeMap::new();
    for &n in &nodes {
        let p = pool.path(n);
        by_fold
            .entry((p.placed(), p.segments().iter().map(|s| fold(s)).collect()))
            .or_default()
            .push(p);
    }
    for mut g in by_fold.into_values().filter(|g| g.len() > 1) {
        g.sort_by_key(TagPath::format);
        let names: Vec<String> = g.iter().map(TagPath::format).collect();
        f.push(Finding {
            check: Check::CaseVariant,
            label: names.join(" ~ "),
            tags: names,
            bookmarks: Vec::new(),
            offer: Offer::Merge { tags: g },
        });
    }

    // Names that break `path.valid`, each at the node whose own segment is at fault.
    for &n in &nodes {
        let seg = pool.segment(n);
        let name = normalize_segment(seg);
        let tag = pool.path(n);
        let offer = match segment_problem(&name) {
            Some(e) => Offer::Rename {
                tag: tag.clone(),
                problem: match e {
                    PathError::Control => PathErrorKind::Control,
                    PathError::Sign => PathErrorKind::Sign,
                    PathError::Wildcard => PathErrorKind::Wildcard,
                    _ => PathErrorKind::EmptySegment,
                },
            },
            None if name != seg => Offer::Normalize {
                tag: tag.clone(),
                name,
            },
            None => continue,
        };
        f.push(Finding {
            check: Check::BadName,
            label: tag.format(),
            tags: vec![tag.format()],
            bookmarks: Vec::new(),
            offer,
        });
    }

    f.sort_by(|a, b| a.check.cmp(&b.check).then_with(|| a.label.cmp(&b.label)));
    let keywords: BTreeSet<String> = nodes.iter().map(|&n| fold(pool.segment(n))).collect();
    Health {
        numbers: Numbers {
            bookmarks: pool.alive().len(),
            untagged: pool.untagged().len(),
            tags: nodes.len(),
            leaves: leaves.len(),
            keywords: keywords.len(),
            facet_roots: firsts.len(),
            max_leaf_depth: leaves.iter().map(|&n| pool.depth(n)).max().unwrap_or(0),
        },
        findings: f,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pool::tests::{bm, p};

    fn of(h: &Health, c: Check) -> BTreeSet<String> {
        h.findings
            .iter()
            .filter(|f| f.check == c)
            .map(|f| f.label.clone())
            .collect()
    }

    #[test]
    fn keyword_reuse_counts_places_not_case() {
        let pool = Pool::load(
            vec![
                bm(1, &["/閱讀/待讀", "/開發/Rust"]),
                bm(2, &["/開發/待讀", "/開發/rust"]),
                bm(3, &["/dev/web", "/design/web/css"]),
            ],
            Vec::new(),
        );
        let h = health(&pool, DEFAULT_MAX_DEPTH);
        assert_eq!(of(&h, Check::KeywordReuse), set(&["web", "待讀"]));
        let f = h.findings.iter().find(|f| f.label == "待讀").unwrap();
        assert_eq!(f.tags, vec!["/開發/待讀", "/閱讀/待讀"]);
        assert_eq!(
            f.offer,
            Offer::View {
                ids: Vec::new(),
                query: Some("待讀".into())
            }
        );
    }

    /// The two kinds of tag (D146).
    #[test]
    fn plain_and_path_tags() {
        let pool = Pool::load(
            vec![
                bm(1, &["rust", "/dev/rust"]),
                bm(2, &["rust", "c/d"]),
                bm(3, &[]),
            ],
            Vec::new(),
        );
        let h = health(&pool, DEFAULT_MAX_DEPTH);
        let find = |c: Check| h.findings.iter().find(|f| f.check == c).unwrap();
        assert_eq!(find(Check::PlainOnly).bookmarks, [2]);
        assert_eq!(find(Check::BothKinds).tags, ["rust", "/dev/rust"]);
        let odd = find(Check::Unrooted);
        assert_eq!((odd.label.as_str(), &odd.bookmarks[..]), ("c/d", &[2][..]));
        assert!(
            !h.findings.iter().any(|f| matches!(
                f.check,
                Check::KeywordReuse | Check::NearDuplicate | Check::CaseVariant
            )),
            "one name in both kinds is not reuse"
        );
    }

    fn set(v: &[&str]) -> BTreeSet<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    /// `path.valid` on stored tags: listed with one rename each, never rewritten (spec §8.6).
    #[test]
    fn bad_names() {
        let pool = Pool::load(
            vec![
                bm(
                    1,
                    &["/工具/-舊/x", "/生活/Cafe\u{301}", "/e-commerce", "/a/*"],
                ),
                bm(2, &["/生活/Caf\u{e9}", "/ pad /x"]),
            ],
            Vec::new(),
        );
        let h = health(&pool, DEFAULT_MAX_DEPTH);
        let got: Vec<(String, Offer)> = h
            .findings
            .iter()
            .filter(|f| f.check == Check::BadName)
            .map(|f| (f.label.clone(), f.offer.clone()))
            .collect();
        assert_eq!(
            got,
            [
                (
                    "/ pad ".into(),
                    Offer::Normalize {
                        tag: p("/ pad "),
                        name: "pad".into()
                    }
                ),
                (
                    "/a/*".into(),
                    Offer::Rename {
                        tag: p("/a/*"),
                        problem: PathErrorKind::Wildcard
                    }
                ),
                (
                    "/工具/-舊".into(),
                    Offer::Rename {
                        tag: p("/工具/-舊"),
                        problem: PathErrorKind::Sign
                    }
                ),
                (
                    "/生活/Cafe\u{301}".into(),
                    Offer::Normalize {
                        tag: p("/生活/Cafe\u{301}"),
                        name: "Caf\u{e9}".into()
                    }
                ),
            ],
            "one finding per bad segment; the child of a bad tag and e-commerce are fine"
        );
    }

    #[test]
    fn url_normalization() {
        assert_eq!(normalize_url("http://Example.COM/a/"), "example.com/a");
        assert_eq!(normalize_url("https://example.com/a"), "example.com/a");
        assert_eq!(normalize_url("https://EXAMPLE.com"), "example.com");
        assert_eq!(
            normalize_url("https://example.com/A?utm_source=x"),
            "example.com/A?utm_source=x"
        );
        assert_ne!(
            normalize_url("https://x.com/?utm_a=1"),
            normalize_url("https://x.com/?utm_a=2")
        );
    }

    #[test]
    fn prefix_case_duplicates_empty() {
        let mut d1 = bm(3, &["/x"]);
        d1.link = "http://Dup.example/p/".into();
        let mut d2 = bm(4, &["/y"]);
        d2.link = "https://dup.example/p".into();
        let pool = Pool::load(
            [
                bm(1, &["/dev/rust", "/dev/rust/wasm"]),
                bm(2, &["/dev/Rust"]),
                d1,
                d2,
            ],
            [(p("/life/travel"), Default::default())],
        );
        let h = health(&pool, DEFAULT_MAX_DEPTH);
        let prefix: Vec<_> = h
            .findings
            .iter()
            .filter(|f| f.check == Check::PrefixTag)
            .collect();
        assert_eq!(prefix.len(), 1);
        assert_eq!(prefix[0].tags, ["/dev/rust", "/dev/rust/wasm"]);
        assert_eq!(
            prefix[0].offer,
            Offer::RemoveTag {
                ids: vec![1],
                tag: p("/dev/rust")
            }
        );
        assert_eq!(of(&h, Check::CaseVariant), set(&["/dev/Rust ~ /dev/rust"]));
        assert_eq!(of(&h, Check::DuplicateUrl), set(&["dup.example/p"]));
        assert_eq!(of(&h, Check::EmptyTag), set(&["/life", "/life/travel"]));
        let empty = h
            .findings
            .iter()
            .find(|f| f.label == "/life/travel")
            .unwrap();
        assert_eq!(
            empty.offer,
            Offer::DeleteTag {
                tag: p("/life/travel")
            }
        );
    }
}
