//! The text search of the one view (D134): title, URL, description and note, case folded.
//!
//! 模糊 finds each word somewhere in these fields, in any order; 精確 finds the whole text in one
//! field. No character has a meaning of its own.

use roaring::RoaringBitmap;

use crate::path::fold;
use crate::pool::Pool;
use crate::record::Bookmark;

/// Between two fields, so that no text matches across them.
const GAP: char = '\0';

/// The searched fields of a record, folded; the pool keeps it beside the record.
pub fn folded(b: &Bookmark) -> String {
    let mut all = String::with_capacity(
        b.title.len() + b.link.len() + b.excerpt.len() + b.note.len() + 3 * GAP.len_utf8(),
    );
    for (i, field) in [&b.title, &b.link, &b.excerpt, &b.note]
        .into_iter()
        .enumerate()
    {
        if i > 0 {
            all.push(GAP);
        }
        all.push_str(field);
    }
    fold(&all)
}

/// The bookmarks that hold `text`; `None` for a blank text, which filters nothing.
pub fn search(pool: &Pool, text: &str, exact: bool) -> Option<RoaringBitmap> {
    let text = fold(text.trim());
    let wanted: Vec<&str> = if exact && !text.is_empty() {
        vec![&text]
    } else {
        text.split_whitespace().collect()
    };
    if wanted.is_empty() {
        return None;
    }
    let holds = |ix: &u32| {
        let have = pool.text(*ix);
        wanted.iter().all(|w| have.contains(w))
    };
    Some(pool.alive().iter().filter(holds).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pool::tests::bm;

    fn with(id: i64, title: &str, link: &str, excerpt: &str, note: &str) -> Bookmark {
        Bookmark {
            title: title.into(),
            link: link.into(),
            excerpt: excerpt.into(),
            note: note.into(),
            ..bm(id, &[])
        }
    }

    fn ids(pool: &Pool, text: &str, exact: bool) -> Option<Vec<i64>> {
        search(pool, text, exact).map(|set| {
            set.iter()
                .map(|ix| pool.record(ix).unwrap().id)
                .collect::<Vec<_>>()
        })
    }

    #[test]
    fn fuzzy_and_exact() {
        let pool = Pool::load(
            [
                with(1, "Rust 的 設計", "https://a.example/x", "", ""),
                with(2, "設計 rust 工具", "https://b.example/Y", "", "看過"),
                with(3, "別的", "https://rust.example/", "談設計", ""),
                with(4, "Straße -foo a|b \"引號\"", "https://c.example/", "", ""),
                with(5, "尾", "https://d.example/", "頭 中", "line one\nline two"),
            ],
            [],
        );
        let fuzzy = |t: &str| ids(&pool, t, false).unwrap();
        let exact = |t: &str| ids(&pool, t, true).unwrap();
        assert_eq!(
            fuzzy("rust 設計"),
            [1, 2, 3],
            "words in any order and field"
        );
        assert_eq!(
            fuzzy("  RUST\u{3000}設計 "),
            [1, 2, 3],
            "case and wide space"
        );
        assert_eq!(exact("設計 RUST"), [2]);
        assert_eq!(exact("  設計 rust  "), [2], "outer space dropped");
        assert_eq!(
            exact("設計  rust"),
            Vec::<i64>::new(),
            "inner space as typed"
        );
        assert_eq!(fuzzy("示範"), Vec::<i64>::new());
        assert_eq!(fuzzy("b.example/y"), [2], "the URL");
        assert_eq!(fuzzy("看過"), [2], "the note");
        assert_eq!(fuzzy("談設計"), [3], "the description");
        assert_eq!(fuzzy("STRASSE"), [4], "full folding");
        assert_eq!(fuzzy("-foo"), [4], "no exclusion");
        assert_eq!(fuzzy("a|b"), [4], "no OR");
        assert_eq!(fuzzy("\"引號\""), [4]);
        assert_eq!(fuzzy("\""), [4], "an open quote is a character");
        assert_eq!(exact("one\nline"), [5]);
        assert_eq!(exact("尾 頭"), Vec::<i64>::new(), "not across fields");
        for blank in ["", "  ", "\u{3000}"] {
            assert_eq!(
                (ids(&pool, blank, false), ids(&pool, blank, true)),
                (None, None)
            );
        }
    }

    #[test]
    fn the_kept_text_follows_an_edit() {
        let mut pool = Pool::load([with(1, "old", "https://a.example/", "", "")], []);
        pool.upsert(with(1, "new", "https://a.example/", "", ""));
        assert_eq!(ids(&pool, "old", false), Some(vec![]));
        assert_eq!(ids(&pool, "new", false), Some(vec![1]));
        pool.remove(1);
        assert_eq!(ids(&pool, "new", false), Some(vec![]));
        pool.upsert(with(2, "other", "https://b.example/", "", ""));
        assert_eq!(ids(&pool, "new", false), Some(vec![]), "a reused place");
    }

    proptest::proptest! {
        #[test]
        fn search_equals_linear_scan(rows in proptest::collection::vec(("[aBß設 ]{0,6}", "[aB設/]{0,5}", "[a設\n ]{0,5}", "[bß|-]{0,4}"), 0..30), text in "[aAbB設ß \u{3000}|-]{0,5}", exact: bool) {
            let pool = Pool::load(rows.iter().enumerate().map(|(i, (t, l, e, n))| with(i as i64, t, l, e, n)), []);
            let fields = |r: &Bookmark| [&r.title, &r.link, &r.excerpt, &r.note].map(|f| fold(f));
            let want: Vec<i64> = pool.records().filter(|(_, r)| {
                let f = fields(r);
                if exact { let t = fold(text.trim()); f.iter().any(|x| x.contains(&t)) }
                else { fold(&text).split_whitespace().all(|w| f.iter().any(|x| x.contains(w))) }
            }).map(|(_, r)| r.id).collect();
            match ids(&pool, &text, exact) {
                None => proptest::prop_assert!(text.trim().is_empty()),
                Some(got) => proptest::prop_assert_eq!(got, want),
            }
        }
    }
}
