//! Path tags (spec §4, `path.segments`, `path.escape`): segments joined by `/`, with `\/` a
//! literal slash and `\\` a literal backslash inside a segment.
//!
//! Two parsers:
//! - [`TagPath::parse`] is strict, for paths the owner types: it refuses empty segments, stray
//!   escapes and the reserved `(untagged)` name, so `format(parse(s)) == s` for every accepted `s`.
//! - [`TagPath::parse_stored`] is lenient, for tag strings read from the backend: it drops empty
//!   segments and unescapes any character, as the `taganize-design` reference does. The stored
//!   string itself is kept unchanged on the bookmark; only the node it maps to comes from here.

use std::fmt;

use rustc_hash::FxHashMap;

pub const SEP: char = '/';
/// The reserved name of the untagged class (`pool.untagged-inbox`); never a user tag.
pub const UNTAGGED: &str = "(untagged)";

/// A path tag as its segments, stored as written.
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct TagPath(Vec<String>);

/// Why a typed path is refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathError {
    /// Nothing but delimiters or whitespace.
    Empty,
    /// `a//b`, a leading or trailing `/`, or a whitespace-only segment.
    EmptySegment,
    /// A backslash not followed by `/` or `\`.
    BadEscape,
    /// The first segment is `(untagged)`.
    Reserved,
    /// A segment holds a control character or a line break (`path.valid`).
    Control,
    /// A segment starts with `-` or `+`, which a query reads as an operator (`path.valid`).
    Sign,
    /// A segment is exactly `*`, the query's fragment wildcard (`path.valid`).
    Wildcard,
}

/// The `path.valid` normalization of one segment: Unicode NFC, whitespace trimmed at both ends.
pub fn normalize_segment(s: &str) -> String {
    use unicode_normalization::UnicodeNormalization;
    s.nfc().collect::<String>().trim().to_string()
}

/// What makes a normalized segment invalid as a new name (`path.valid`), or `None`.
pub fn segment_problem(s: &str) -> Option<PathError> {
    if s.is_empty() {
        Some(PathError::EmptySegment)
    } else if s
        .chars()
        .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
    {
        Some(PathError::Control)
    } else if s.starts_with(['-', '+']) {
        Some(PathError::Sign)
    } else if s == "*" {
        Some(PathError::Wildcard)
    } else {
        None
    }
}

impl TagPath {
    /// Builds a path from segments, with the same checks as [`TagPath::parse`].
    pub fn new<S: Into<String>>(segments: impl IntoIterator<Item = S>) -> Result<Self, PathError> {
        let segs: Vec<String> = segments.into_iter().map(Into::into).collect();
        Self::check(segs)
    }

    fn check(segs: Vec<String>) -> Result<Self, PathError> {
        if segs.is_empty() || segs.iter().all(|s| s.trim().is_empty()) {
            return Err(PathError::Empty);
        }
        if segs.iter().any(|s| s.trim().is_empty()) {
            return Err(PathError::EmptySegment);
        }
        if segs[0] == UNTAGGED {
            return Err(PathError::Reserved);
        }
        Ok(TagPath(segs))
    }

    /// Strict parse of a typed path string.
    pub fn parse(s: &str) -> Result<Self, PathError> {
        let mut segs = Vec::new();
        let mut cur = String::new();
        let mut chars = s.chars();
        while let Some(c) = chars.next() {
            match c {
                '\\' => match chars.next() {
                    Some(e @ ('/' | '\\')) => cur.push(e),
                    _ => return Err(PathError::BadEscape),
                },
                SEP => segs.push(std::mem::take(&mut cur)),
                c => cur.push(c),
            }
        }
        segs.push(cur);
        Self::check(segs)
    }

    /// Lenient parse of a stored tag string. `None` when nothing is left or the path starts with
    /// the reserved name: such a string maps to no node.
    pub fn parse_stored(s: &str) -> Option<Self> {
        let segs: Vec<String> = split_esc(s, SEP)
            .into_iter()
            .filter(|p| !p.is_empty())
            .map(|p| unescape(&p))
            .collect();
        if segs.is_empty() || segs[0] == UNTAGGED {
            None
        } else {
            Some(TagPath(segs))
        }
    }

