//! The query bar (spec §8.2; `taganize-design` query grammar).
//!
//! Terms separated by spaces or commas are ANDed; double quotes group a term with spaces or commas.
//! Inside a term the path escapes apply, plus `\|`, `\,` and a backslash before a leading `-`,
//! `+`, `*` or `(`.
//!
//! | Term | Matches |
//! |---|---|
//! | `k` | keyword `k`: a plain tag, or anywhere in a path |
//! | `/a/b`, `/a` | rooted: tagged there or below |
//! | `*/x/y` | fragment: `x/y` as consecutive segments anywhere in a path tag |
//! | `a\|b` | OR inside one term |
//! | `-t`, `+t` | exclude, explicit include |
//! | `(untagged)` | the Inbox, exact term only |
//! | `(unplaced)` | bookmarks without a path tag, exact term only |
//!
//! `a/b` without the leading `/` is refused: it is neither a path nor a name.
//!
//! The one view (D134) keeps its three groups of keywords in this grammar: `rust wasm|async -待讀`.
//! The first OR term of plain keywords is the 任一 group, `wasm|` a group of one ([`chips`]).
//!
//! Matching folds case with full Unicode folding; tags are stored case sensitive.

use roaring::RoaringBitmap;

use crate::path::{
    SEP, UNPLACED, UNTAGGED, escape_segment, fold, is_reserved, split_esc, unescape,
};
use crate::pool::{NodeId, Pool, ROOT};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum QueryError {
    /// A double quote opened and never closed.
    UnclosedQuote,
    /// `a/b` without the leading `/`; holds it as written.
    Unrooted(String),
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
    /// One of the 任一 group: a bookmark needs at least one of them (D134).
    Any,
    Exclude,
}

/// What the three groups of the one view (D134) make of a term.
enum Term {
    /// A plain keyword as written, included or excluded.
    Keyword(String, Mark),
    /// The 任一 group: the first OR term of plain keywords. `wasm|` is a group of one.
    Any(Vec<String>),
    /// Any other term: paths, fragments, `(untagged)`, a second OR term.
    Other,
}

/// The keyword an alternative names; `None` for a path, a fragment, `(untagged)` or nothing.
fn plain(a: &str) -> Option<String> {
    (!a.is_empty() && !is_reserved(a) && split_esc(a, SEP).len() == 1).then(|| unescape(a))
}

/// Every term with its text as written.
fn read(q: &str) -> Result<Vec<(Term, String)>, QueryError> {
    let mut grouped = false;
    Ok(split(q)?
        .into_iter()
        .map(|(t, raw)| {
            let body = t.strip_prefix(['-', '+']).unwrap_or(&t);
            let alts = split_esc(body, '|');
            let term = if alts.len() == 1 {
                let mark = if t.starts_with('-') {
                    Mark::Exclude
                } else {
                    Mark::Include
                };
                plain(body).map(|k| Term::Keyword(k, mark))
            } else if grouped || t.starts_with('-') {
                None
            } else {
                let named = alts.iter().filter(|a| !a.is_empty());
                let names: Option<Vec<String>> = named.map(|a| plain(a)).collect();
                names.filter(|n| !n.is_empty()).map(Term::Any)
            };
            grouped |= matches!(term, Some(Term::Any(_)));
            (term.unwrap_or(Term::Other), raw)
        })
        .collect())
}

/// One term of the query as the search box shows it (D134).
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Chip {
    /// The keyword, or for a term the groups cannot say, the term as written.
    pub name: String,
    pub mark: Mark,
    /// A keyword, whose group can change. Any other term can only be dropped ([`drop_term`]).
    pub plain: bool,
}

/// The query as chips, in its order. An unparsable query has none.
pub fn chips(q: &str) -> Vec<Chip> {
    let chip = |name, mark, plain| Chip { name, mark, plain };
    let mut out = Vec::new();
    for (term, raw) in read(q).unwrap_or_default() {
        match term {
            Term::Keyword(k, m) => out.push(chip(k, m, true)),
            Term::Any(names) => out.extend(names.into_iter().map(|k| chip(k, Mark::Any, true))),
            Term::Other if raw.starts_with('-') => out.push(chip(raw, Mark::Exclude, false)),
            Term::Other => out.push(chip(raw, Mark::Include, false)),
        }
    }
    out
}

