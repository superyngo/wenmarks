//! The `taganize-design` reference's hand-written cases (`check_known` in
//! `~/.omp/agent/skills/taganize-design/scripts/taganize.py`, skill 4.0.0), replayed against
//! wenmarks-core. Resource `i` of the reference is bookmark id `i` here.
//!
//! Kept: queries, distinct counts, move / copy / remove, the Inbox, refusals, the case-variant
//! miss, pivot, rename, reparent-merge, merge into an ancestor, delete tag, delete bookmark, and the health
//! hand case (`health_by_hand`).
//!
//! Skipped, out of MVP scope (spec "taganize-design rule coverage"):
//! - `copy_folder` (`op.folder-copy`): not in the MVP. The delete-tag case below starts from the
//!   reference pool without the copy, so bookmark 1 lands in the Inbox too.
//! - `fork` (`op.fork`): identity comes from the backend; not offered.
//! - `restore` (`op.delete-source` restore): restoring is done in the Raindrop app (spec §1).
//! - `cleanup_empty` (`op.cleanup-empty`): not in the MVP; empty tags are removed one by one.
//! - The case-sensitive switch (`query.case-fold` CONSIDER): not offered.
//! - Merging into the root or the untagged class: not expressible, since operations take paths
//!   and `(untagged)` is refused as a path (checked below).

use std::collections::BTreeSet;

use wenmarks_core::health::{Check, health};
use wenmarks_core::ops::{Op, Refusal, apply, plan};
use wenmarks_core::path::TagPath;
use wenmarks_core::pool::Pool;
use wenmarks_core::query::query;
use wenmarks_core::record::Bookmark;
use wenmarks_core::views::pivot;

fn bm(id: i64, tags: &[&str]) -> Bookmark {
    Bookmark {
        id,
        link: format!("https://example.com/{id}"),
        title: String::new(),
        excerpt: String::new(),
        note: String::new(),
        tags: tags.iter().map(|t| t.to_string()).collect(),
        collection: -1,
        created: String::new(),
        last_update: String::new(),
        domain: String::new(),
        kind: String::new(),
        cover: String::new(),
    }
}

fn pool(rows: &[&[&str]]) -> Pool {
    Pool::load(rows.iter().enumerate().map(|(i, t)| bm(i as i64, t)), [])
}

fn p(s: &str) -> TagPath {
    TagPath::parse(s).unwrap()
}

fn ids(pool: &Pool, q: &str) -> BTreeSet<i64> {
    query(pool, q)
        .unwrap()
        .iter()
        .map(|ix| pool.record(ix).unwrap().id)
        .collect()
}

fn set(v: &[i64]) -> BTreeSet<i64> {
    v.iter().copied().collect()
}

fn run(pool: &mut Pool, op: Op) -> Result<(), Refusal> {
    let e = plan(pool, &op)?;
    apply(pool, &e);
    pool.verify().unwrap();
    Ok(())
}

