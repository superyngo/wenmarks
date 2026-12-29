//! The query bar (spec §8.2; `taganize-design` query grammar).
//!
//! Terms separated by spaces or commas are ANDed; double quotes group a term with spaces or commas.
//! Inside a term the path escapes apply, plus `\|`, `\,` and a backslash before a leading `-`,
//! `+`, `*` or `(`.
//!
//! | Term | Matches |
//! |---|---|
//! | `k` | keyword `k` anywhere in a path |
//! | `a/b`, `a/` | rooted: tagged `a/b` (or `a`) or below |
//! | `*/x/y` | fragment: `x/y` as consecutive segments anywhere |
//! | `a\|b` | OR inside one term |
//! | `-t`, `+t` | exclude, explicit include |
//! | `(untagged)` | the Inbox, exact term only |
//!
//! Matching folds case with full Unicode folding; tags are stored case sensitive.

use roaring::RoaringBitmap;

use crate::path::{SEP, UNTAGGED, escape_segment, fold, split_esc, unescape};
use crate::pool::{NodeId, Pool, ROOT};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QueryError {
    /// A double quote opened and never closed.
    UnclosedQuote,
}

/// Splits a query into terms; escapes stay in the terms (reference `tokens`).
pub fn tokens(q: &str) -> Result<Vec<String>, QueryError> {
    Ok(split(q)?.into_iter().map(|(t, _)| t).collect())
}

/// Each term with its text as written (quotes kept), so a rewrite keeps the other terms as typed.
fn split(q: &str) -> Result<Vec<(String, String)>, QueryError> {
    let mut out = Vec::new();
    let (mut cur, mut raw) = (String::new(), String::new());
    let (mut quoted, mut seen) = (false, false);
    let mut chars = q.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            cur.push(c);
            raw.push(c);
            if let Some(n) = chars.next() {
                cur.push(n);
                raw.push(n);
            }
            continue;
        }
        if c == '"' {
            quoted = !quoted;
            seen = true;
            raw.push(c);
        } else if (c.is_whitespace() || c == ',') && !quoted {
            if !cur.is_empty() || seen {
                out.push((std::mem::take(&mut cur), std::mem::take(&mut raw)));
            }
            seen = false;
        } else {
            cur.push(c);
            raw.push(c);
        }
    }
    if quoted {
        return Err(QueryError::UnclosedQuote);
    }
    if !cur.is_empty() || seen {
        out.push((cur, raw));
    }
    Ok(out)
}

/// How a keyword sits in the query (spec §8.2): the keyword list and the query bar share it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mark {
    #[default]
    None,
    Include,
    Exclude,
}

/// The folded keyword of a plain keyword term (`k`, `+k`, `-k`) with its mark; `None` for any
/// other term (paths, fragments, OR, `(untagged)`).
fn keyword_term(t: &str) -> Option<(String, Mark)> {
    let (mark, body) = match t.strip_prefix('-') {
        Some(b) => (Mark::Exclude, b),
        None => (Mark::Include, t.strip_prefix('+').unwrap_or(t)),
    };
    if body == UNTAGGED
        || split_esc(body, SEP).len() != 1
        || split_esc(body, '|').len() != 1
        || body.is_empty()
    {
        return None;
    }
    Some((fold(&unescape(body)), mark))
}

/// The keywords the query names as plain terms, folded, with their marks; the last term wins.
/// An unparsable query names none.
pub fn marks(q: &str) -> Vec<(String, Mark)> {
    let mut out: Vec<(String, Mark)> = Vec::new();
    for (t, _) in split(q).unwrap_or_default() {
        if let Some((k, m)) = keyword_term(&t) {
            out.retain(|(x, _)| x != &k);
            out.push((k, m));
        }
    }
    out
}