/// The query without the terms written as `term`.
pub fn drop_term(q: &str, term: &str) -> String {
    let Ok(terms) = split(q) else {
        return q.to_string();
    };
    let kept: Vec<String> = terms
        .into_iter()
        .map(|(_, raw)| raw)
        .filter(|raw| raw != term)
        .collect();
    kept.join(" ")
}

/// The keywords the query names in one of the groups, folded, with their marks; the last term wins.
/// An unparsable query names none.
pub fn marks(q: &str) -> Vec<(String, Mark)> {
    let mut out: Vec<(String, Mark)> = Vec::new();
    for c in chips(q).into_iter().filter(|c| c.plain) {
        let k = fold(&c.name);
        out.retain(|(x, _)| x != &k);
        out.push((k, c.mark));
    }
    out
}

/// The 任一 group as a term.
fn any_term(names: &[String]) -> String {
    let terms: Vec<String> = names.iter().map(|n| format_term(&[n])).collect();
    match &terms[..] {
        [one] => format!("{one}|"),
        _ => terms.join("|"),
    }
}

/// The query with keyword `name` set to `mark` (spec §8.2, D134): it leaves the group it is in, and
/// takes that place in its new one, or the end. Other terms keep their text. A query with an open
/// quote is returned unchanged.
pub fn set_keyword(q: &str, name: &str, mark: Mark) -> String {
    let Ok(terms) = read(q) else {
        return q.to_string();
    };
    let key = fold(name);
    let mut kept: Vec<(Term, String)> = Vec::new();
    let mut at = None;
    for (term, raw) in terms {
        match term {
            Term::Keyword(k, _) if fold(&k) == key => {
                at.get_or_insert(kept.len());
            }
            Term::Any(mut names) if names.iter().any(|n| fold(n) == key) => {
                names.retain(|n| fold(n) != key);
                if names.is_empty() {
                    at.get_or_insert(kept.len());
                } else {
                    let raw = any_term(&names);
                    kept.push((Term::Any(names), raw));
                }
            }
            term => kept.push((term, raw)),
        }
    }
    let at = at.unwrap_or(kept.len());
    let term = format_term(&[name]);
    match mark {
        Mark::None => {}
        Mark::Include => kept.insert(at, (Term::Other, term)),
        Mark::Exclude => kept.insert(at, (Term::Other, format!("-{term}"))),
        Mark::Any => {
            let group = kept.iter_mut().find_map(|(term, raw)| match term {
                Term::Any(names) => Some((names, raw)),
                _ => None,
            });
            match group {
                Some((names, raw)) => {
                    names.push(name.to_string());
                    *raw = any_term(names);
                }
                None => kept.insert(at, (Term::Other, any_term(&[name.to_string()]))),
            }
        }
    }
    let raws: Vec<String> = kept.into_iter().map(|(_, raw)| raw).collect();
    raws.join(" ")
}

/// A keyword as one query term: escapes `|`, `,` and a leading `-`, `+`, `*`, `(`; quotes whitespace.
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

/// Every path tag whose path matches `segs` after case folding.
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