    pub fn segments(&self) -> &[String] {
        &self.0
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn last(&self) -> &str {
        self.0.last().map(String::as_str).unwrap_or("")
    }

    /// The path one level up, or `None` for a first segment.
    pub fn parent(&self) -> Option<TagPath> {
        (self.0.len() > 1).then(|| TagPath(self.0[..self.0.len() - 1].to_vec()))
    }

    /// This path with one more segment.
    pub fn child(&self, segment: &str) -> TagPath {
        let mut v = self.0.clone();
        v.push(segment.to_string());
        TagPath(v)
    }

    /// True when `self` equals `other` or lies below it.
    pub fn starts_with(&self, other: &TagPath) -> bool {
        self.0.len() >= other.0.len() && self.0[..other.0.len()] == other.0[..]
    }

    /// Replaces the prefix `from` with `to`; `self` must start with `from`.
    pub fn rebase(&self, from: &TagPath, to: &TagPath) -> TagPath {
        let mut v = to.0.clone();
        v.extend_from_slice(&self.0[from.0.len()..]);
        TagPath(v)
    }

    /// The escaped exchange form, the inverse of [`TagPath::parse`].
    pub fn format(&self) -> String {
        format_segments(&self.0)
    }

    /// A path from segments already in the trie (they may come from a lenient parse).
    pub(crate) fn from_trusted(segs: Vec<String>) -> Self {
        TagPath(segs)
    }

    /// The first `n` segments.
    pub fn prefix(&self, n: usize) -> TagPath {
        TagPath(self.0[..n].to_vec())
    }
}

/// A path crosses the host boundary as its escaped string. Operations re-check new names
/// strictly (`ops::plan`).
impl serde::Serialize for TagPath {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.format())
    }
}

impl<'de> serde::Deserialize<'de> for TagPath {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        // Strict first; a stored tag the strict parser refuses still names an existing tag.
        let s = String::deserialize(d)?;
        TagPath::parse(&s)
            .ok()
            .or_else(|| TagPath::parse_stored(&s))
            .ok_or_else(|| serde::de::Error::custom(format!("not a tag path: {s:?}")))
    }
}

impl fmt::Display for TagPath {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.format())
    }
}

pub fn escape_segment(s: &str) -> String {
    s.replace('\\', "\\\\").replace(SEP, "\\/")
}

pub fn format_segments<S: AsRef<str>>(segs: &[S]) -> String {
    segs.iter()
        .map(|s| escape_segment(s.as_ref()))
        .collect::<Vec<_>>()
        .join("/")
}

/// Splits on unescaped `sep`; escapes stay in the parts (reference `split_esc`).
pub fn split_esc(s: &str, sep: char) -> Vec<String> {
    let mut parts = Vec::new();
    let mut cur = String::new();
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(n) = chars.next() {
                cur.push('\\');
                cur.push(n);
                continue;
            }
            cur.push(c);
        } else if c == sep {
            parts.push(std::mem::take(&mut cur));
        } else {
            cur.push(c);
        }
    }
    parts.push(cur);
    parts
}

/// Drops each escaping backslash (reference `unescape`); a trailing lone backslash stays.
pub fn unescape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some(n) => out.push(n),
                None => out.push(c),
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// Full Unicode case folding (`query.case-fold`).
pub fn fold(s: &str) -> String {
    caseless::default_case_fold_str(s)
}

/// Interned segment, as written.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct SegId(pub u32);

/// Interned case-folded segment: one keyword of the flat view.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct KeyId(pub u32);

/// Segment interner (`perf.interning`): each distinct segment once, with its folded keyword.
#[derive(Clone, Debug, Default)]
pub struct Interner {
    segs: Vec<String>,
    seg_key: Vec<KeyId>,
    seg_ids: FxHashMap<String, SegId>,
    keys: Vec<String>,
    key_ids: FxHashMap<String, KeyId>,
}

impl Interner {
    pub fn intern(&mut self, s: &str) -> SegId {
        if let Some(&id) = self.seg_ids.get(s) {
            return id;
        }
        let key = self.intern_key(&fold(s));
        let id = SegId(self.segs.len() as u32);
        self.segs.push(s.to_string());
        self.seg_key.push(key);
        self.seg_ids.insert(s.to_string(), id);
        id
    }

    fn intern_key(&mut self, k: &str) -> KeyId {
        if let Some(&id) = self.key_ids.get(k) {
            return id;
        }
        let id = KeyId(self.keys.len() as u32);
        self.keys.push(k.to_string());
        self.key_ids.insert(k.to_string(), id);
        id
    }

    /// The segment's id, if it was ever interned.
    pub fn get(&self, s: &str) -> Option<SegId> {
        self.seg_ids.get(s).copied()
    }

    /// The keyword for an already folded string, if any segment folds to it.
    pub fn key_of_folded(&self, folded: &str) -> Option<KeyId> {
        self.key_ids.get(folded).copied()
    }

    pub fn seg(&self, id: SegId) -> &str {
        &self.segs[id.0 as usize]
    }

    pub fn key(&self, id: SegId) -> KeyId {
        self.seg_key[id.0 as usize]
    }