/// The query with keyword `name` set to `mark` (spec §8.2): every plain term for it is dropped,
/// then `name` or `-name` is appended unless `mark` is `None`. Other terms keep their text. A query
/// with an open quote is returned unchanged.
pub fn set_keyword(q: &str, name: &str, mark: Mark) -> String {
    let Ok(terms) = split(q) else {
        return q.to_string();
    };
    let key = fold(name);
    let mut kept: Vec<String> = terms
        .into_iter()
        .filter(|(t, _)| keyword_term(t).is_none_or(|(k, _)| k != key))
        .map(|(_, raw)| raw)
        .collect();
    let term = format_term(&[name]);
    match mark {
        Mark::None => {}
        Mark::Include => kept.push(term),
        Mark::Exclude => kept.push(format!("-{term}")),
    }
    kept.join(" ")
}

/// The folded path of an included rooted term (`a/b`, `+a/b`, `a/`); `None` for any other term.
fn rooted_term(t: &str) -> Option<Vec<String>> {
    let body = t.strip_prefix('+').unwrap_or(t);
    if body.starts_with('-')
        || body.starts_with("*/")
        || split_esc(body, SEP).len() < 2
        || split_esc(body, '|').len() != 1
    {
        return None;
    }
    let p: Vec<String> = term_path(body).iter().map(|s| fold(s)).collect();
    (!p.is_empty()).then_some(p)
}

/// The query with the rooted term for `segs` toggled (D38, a tag chip in the keyword view): every
/// included rooted term for it is dropped, or, when there was none, `a/b` (`a/` for one segment)
/// is appended. Other terms keep their text. A query with an open quote is returned unchanged.
pub fn toggle_path<S: AsRef<str>>(q: &str, segs: &[S]) -> String {
    let Ok(terms) = split(q) else {
        return q.to_string();
    };
    let want: Vec<String> = segs.iter().map(|s| fold(s.as_ref())).collect();
    let before = terms.len();
    let mut kept: Vec<String> = terms
        .into_iter()
        .filter(|(t, _)| rooted_term(t).as_ref() != Some(&want))
        .map(|(_, raw)| raw)
        .collect();
    if kept.len() == before {
        let mut term = format_term(segs);
        if segs.len() == 1 {
            let at = if term.ends_with('"') {
                term.len() - 1
            } else {
                term.len()
            };
            term.insert(at, '/');
        }
        kept.push(term);
    }
    kept.join(" ")
}

/// A path as one query term: escapes `|`, `,` and a leading `-`, `+`, `*`, `(`; quotes whitespace.
pub fn format_term<S: AsRef<str>>(segs: &[S]) -> String {
    let mut t = segs
        .iter()
        .map(|s| {
            escape_segment(s.as_ref())
                .replace('|', "\\|")
                .replace(',', "\\,")
        })
        .collect::<Vec<_>>()
        .join("/");
    if t.starts_with(['-', '+', '*', '(']) {
        t.insert(0, '\\');
    }
    if t.chars().any(char::is_whitespace) {
        format!("\"{t}\"")
    } else {
        t
    }
}

/// Lenient path of a term: empty segments dropped, escapes removed.
fn term_path(t: &str) -> Vec<String> {
    split_esc(t, SEP)
        .into_iter()
        .filter(|p| !p.is_empty())
        .map(|p| unescape(&p))
        .collect()
}

/// Every tag whose path matches `segs` after case folding.
pub fn find_all(pool: &Pool, segs: &[String]) -> Vec<NodeId> {
    if segs.is_empty() {
        return Vec::new();
    }
    let mut nodes = vec![ROOT];
    for s in segs {
        let Some(k) = pool.names().key_of_folded(&fold(s)) else {
            return Vec::new();
        };
        nodes = nodes
            .iter()
            .flat_map(|&n| pool.children(n))
            .filter(|&c| pool.key_of_node(c) == k)
            .collect();
        if nodes.is_empty() {
            break;
        }
    }
    nodes
}