/// The tags one alternative names: `*/x/y` a fragment, `/a/b` rooted, else a keyword.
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
        let placed = pool.key_nodes(k).filter(|&n| !pool.is_plain(n));
        return placed.filter(ends_here).collect();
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
    if t == UNPLACED {
        return pool.unplaced();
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
/// A tag without bookmarks counts as named; the reserved names and blank alternatives name none.
pub fn missing(pool: &Pool, q: &str) -> Vec<String> {
    let mut out = Vec::new();
    for t in tokens(q).unwrap_or_default() {
        for a in split_esc(t.strip_prefix(['-', '+']).unwrap_or(&t), '|') {
            let blank = term_path(a.strip_prefix("*/").unwrap_or(&a)).is_empty();
            if !blank && !is_reserved(&a) && nodes(pool, &a).is_empty() && !out.contains(&a) {
                out.push(a);
            }
        }
    }
    out
}

/// The alternative of a term that has a `/` but does not start with one.
fn unrooted(t: &str) -> Option<String> {
    let body = t.strip_prefix(['-', '+']).unwrap_or(t);
    split_esc(body, '|')
        .into_iter()
        .find(|a| !a.starts_with(SEP) && !a.starts_with("*/") && split_esc(a, SEP).len() > 1)
}

/// Evaluates a query over the live pool. An empty query matches every bookmark.
pub fn query(pool: &Pool, q: &str) -> Result<RoaringBitmap, QueryError> {
    let mut b = pool.alive().clone();
    for t in tokens(q)? {
        if let Some(a) = unrooted(&t) {
            return Err(QueryError::Unrooted(a));
        }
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
        Unplaced,
        Frag(Vec<String>),
        Rooted(Vec<String>),
        Kw(String),
    }

    impl Brute {
        pub fn new(pool: &Pool) -> Self {
            let rows = pool
                .records()
                .map(|(ix, r)| {
                    let folded = |p: &TagPath| p.segments().iter().map(|s| fold(s)).collect();
                    let (placed, plain): (Vec<TagPath>, Vec<TagPath>) = r
                        .tags
                        .iter()
                        .filter_map(|t| TagPath::parse_stored(t))
                        .partition(TagPath::placed);
                    let paths: BTreeSet<Vec<String>> = placed.iter().map(folded).collect();
                    let plain: Vec<Vec<String>> = plain.iter().map(folded).collect();
                    let prefixes = paths
                        .iter()
                        .flat_map(|p| (1..=p.len()).map(|k| p[..k].to_vec()))
                        .collect();
                    let kws = paths.iter().chain(&plain).flatten().cloned().collect();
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
            } else if t == UNPLACED {
                vec![Alt::Unplaced]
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
                Alt::Untagged => r.paths.is_empty() && r.kws.is_empty(),
                Alt::Unplaced => r.paths.is_empty(),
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
                bm(1, &["/dev/rust"]),
                bm(2, &["/dev/web", "/read"]),
                bm(3, &["/a,b"]),
                bm(4, &["/a", "/b"]),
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
            marks("Rust -async /dev/web +Tools a|b (untagged) */x"),
            [
                ("rust".to_string(), Include),
                ("async".to_string(), Exclude),
                ("tools".to_string(), Include),
                ("a".to_string(), Any),
                ("b".to_string(), Any),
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
            set_keyword("rust, /dev/web", "web", Include),
            "rust /dev/web web"
        );
        // Other terms keep their text, quotes and escapes included.
        assert_eq!(
            set_keyword("\"my tag\" a\\,b -x", "x", None),
            "\"my tag\" a\\,b"
        );
        assert_eq!(set_keyword("", "my tag", Include), "\"my tag\"");
        assert_eq!(set_keyword("\"open", "x", Include), "\"open");
        // The rewritten query selects what the marks say.
        let pool = Pool::load([bm(1, &["/dev/rust"]), bm(2, &["/dev/rust/async"])], []);
        let q = set_keyword(&set_keyword("", "rust", Include), "async", Exclude);
        assert_eq!(ids(&pool, &q), BTreeSet::from([1]));
    }

    /// The reference `check_known` query cases (ids shifted by one: resource i is bookmark i+1).
    #[test]
    fn known_cases() {
        let rows: [&[&str]; 8] = [
            &["/a/b/c"],
            &["/a/d"],
            &["/b/a/d"],
            &[],
            &["/x/Tools"],
            &["/dev/tools"],
            &["/a/b/c", "/a/b/e"],
            &["/m/I\\/O"],
        ];
        let pool = Pool::load(rows.iter().enumerate().map(|(i, t)| bm(i as i64, t)), []);
        let s = |v: &[i64]| v.iter().copied().collect::<BTreeSet<_>>();
        assert_eq!(ids(&pool, "a"), s(&[0, 1, 2, 6]), "keyword anywhere");
        assert_eq!(ids(&pool, "/a"), s(&[0, 1, 6]), "rooted single segment");
        assert_eq!(ids(&pool, "/"), s(&[]));
        assert_eq!(ids(&pool, "//"), s(&[]));
        assert_eq!(
            ids(&pool, "/a/b"),
            s(&[0, 6]),
            "rooted path implies ancestors"
        );
        assert_eq!(ids(&pool, "/A/B"), s(&[0, 6]), "any case");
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
        assert_eq!(ids(&pool, "/m/I\\/O"), s(&[7]));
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
            crate::path::TagPath::parse("/life/travel").unwrap(),
            Default::default(),
        );
        let pool = Pool::load(
            vec![bm(1, &["/dev/rust"]), bm(2, &["/Read later"])],
            [entry],
        );
        for (q, want) in [
            ("", &[][..]),
            ("rust -RUST +/dev/rust /dev */dev/rust \"read later\"", &[]),
            // An empty tag is there.
            ("travel /life/travel */travel", &[]),
            ("(untagged) -(untagged)|dev a| / */", &["a"]),
            ("dev -crab", &["crab"]),
            ("crab|rust|gone", &["crab", "gone"]),
            (
                "/rust /dev/crab */rust/dev",
                &["/rust", "/dev/crab", "*/rust/dev"],
            ),
            ("crab -crab \"to do\"", &["crab", "to do"]),
            ("\"open", &[]),
        ] {
            assert_eq!(missing(&pool, q), want, "{q}");
        }
    }

    #[test]
    fn two_kinds_of_tag() {
        let pool = Pool::load(
            [
                bm(1, &["rust", "/dev/x"]),
                bm(2, &["/dev/rust"]),
                bm(3, &["rust"]),
                bm(4, &[]),
            ],
            [],
        );
        assert_eq!(ids(&pool, "rust"), [1, 2, 3].into());
        assert_eq!(
            ids(&pool, "*/rust"),
            [2].into(),
            "a fragment is of path tags"
        );
        assert_eq!(ids(&pool, "/rust"), [].into());
        assert_eq!(ids(&pool, "(unplaced)"), [3, 4].into());
        assert_eq!(ids(&pool, "(unplaced) -(untagged)"), [3].into());
        for (q, odd) in [
            ("dev/rust", "dev/rust"),
            ("-dev/", "dev/"),
            ("x|dev/y", "dev/y"),
        ] {
            assert_eq!(query(&pool, q), Err(QueryError::Unrooted(odd.into())));
        }
    }

    #[test]
    fn quoting_and_unicode() {
        let pool = Pool::load(
            [
                bm(1, &["/read later/Straße"]),
                bm(2, &["/-x", "/a|b"]),
                bm(3, &["/*"]),
            ],
            [],
        );
        assert_eq!(ids(&pool, "\"read later\""), [1].into());
        assert_eq!(
            ids(&pool, "\"/READ LATER/strasse\""),
            [1].into(),
            "full folding in a rooted term"
        );
        assert_eq!(ids(&pool, "\\-x"), [2].into(), "escaped leading minus");
        assert_eq!(ids(&pool, "a\\|b"), [2].into(), "escaped bar");
        assert_eq!(ids(&pool, "\\*"), [3].into());
        assert_eq!(format_term(&["read later", "a|b"]), "\"read later/a\\|b\"");
        assert_eq!(format_term(&["-x"]), "\\-x");
    }

    /// The three groups of the one view (D134): 必須, 任一 and 排除, in the existing grammar.
    #[test]
    fn keyword_groups() {
        use Mark::*;
        // 任一: the first is written `wasm|`, the others join it.
        assert_eq!(set_keyword("rust", "wasm", Any), "rust wasm|");
        assert_eq!(
            set_keyword("rust wasm| x", "async", Any),
            "rust wasm|async x"
        );
        assert_eq!(set_keyword("", "my tag", Any), "\"my tag\"|");
        assert_eq!(set_keyword("\"my tag\"|", "a|b", Any), "\"my tag\"|a\\|b");
        // A keyword changes its group where it stands, and is in one group only.
        assert_eq!(set_keyword("a rust b", "rust", Exclude), "a -rust b");
        assert_eq!(set_keyword("a rust b", "Rust", Any), "a Rust| b");
        assert_eq!(set_keyword("a rust b x|y", "rust", Any), "a b x|y|rust");
        assert_eq!(set_keyword("a x|y|z b", "y", Include), "a x|z b y");
        assert_eq!(set_keyword("a x| b", "x", Include), "a x b");
        assert_eq!(set_keyword("a x|y b", "X", None), "a y| b");
        assert_eq!(set_keyword("a x| b", "x", None), "a b");
        // The second OR term and one with a path are kept as they are.
        assert_eq!(set_keyword("a|b c|d", "c", None), "a|b c|d");
        assert_eq!(set_keyword("/a/b|c", "c", Any), "/a/b|c c|");
    }

    #[test]
    fn chips_say_every_term() {
        use Mark::*;
        let got = |q: &str| -> Vec<(String, Mark, bool)> {
            chips(q)
                .into_iter()
                .map(|c| (c.name, c.mark, c.plain))
                .collect()
        };
        let want = |v: &[(&str, Mark, bool)]| -> Vec<(String, Mark, bool)> {
            v.iter().map(|(n, m, p)| (n.to_string(), *m, *p)).collect()
        };
        assert_eq!(
            got("rust wasm|\"my tag\" -待讀 +Tools a\\,b"),
            want(&[
                ("rust", Include, true),
                ("wasm", Any, true),
                ("my tag", Any, true),
                ("待讀", Exclude, true),
                ("Tools", Include, true),
                ("a,b", Include, true),
            ])
        );
        assert_eq!(got("wasm|"), want(&[("wasm", Any, true)]));
        // What the three groups cannot say stays one chip with the term as written.
        assert_eq!(
            got("a|b c|d /a/b -\"/x y/z\" */x/y (untagged) -a|b /a/b|c |"),
            want(&[
                ("a", Any, true),
                ("b", Any, true),
                ("c|d", Include, false),
                ("/a/b", Include, false),
                ("-\"/x y/z\"", Exclude, false),
                ("*/x/y", Include, false),
                ("(untagged)", Include, false),
                ("-a|b", Exclude, false),
                ("/a/b|c", Include, false),
                ("|", Include, false),
            ])
        );
        assert!(got("\"open").is_empty() && got("  ").is_empty());
        assert_eq!(drop_term("rust /a/b -c|d /a/b", "/a/b"), "rust -c|d");
        assert_eq!(drop_term("rust -\"/x y/z\"", "-\"/x y/z\""), "rust");
        assert_eq!(drop_term("\"open", "x"), "\"open");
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
                    match (p.placed(), format_term(&segs)) {
                        (false, t) => t,
                        (true, t) => match t.strip_prefix('"') {
                            Some(t) => format!("\"/{t}"),
                            None => format!("/{t}"),
                        },
                    }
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
                _ if i % 2 == 0 => UNPLACED.to_string(),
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

        /// Picks in any order give what the three groups say: every 必須, one 任一 if any, no 排除.
        #[test]
        fn groups_equal_linear_scan(seed in 1u64..10_000, n in 0usize..200, picks in prop::collection::vec((0usize..7, 0u8..4), 0..12)) {
            let vocab = ["dev", "web", "Tools", "I/O", "read later", "topic", "nope"];
            let pool = Pool::load(synthetic(n, seed), []);
            let mut q = String::new();
            let mut held = std::collections::BTreeMap::new();
            for (i, m) in picks {
                let mark = [Mark::None, Mark::Include, Mark::Any, Mark::Exclude][m as usize];
                q = set_keyword(&q, vocab[i], mark);
                if mark == Mark::None { held.remove(vocab[i]); } else { held.insert(vocab[i], mark); }
            }
            let of = |m: Mark| -> Vec<String> { held.iter().filter(|(_, x)| **x == m).map(|(k, _)| fold(k)).collect() };
            let (must, any, not) = (of(Mark::Include), of(Mark::Any), of(Mark::Exclude));
            let want: RoaringBitmap = pool.records().filter(|(_, r)| {
                let kws: BTreeSet<String> = r.tags.iter().filter_map(|t| crate::path::TagPath::parse_stored(t))
                    .flat_map(|p| p.segments().iter().map(|s| fold(s)).collect::<Vec<_>>()).collect();
                must.iter().all(|k| kws.contains(k)) && (any.is_empty() || any.iter().any(|k| kws.contains(k)))
                    && !not.iter().any(|k| kws.contains(k))
            }).map(|(ix, _)| ix).collect();
            prop_assert_eq!(query(&pool, &q).unwrap(), want, "query {}", q);
            let shown: std::collections::BTreeMap<String, Mark> = chips(&q).into_iter().map(|c| (c.name, c.mark)).collect();
            let picked: std::collections::BTreeMap<String, Mark> = held.iter().map(|(k, m)| (k.to_string(), *m)).collect();
            prop_assert_eq!(shown, picked);
        }
    }
}