    pub fn key_str(&self, id: KeyId) -> &str {
        &self.keys[id.0 as usize]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn p(s: &str) -> TagPath {
        TagPath::parse(s).unwrap()
    }

    #[test]
    fn escapes() {
        assert_eq!(p("m/I\\/O").segments(), ["m", "I/O"]);
        assert_eq!(p("back\\\\slash").segments(), ["back\\slash"]);
        assert_eq!(p("a\\\\/b").segments(), ["a\\", "b"]);
        assert_eq!(p("a b/c d").segments(), ["a b", "c d"]);
        assert_eq!(p("m/I\\/O").format(), "m/I\\/O");
        assert_eq!(
            TagPath::new(["I/O", "a\\b"]).unwrap().format(),
            "I\\/O/a\\\\b"
        );
    }

    #[test]
    fn refusals() {
        assert_eq!(TagPath::parse(""), Err(PathError::Empty));
        assert_eq!(TagPath::parse("/"), Err(PathError::Empty));
        assert_eq!(TagPath::parse(" "), Err(PathError::Empty));
        assert_eq!(TagPath::parse("a//b"), Err(PathError::EmptySegment));
        assert_eq!(TagPath::parse("/a"), Err(PathError::EmptySegment));
        assert_eq!(TagPath::parse("a/"), Err(PathError::EmptySegment));
        assert_eq!(TagPath::parse("a/ /b"), Err(PathError::EmptySegment));
        assert_eq!(TagPath::parse("a\\b"), Err(PathError::BadEscape));
        assert_eq!(TagPath::parse("a\\"), Err(PathError::BadEscape));
        assert_eq!(TagPath::parse("(untagged)"), Err(PathError::Reserved));
        assert_eq!(TagPath::parse("(untagged)/x"), Err(PathError::Reserved));
        assert!(
            TagPath::parse("x/(untagged)").is_ok(),
            "reserved only as the first segment"
        );
        assert!(
            TagPath::parse("(Untagged)").is_ok(),
            "the reserved name is exact"
        );
    }

    /// `path.valid`, after the reference's `parse_tag` cases.
    #[test]
    fn segment_checks() {
        assert_eq!(normalize_segment(" Cafe\u{301} "), "Caf\u{e9}");
        for (s, want) in [
            ("", Some(PathError::EmptySegment)),
            ("-x", Some(PathError::Sign)),
            ("+1", Some(PathError::Sign)),
            ("*", Some(PathError::Wildcard)),
            ("b\nc", Some(PathError::Control)),
            ("a\tb", Some(PathError::Control)),
            ("e-commerce", None),
            ("C++", None),
            ("a,b", None),
            ("*x", None),
        ] {
            assert_eq!(segment_problem(s), want, "{s:?}");
        }
    }

    #[test]
    fn stored_is_lenient() {
        assert_eq!(
            TagPath::parse_stored("a//b/").unwrap().segments(),
            ["a", "b"]
        );
        assert_eq!(TagPath::parse_stored("a\\b").unwrap().segments(), ["ab"]);
        assert_eq!(TagPath::parse_stored("a\\").unwrap().segments(), ["a\\"]);
        assert_eq!(
            TagPath::parse_stored("m/I\\/O").unwrap().segments(),
            ["m", "I/O"]
        );
        assert_eq!(TagPath::parse_stored("//"), None);
        assert_eq!(TagPath::parse_stored("(untagged)/a"), None);
    }

    #[test]
    fn interner_folds() {
        let mut i = Interner::default();
        let a = i.intern("Tools");
        let b = i.intern("tools");
        let c = i.intern("Straße");
        let d = i.intern("STRASSE");
        assert_ne!(a, b);
        assert_eq!(i.key(a), i.key(b));
        assert_eq!(i.key(c), i.key(d), "full folding: ß = ss");
        assert_eq!(i.intern("Tools"), a);
        assert_eq!(i.seg(c), "Straße");
    }

    fn segment() -> impl Strategy<Value = String> {
        "[a-zA-Z0-9 /\\\\|*()\\-+éß語]{1,6}".prop_filter("not blank", |s| !s.trim().is_empty())
    }

    proptest! {
        #[test]
        fn round_trip_from_segments(segs in prop::collection::vec(segment(), 1..5)) {
            prop_assume!(segs[0] != UNTAGGED);
            let s = format_segments(&segs);
            let path = TagPath::parse(&s).unwrap();
            prop_assert_eq!(path.segments(), &segs[..]);
            prop_assert_eq!(path.format(), s.clone());
            prop_assert_eq!(TagPath::parse_stored(&s), Some(path));
        }

        #[test]
        fn round_trip_any_accepted(s in "[a/\\\\ b(untagd)]{0,12}") {
            if let Ok(path) = TagPath::parse(&s) {
                prop_assert_eq!(path.format(), s);
            }
        }
    }
}