#[test]
fn check_known() {
    let mut p0 = pool(&[
        &["/a/b/c"],
        &["/a/d"],
        &["/b/a/d"],
        &[],
        &["/x/Tools"],
        &["/dev/tools"],
        &["/a/b/c", "/a/b/e"],
        &["/m/I\\/O"],
    ]);
    let pl = &mut p0;
    assert_eq!(ids(pl, "a"), set(&[0, 1, 2, 6]), "keyword anywhere");
    assert_eq!(ids(pl, "/a"), set(&[0, 1, 6]), "rooted single segment");
    assert!(ids(pl, "/").is_empty() && ids(pl, "//").is_empty());
    assert_eq!(
        ids(pl, "/a/b"),
        set(&[0, 6]),
        "rooted path implies ancestors"
    );
    assert_eq!(ids(pl, "/A/B"), set(&[0, 6]), "any case");
    assert_eq!(ids(pl, "*/a/d"), set(&[1, 2]), "fragment");
    assert_eq!(ids(pl, "tools"), set(&[4, 5]), "case fold");
    assert_eq!(ids(pl, "tools -dev"), set(&[4]), "exclusion");
    assert_eq!(ids(pl, "TOOLS|c"), set(&[0, 4, 5, 6]), "OR");
    assert_eq!(ids(pl, "(untagged)"), set(&[3]), "untagged class");
    assert_eq!(
        ids(pl, "(UNTAGGED)"),
        set(&[]),
        "the reserved class is not a keyword"
    );
    assert_eq!(ids(pl, "I\\/O"), set(&[7]), "escaped delimiter");
    assert_eq!(ids(pl, "/m/I\\/O"), set(&[7]));
    let ab = pl.find(&p("/a/b")).unwrap();
    assert_eq!(
        pl.sub(ab).len(),
        2,
        "distinct count: 6 counts once under a/b"
    );
    let (piv, _) = pivot(pl, "a", &[], &Default::default(), None);
    assert_eq!(piv.rows[0].count, 4, "pivot merges every `a`");
    let parents: BTreeSet<Option<&str>> =
        piv.contexts.iter().map(|c| c.parent.as_deref()).collect();
    assert_eq!(parents, [None, Some("/b")].into());

    run(
        pl,
        Op::MoveTag {
            ids: vec![1],
            from: Some(p("/a/d")),
            to: p("/a/b/f"),
        },
    )
    .unwrap();
    assert_eq!(ids(pl, "/a/b"), set(&[0, 1, 6]), "move replaces one tag");
    assert!(!ids(pl, "/a/d").contains(&1));
    run(
        pl,
        Op::AddTag {
            ids: vec![1],
            tag: p("/z"),
        },
    )
    .unwrap();
    assert!(
        ids(pl, "z").contains(&1) && ids(pl, "/a/b/f").contains(&1),
        "copy adds a tag"
    );
    run(
        pl,
        Op::RemoveTag {
            ids: vec![1],
            tag: p("/z"),
        },
    )
    .unwrap();
    run(
        pl,
        Op::RemoveTag {
            ids: vec![1],
            tag: p("/a/b/f"),
        },
    )
    .unwrap();
    assert_eq!(
        ids(pl, "(untagged)"),
        set(&[1, 3]),
        "last tag removed: Inbox"
    );
    run(
        pl,
        Op::MoveTag {
            ids: vec![3],
            from: None,
            to: p("/q"),
        },
    )
    .unwrap();
    assert_eq!(ids(pl, "(untagged)"), set(&[1]), "drag out of the Inbox");
    assert_eq!(ids(pl, "q"), set(&[3]));

    assert!(
        TagPath::parse("").is_err() && TagPath::parse("a/").is_err(),
        "bad paths refused"
    );
    assert!(
        TagPath::parse("(untagged)").is_err(),
        "the Inbox is no target"
    );
    let r = run(
        pl,
        Op::MoveTag {
            ids: vec![3],
            from: Some(p("/nope")),
            to: p("/r"),
        },
    );
    assert!(matches!(r, Err(Refusal::NotTagged { .. })));
    assert!(
        ids(pl, "r").is_empty(),
        "a refused move leaves no half edit"
    );
    let r = run(
        pl,
        Op::RemoveTag {
            ids: vec![4],
            tag: p("/x/tools"),
        },
    )
    .unwrap_err();
    assert!(
        r.message().contains("x/Tools"),
        "a miss names the stored spelling"
    );

    run(
        pl,
        Op::Rename {
            tag: p("/a/b"),
            name: "B".into(),
        },
    )
    .unwrap();
    assert_eq!(ids(pl, "/a/B"), set(&[0, 6]), "rename moves the subtree");
    assert!(pl.find(&p("/a/b")).is_none());
    run(
        pl,
        Op::Reparent {
            tag: p("/b/a"),
            parent: None,
        },
    )
    .unwrap();
    assert_eq!(ids(pl, "/a/d"), set(&[2]), "move folder merges same name");
    assert!(pl.find(&p("/b/a")).is_none());
    run(pl, Op::DeleteBookmarks { ids: vec![2] }).unwrap();
    assert!(
        !ids(pl, "a").contains(&2) && !ids(pl, "(untagged)").contains(&2),
        "delete bookmark"
    );
    for bad in [
        Op::Reparent {
            tag: p("/a"),
            parent: Some(p("/a/B")),
        },
        Op::Merge {
            from: p("/a"),
            into: p("/a"),
        },
        Op::Merge {
            from: p("/a"),
            into: p("/a/B"),
        },
    ] {
        assert!(
            matches!(run(pl, bad), Err(Refusal::IntoItself { .. })),
            "cycle refused"
        );
    }

    // Moving a folder up onto its ancestor's name (x/x to the top level, where x exists).
    let mut q = pool(&[&["/x/x/x"], &["/x/x/x/y"], &["/x"]]);
    run(
        &mut q,
        Op::Reparent {
            tag: p("/x/x"),
            parent: None,
        },
    )
    .unwrap();
    assert_eq!(ids(&q, "/x/x"), set(&[0, 1]), "merge into ancestor");
    assert!(q.find(&p("/x/x/x")).is_none());

    // Delete tag (reference pool `r`, without the copy_folder step).
    let mut r = pool(&[&["/a/b", "/k"], &["/a/b/c"], &["/a/x"], &["/k/b/z"]]);
    run(&mut r, Op::DeleteTag { tag: p("/a") }).unwrap();
    assert!(r.find(&p("/a")).is_none());
    assert_eq!(
        ids(&r, "(untagged)"),
        set(&[1, 2]),
        "delete tag: the last tag gone, Inbox"
    );
    assert_eq!(ids(&r, "k"), set(&[0, 3]), "delete tag keeps other tags");
    assert_eq!(r.len(), 4, "and every bookmark");
}