/// The tags one alternative names: `*/x/y` a fragment, `a/b` or `a/` rooted, else a keyword.
fn nodes(pool: &Pool, t: &str) -> Vec<NodeId> {
    if let Some(rest) = t.strip_prefix("*/") {
        let frag: Vec<String> = term_path(rest).iter().map(|s| fold(s)).collect();
        let Some(k) = frag.last().and_then(|s| pool.names().key_of_folded(s)) else {
            return Vec::new();
        };
        let ends_here = |&n: &NodeId| {
            let mut x = n;
            frag.iter().rev().all(|want| {
                let hit = x != ROOT && fold(pool.segment(x)) == *want;
                x = pool.parent(x).unwrap_or(ROOT);
                hit
            })
        };
        return pool.key_nodes(k).filter(ends_here).collect();
    }
    if split_esc(t, SEP).len() > 1 {
        return find_all(pool, &term_path(t));
    }
    pool.names()
        .key_of_folded(&fold(&unescape(t)))
        .map_or_else(Vec::new, |k| pool.key_nodes(k).collect())
}

fn term(pool: &Pool, t: &str) -> RoaringBitmap {
    let alts = split_esc(t, '|');
    if alts.len() > 1 {
        let mut b = RoaringBitmap::new();
        for a in alts {
            b |= term(pool, &a);
        }
        return b;
    }
    if t == UNTAGGED {
        return pool.untagged().clone();
    }
    if !t.starts_with("*/") && split_esc(t, SEP).len() == 1 {
        // The union over a keyword's tags is kept ready.
        return pool
            .names()
            .key_of_folded(&fold(&unescape(t)))
            .and_then(|k| pool.keyword(k))
            .cloned()
            .unwrap_or_default();
    }
    let mut b = RoaringBitmap::new();
    for n in nodes(pool, t) {
        b |= pool.sub(n);
    }
    b
}

/// The alternatives of a query that name no tag, as written and each once (`view.saved-query`).
/// A tag without bookmarks counts as named; `(untagged)` and blank alternatives name none.
pub fn missing(pool: &Pool, q: &str) -> Vec<String> {
    let mut out = Vec::new();
    for t in tokens(q).unwrap_or_default() {
        for a in split_esc(t.strip_prefix(['-', '+']).unwrap_or(&t), '|') {
            let blank = term_path(a.strip_prefix("*/").unwrap_or(&a)).is_empty();
            if !blank && a != UNTAGGED && nodes(pool, &a).is_empty() && !out.contains(&a) {
                out.push(a);
            }
        }
    }
    out
}

/// Evaluates a query over the live pool. An empty query matches every bookmark.
pub fn query(pool: &Pool, q: &str) -> Result<RoaringBitmap, QueryError> {
    let mut b = pool.alive().clone();
    for t in tokens(q)? {
        if let Some(x) = t.strip_prefix('-') {
            b -= term(pool, x);
        } else {
            b &= term(pool, t.strip_prefix('+').unwrap_or(&t));
        }
    }
    Ok(b)
}

/// Linear-scan definition of the query semantics, the yardstick for [`query`] (reference `Brute`).
#[cfg(test)]
pub(crate) mod brute {
    use super::*;
    use crate::path::TagPath;
    use std::collections::BTreeSet;

    struct Row {
        ix: u32,
        paths: Vec<Vec<String>>,
        prefixes: BTreeSet<Vec<String>>,
        kws: BTreeSet<String>,
    }

    pub struct Brute(Vec<Row>);

    enum Alt {
        Untagged,
        Frag(Vec<String>),
        Rooted(Vec<String>),
        Kw(String),
    }

    impl Brute {
        pub fn new(pool: &Pool) -> Self {
            let rows = pool
                .records()
                .map(|(ix, r)| {
                    let paths: BTreeSet<Vec<String>> = r
                        .tags
                        .iter()
                        .filter_map(|t| TagPath::parse_stored(t))
                        .map(|p| p.segments().iter().map(|s| fold(s)).collect())
                        .collect();
                    let prefixes = paths
                        .iter()
                        .flat_map(|p| (1..=p.len()).map(|k| p[..k].to_vec()))
                        .collect();
                    let kws = paths.iter().flatten().cloned().collect();
                    Row {
                        ix,
                        paths: paths.into_iter().collect(),
                        prefixes,
                        kws,
                    }
                })
                .collect();
            Brute(rows)
        }