#[test]
fn health_by_hand() {
    // Reference pool `h`; bookmark 6 starts untagged and then gets `z`.
    let h = pool(&[
        &["/topic/dev/Rust"],
        &["/topic/dev/rust"],
        &["/type/note", "/source/web"],
        &["/type/notes", "/source/web"],
        &["/topic/status/old", "/status/draft"],
        &["/status/draft", "/a/b/c/d"],
        &["/z"],
    ]);
    let r = health(&h, 3);
    let of = |c: Check| -> BTreeSet<String> {
        r.findings
            .iter()
            .filter(|f| f.check == c)
            .map(|f| f.label.clone())
            .collect()
    };
    let s = |v: &[&str]| -> BTreeSet<String> { v.iter().map(|x| x.to_string()).collect() };
    assert_eq!(
        of(Check::NearDuplicate),
        s(&["Rust ~ rust", "note ~ notes"])
    );
    // `path.facet-roots`, widened to any keyword at more than one place (BACKLOG D1).
    assert_eq!(of(Check::KeywordReuse), s(&["status"]));
    let reuse = r.findings.iter().find(|f| f.check == Check::KeywordReuse);
    assert_eq!(
        reuse.map(|f| f.tags.clone()),
        Some(vec!["/status".to_string(), "/topic/status".to_string()])
    );
    assert_eq!(
        of(Check::IdenticalMembers),
        s(&["/source/web = /type"]),
        "one node per chain"
    );
    let single = [
        "/topic/dev/Rust",
        "/topic/dev/rust",
        "/type/note",
        "/type/notes",
        "/topic/status/old",
        "/a/b/c/d",
        "/z",
    ];
    assert_eq!(of(Check::SingleMember), s(&single));
    assert_eq!(of(Check::OverDeep), s(&["/a/b/c/d"]));
    assert!(of(Check::EmptyTag).is_empty());
    assert_eq!(r.numbers.untagged, 0);
    assert_eq!(r.numbers.facet_roots, 6);
    // Beyond the reference: the case-only pair is also its own finding (spec §4).
    assert_eq!(
        of(Check::CaseVariant),
        s(&["/topic/dev/Rust ~ /topic/dev/rust"])
    );
    assert!(of(Check::PrefixTag).is_empty() && of(Check::DuplicateUrl).is_empty());
}

#[test]
fn pivot_by_hand() {
    let h = pool(&[
        &["/Rust/wasm"],
        &["/dev/rust/Wasm", "/read/rust"],
        &["/rust/rust/deep"],
        &["/dev/rust"],
        &["/web"],
    ]);
    let none = BTreeSet::new();
    let ids =
        |v: Vec<u32>| -> BTreeSet<i64> { v.iter().map(|&ix| h.record(ix).unwrap().id).collect() };
    let (p, list) = pivot(&h, "RUST", &[], &none, None);
    assert_eq!(p.rows[0].count, 4, "case-folded roots, distinct");
    assert_eq!(ids(list), set(&[1, 3]), "tagged exactly at a merged tag");
    let paths: Vec<String> = p.rows.iter().map(|r| r.path.join("/")).collect();
    assert_eq!(
        paths,
        ["", "deep", "rust", "rust/deep", "wasm"],
        "depth first, `rust` inside `rust` too"
    );
    let wasm = vec!["wasm".to_string()];
    let (p, list) = pivot(&h, "rust", &wasm, &none, None);
    assert_eq!(
        (p.path, ids(list)),
        (wasm.clone(), set(&[0, 1])),
        "wasm merges both spellings"
    );

    let f = query(&h, "read").unwrap();
    let (p, list) = pivot(&h, "rust", &wasm, &none, Some(&f));
    let paths: Vec<String> = p.rows.iter().map(|r| r.path.join("/")).collect();
    assert_eq!(paths, ["", "wasm"], "the query prunes rows with no hit");
    assert_eq!(p.rows[0].count, 1);
    assert_eq!(ids(list), set(&[1]));

    let gone = vec!["wasm".to_string(), "no".to_string()];
    assert_eq!(
        pivot(&h, "rust", &gone, &none, None).0.path,
        wasm,
        "falls back to what exists"
    );
    assert!(pivot(&h, "absent", &[], &none, None).0.rows.is_empty());
}