        fn compile(t: &str) -> Vec<Alt> {
            let alts = split_esc(t, '|');
            if alts.len() > 1 {
                return alts.iter().flat_map(|a| Self::compile(a)).collect();
            }
            let folded = |v: Vec<String>| v.iter().map(|s| fold(s)).collect();
            if t == UNTAGGED {
                vec![Alt::Untagged]
            } else if let Some(rest) = t.strip_prefix("*/") {
                vec![Alt::Frag(folded(term_path(rest)))]
            } else if split_esc(t, SEP).len() > 1 {
                vec![Alt::Rooted(folded(term_path(t)))]
            } else {
                vec![Alt::Kw(fold(&unescape(t)))]
            }
        }

        fn matches(r: &Row, alts: &[Alt]) -> bool {
            alts.iter().any(|a| match a {
                Alt::Untagged => r.paths.is_empty(),
                Alt::Frag(v) => {
                    !v.is_empty()
                        && r.paths
                            .iter()
                            .any(|p| p.windows(v.len()).any(|w| w == &v[..]))
                }
                Alt::Rooted(v) => r.prefixes.contains(v),
                Alt::Kw(k) => r.kws.contains(k),
            })
        }

        pub fn query(&self, q: &str) -> RoaringBitmap {
            let terms: Vec<(bool, Vec<Alt>)> = tokens(q)
                .unwrap()
                .iter()
                .map(|t| {
                    let neg = t.starts_with('-');
                    let body = if t.starts_with(['-', '+']) {
                        &t[1..]
                    } else {
                        &t[..]
                    };
                    (neg, Self::compile(body))
                })
                .collect();
            self.0
                .iter()
                .filter(|r| {
                    terms
                        .iter()
                        .all(|(neg, alts)| Self::matches(r, alts) != *neg)
                })
                .map(|r| r.ix)
                .collect()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::brute::Brute;
    use super::*;
    use crate::pool::tests::{bm, synthetic};
    use proptest::prelude::*;
    use std::collections::BTreeSet;

    fn ids(pool: &Pool, q: &str) -> BTreeSet<i64> {
        query(pool, q)
            .unwrap()
            .iter()
            .map(|ix| pool.record(ix).unwrap().id)
            .collect()
    }

    /// Commas separate terms like spaces; `\,` and quotes keep a comma in a term (2.0.0).
    #[test]
    fn commas_separate_terms() {
        let pool = Pool::load(
            [
                bm(1, &["dev/rust"]),
                bm(2, &["dev/web", "read"]),
                bm(3, &["a,b"]),
                bm(4, &["a", "b"]),
            ],
            [],
        );
        assert_eq!(ids(&pool, "dev, read"), ids(&pool, "dev read"));
        assert_eq!(ids(&pool, "dev,-read"), BTreeSet::from([1]));
        assert_eq!(ids(&pool, "a\\,b"), BTreeSet::from([3]));
        assert_eq!(ids(&pool, "\"a,b\""), BTreeSet::from([3]));
        assert_eq!(ids(&pool, "a,b"), BTreeSet::from([4]));
        assert_eq!(format_term(&["a,b"]), "a\\,b");
        assert_eq!(tokens("x,,y , z").unwrap(), ["x", "y", "z"]);
        let brute = Brute::new(&pool);
        for q in ["dev, read", "a\\,b", "\"a,b\"", "a,b", "-dev,read"] {
            assert_eq!(query(&pool, q).unwrap(), brute.query(q), "{q}");
        }
    }

    #[test]
    fn keyword_marks_and_set_keyword() {
        use Mark::*;
        assert_eq!(
            marks("Rust -async dev/web +Tools a|b (untagged) */x"),
            [
                ("rust".to_string(), Include),
                ("async".to_string(), Exclude),
                ("tools".to_string(), Include),
            ]
        );
        assert_eq!(
            marks("x -x"),
            [("x".to_string(), Exclude)],
            "the last term wins"
        );
        assert!(marks("\"open").is_empty());
        // Click adds, ⇧-click excludes, a click on a term in the query takes it out.
        assert_eq!(set_keyword("", "rust", Include), "rust");
        assert_eq!(set_keyword("rust", "async", Exclude), "rust -async");
        assert_eq!(set_keyword("RUST -async", "rust", None), "-async");
        assert_eq!(set_keyword("rust -async", "Async", Include), "rust Async");
        assert_eq!(
            set_keyword("rust, dev/web", "web", Include),
            "rust dev/web web"
        );
        // Other terms keep their text, quotes and escapes included.
        assert_eq!(
            set_keyword("\"my tag\" a\\,b -x", "x", None),
            "\"my tag\" a\\,b"
        );
        assert_eq!(set_keyword("", "my tag", Include), "\"my tag\"");
        assert_eq!(set_keyword("\"open", "x", Include), "\"open");
        // The rewritten query selects what the marks say.
        let pool = Pool::load([bm(1, &["dev/rust"]), bm(2, &["dev/rust/async"])], []);
        let q = set_keyword(&set_keyword("", "rust", Include), "async", Exclude);
        assert_eq!(ids(&pool, &q), BTreeSet::from([1]));
    }

    /// The reference `check_known` query cases (ids shifted by one: resource i is bookmark i+1).
    #[test]
    fn known_cases() {
        let rows: [&[&str]; 8] = [
            &["a/b/c"],
            &["a/d"],
            &["b/a/d"],
            &[],
            &["x/Tools"],
            &["dev/tools"],
            &["a/b/c", "a/b/e"],
            &["m/I\\/O"],
        ];
        let pool = Pool::load(rows.iter().enumerate().map(|(i, t)| bm(i as i64, t)), []);
        let s = |v: &[i64]| v.iter().copied().collect::<BTreeSet<_>>();
        assert_eq!(ids(&pool, "a"), s(&[0, 1, 2, 6]), "keyword anywhere");
        assert_eq!(ids(&pool, "a/"), s(&[0, 1, 6]), "rooted single segment");
        assert_eq!(ids(&pool, "/"), s(&[]));
        assert_eq!(ids(&pool, "//"), s(&[]));
        assert_eq!(
            ids(&pool, "a/b"),
            s(&[0, 6]),
            "rooted path implies ancestors"
        );
        assert_eq!(ids(&pool, "A/B"), s(&[0, 6]), "any case");
        assert_eq!(ids(&pool, "*/a/d"), s(&[1, 2]), "fragment");
        assert_eq!(ids(&pool, "tools"), s(&[4, 5]), "case fold");
        assert_eq!(ids(&pool, "tools -dev"), s(&[4]), "exclusion");
        assert_eq!(ids(&pool, "+tools -dev"), s(&[4]), "explicit include");
        assert_eq!(ids(&pool, "TOOLS|c"), s(&[0, 4, 5, 6]), "OR");
        assert_eq!(ids(&pool, "(untagged)"), s(&[3]), "untagged class");
        assert_eq!(
            ids(&pool, "(UNTAGGED)"),
            s(&[]),
            "the reserved class is not a keyword"
        );
        assert_eq!(ids(&pool, "I\\/O"), s(&[7]), "escaped delimiter");
        assert_eq!(ids(&pool, "m/I\\/O"), s(&[7]));
        assert_eq!(
            ids(&pool, ""),
            s(&[0, 1, 2, 3, 4, 5, 6, 7]),
            "empty query: everything"
        );
        assert_eq!(query(&pool, "\"a b"), Err(QueryError::UnclosedQuote));
    }

    #[test]
    fn missing_names_each_alternative_without_a_tag() {
        let entry = (
            crate::path::TagPath::parse("life/travel").unwrap(),
            Default::default(),
        );
        let pool = Pool::load(vec![bm(1, &["dev/rust"]), bm(2, &["Read later"])], [entry]);
        for (q, want) in [
            ("", &[][..]),
            ("rust -RUST +dev/rust dev/ */dev/rust \"read later\"", &[]),
            // An empty tag is there.
            ("travel life/travel */travel", &[]),
            ("(untagged) -(untagged)|dev a| / */", &["a"]),
            ("dev -crab", &["crab"]),
            ("crab|rust|gone", &["crab", "gone"]),
            (
                "rust/ dev/crab */rust/dev",
                &["rust/", "dev/crab", "*/rust/dev"],
            ),
            ("crab -crab \"to do\"", &["crab", "to do"]),
            ("\"open", &[]),
        ] {
            assert_eq!(missing(&pool, q), want, "{q}");
        }
    }

    #[test]
    fn quoting_and_unicode() {
        let pool = Pool::load(
            [
                bm(1, &["read later/Straße"]),
                bm(2, &["-x", "a|b"]),
                bm(3, &["*"]),
            ],
            [],
        );
        assert_eq!(ids(&pool, "\"read later\""), [1].into());
        assert_eq!(
            ids(&pool, "\"READ LATER/strasse\""),
            [1].into(),
            "full folding in a rooted term"
        );
        assert_eq!(ids(&pool, "\\-x"), [2].into(), "escaped leading minus");
        assert_eq!(ids(&pool, "a\\|b"), [2].into(), "escaped bar");
        assert_eq!(ids(&pool, "\\*"), [3].into());
        assert_eq!(format_term(&["read later", "a|b"]), "\"read later/a\\|b\"");
        assert_eq!(format_term(&["-x"]), "\\-x");
    }

    #[test]
    fn toggle_path_adds_and_drops_the_rooted_term() {
        assert_eq!(toggle_path("async", &["開發", "rust"]), "async 開發/rust");
        assert_eq!(toggle_path("async +開發/Rust", &["開發", "rust"]), "async");
        assert_eq!(
            toggle_path("-開發/rust", &["開發", "rust"]),
            "-開發/rust 開發/rust"
        );
        assert_eq!(
            toggle_path("*/開發/rust", &["開發", "rust"]),
            "*/開發/rust 開發/rust"
        );
        assert_eq!(toggle_path("", &["工作"]), "工作/");
        assert_eq!(toggle_path("工作 工作/", &["工作"]), "工作");
        assert_eq!(toggle_path("", &["read later"]), "\"read later/\"");
        assert_eq!(toggle_path("\"read later/\"", &["read later"]), "");
        assert_eq!(toggle_path("\"open", &["a"]), "\"open");
    }

    fn gen_query(pool: &Pool, picks: &[(u8, usize, bool)]) -> String {
        let vocab = [
            "dev",
            "web",
            "tools",
            "TOOLS",
            "topic",
            "type",
            "status",
            "I/O",
            "read later",
            "SS",
            "nope",
        ];
        let nodes: Vec<_> = pool.live_nodes().collect();
        let deep: Vec<_> = nodes
            .iter()
            .copied()
            .filter(|&n| pool.depth(n) >= 2)
            .collect();
        let mut terms = Vec::new();
        for &(kind, i, neg) in picks {
            let t = match kind % 5 {
                0 | 1 => format_term(&[vocab[i % vocab.len()]]),
                2 if !nodes.is_empty() => {
                    let p = pool.path(nodes[i % nodes.len()]);
                    let segs: Vec<String> = p
                        .segments()
                        .iter()
                        .map(|s| if neg { s.to_uppercase() } else { s.clone() })
                        .collect();
                    format_term(&segs)
                }
                3 if !deep.is_empty() => {
                    let p = pool.path(deep[i % deep.len()]);
                    format!("*/{}", format_term(&p.segments()[p.len() - 2..]))
                }
                4 => format!(
                    "{}|{}",
                    format_term(&[vocab[i % vocab.len()]]),
                    format_term(&[vocab[(i / 3) % vocab.len()]])
                ),
                _ => UNTAGGED.to_string(),
            };
            terms.push(if neg && !terms.is_empty() {
                format!("-{t}")
            } else {
                t
            });
        }
        terms.join(" ")
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(64))]
        #[test]
        fn query_equals_linear_scan(seed in 1u64..10_000, n in 0usize..300, qs in prop::collection::vec(prop::collection::vec((any::<u8>(), any::<usize>(), any::<bool>()), 1..5), 20)) {
            let pool = Pool::load(synthetic(n, seed), []);
            let brute = Brute::new(&pool);
            for picks in qs {
                let q = gen_query(&pool, &picks);
                prop_assert_eq!(query(&pool, &q).unwrap(), brute.query(&q), "query {}", q);
            }
        }
    }
}
