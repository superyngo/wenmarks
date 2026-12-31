//! Tag and bookmark operations (spec §7.6, §8.5; `taganize-design` operations).
//!
//! [`plan`] checks an [`Op`] against the pool and returns the [`Edit`] it makes: the final tag
//! strings of each changed bookmark, the bookmarks deleted, and the catalog entries changed.
//! [`apply`] applies an edit in full. A refused operation returns a [`Refusal`] and changes
//! nothing; planning never mutates. The write layer sends an edit to the backend and applies what
//! the server confirms (spec §7.5).
//!
//! Rules kept here:
//! - Operations address tags by exact spelling; a miss names case variants the bookmark carries.
//! - Rename, move with subtree and merge rewrite every path under the tag; an existing target
//!   path merges (`op.folder-merge`). Moving or merging a tag into itself or below itself is
//!   refused; merging into an ancestor is legal.
//! - A tag that an operation leaves with no member and no entry, but does not itself remove, gets
//!   an empty catalog entry in the same edit, so it stays (spec §4, `pool.empty-tags`).
//! - Catalog entries follow renames, moves and merges (a target's description wins) and go with
//!   deleted tags. An edit that would push the catalog past 10,000 characters is refused.

use std::collections::{BTreeMap, BTreeSet};

use roaring::RoaringBitmap;
use serde::{Deserialize, Serialize};

use crate::backend::NewBookmark;
use crate::catalog::{self, CATALOG_LIMIT, SavedFilter, Setting, Settings, TagEntry, Theme};
use crate::path::{PathError, TagPath, fold, is_reserved, normalize_segment, segment_problem};
use crate::pool::{Ix, NodeId, Pool};
use crate::query::find_all;
use crate::record::{BookmarkId, CollectionId};
use crate::strings::Lang;

/// One operation the owner asks for.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Op {
    /// Copy: add a tag, keep the others (`op.move-copy`).
    AddTag {
        ids: Vec<BookmarkId>,
        tag: TagPath,
    },
    /// Remove one tag; the last one removed sends the bookmark to the Inbox.
    RemoveTag {
        ids: Vec<BookmarkId>,
        tag: TagPath,
    },
    /// Move: replace `from` with `to`, keep the others. From the Inbox (`None`) it is a copy.
    MoveTag {
        ids: Vec<BookmarkId>,
        from: Option<TagPath>,
        to: TagPath,
    },
    /// Subtree mode (`view.subtree-mode`): replace every tag the bookmark has inside `root`'s
    /// subtree with `to`, keep the others.
    MoveWithin {
        ids: Vec<BookmarkId>,
        root: TagPath,
        to: TagPath,
    },
    /// Subtree mode: remove every tag the bookmark has inside `root`'s subtree; with no tag left
    /// it goes to the Inbox.
    RemoveWithin {
        ids: Vec<BookmarkId>,
        root: TagPath,
    },
    /// Create an empty tag, optionally described.
    CreateTag {
        tag: TagPath,
        description: Option<String>,
    },
    /// Set or clear a tag's description.
    Describe {
        tag: TagPath,
        description: Option<String>,
    },
    /// Rename the last segment; the subtree follows.
    Rename {
        tag: TagPath,
        name: String,
    },
    /// Rename a keyword everywhere (`op.rename-keyword`): the plain tag and every segment of that name,
    /// case folded. One undo step.
    RenameKeyword {
        name: String,
        to: String,
    },
    /// Move a tag with its subtree under `parent` (`None`: the top level).
    Reparent {
        tag: TagPath,
        parent: Option<TagPath>,
    },
    /// Link folder (`op.folder-copy`): every bookmark under `tag` also gets the same relative
    /// path under `parent` (`None`: the top level), keeping its tags; empty tags and descriptions
    /// come along, and an existing target path merges (`op.folder-merge`).
    LinkFolder {
        tag: TagPath,
        parent: Option<TagPath>,
    },
    /// Fold `from` and its subtree into `into`.
    Merge {
        from: TagPath,
        into: TagPath,
    },
    /// Delete a tag and its subtree; bookmarks stay (`op.delete-tag`).
    DeleteTag {
        tag: TagPath,
    },
    /// Delete every tag with no bookmark at it or below (`op.cleanup-empty`).
    CleanupEmpty,
    /// Save a query under a name, replacing one of that name (`view.derived`).
    SaveQuery {
        name: String,
        query: SavedFilter,
    },
    RenameQuery {
        from: String,
        to: String,
    },
    DeleteQuery {
        name: String,
    },
    /// Delete bookmarks to the backend's trash (`op.delete-source`).
    DeleteBookmarks {
        ids: Vec<BookmarkId>,
    },
    /// Set a bookmark's own fields (spec §8.5), only those given: one the owner left alone may have
    /// changed on another device (D82). Its tags change through the tag operations.
    EditBookmark {
        id: BookmarkId,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        link: Option<String>,
        #[serde(default)]
        note: Option<String>,
    },
    /// Add a bookmark (spec §8.5): no tags puts it in the Inbox; an empty title lets the backend
    /// parse the page.
    CreateBookmark {
        link: String,
        title: String,
        tags: Vec<TagPath>,
        collection: CollectionId,
    },
    /// Set the account's language (spec §8.10); `None` is 跟瀏覽器.
    SetLang {
        lang: Option<Lang>,
    },
    /// Set the account's theme; `None` is 跟系統.
    SetTheme {
        theme: Option<Theme>,
    },
    /// Undo (`undo`) or redo a finished change (D46): write back the record's state before or
    /// after; refused when anything it touched changed since.
    Restore {
        record: Box<Record>,
        undo: bool,
    },
    /// Several picks acted on at once (D55): planned in order as one batch, one undo step, and
    /// refused whole when any part is. A folder inside another picked folder moves with it.
    Group {
        ops: Vec<Op>,
    },
}

/// What one finished change touched, before and after (D46, spec `2026-12-21-undo.md` §3).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Record {
    pub id: u64,
    /// The change as its finish toast named it.
    pub label: String,
    /// Each bookmark: its tags before and after.
    pub tags: Vec<(BookmarkId, Vec<String>, Vec<String>)>,
    /// Each saved query touched: what it kept before and after.
    #[serde(default)]
    pub queries: Vec<(String, Option<SavedFilter>, Option<SavedFilter>)>,
    /// Each catalog path: its entry before and after.
    pub entries: Vec<(TagPath, Option<TagEntry>, Option<TagEntry>)>,
    /// A bookmark's own fields before and after.
    pub fields: Option<(FieldChange, FieldChange)>,
    /// The subtrees a rename, move with subtree or merge rebased, in order, for bulk renames
    /// back.
    #[serde(default)]
    pub moved: Vec<(TagPath, TagPath)>,
}

impl Record {
    /// Drops a bookmark that no longer exists, which would refuse the whole undo (D97).
    pub fn forget(&mut self, id: BookmarkId) {
        self.tags.retain(|(t, ..)| *t != id);
        self.fields.take_if(|(f, _)| f.id == id);
    }

    /// The record of `edit`, planned from `op` against `pool` before it is written; `None` for
    /// what cannot be undone (deleted or added bookmarks, settings, an undo itself).
    pub fn capture(pool: &Pool, op: &Op, edit: &Edit) -> Option<Record> {
        if matches!(
            op,
            Op::DeleteBookmarks { .. }
                | Op::CreateBookmark { .. }
                | Op::SetLang { .. }
                | Op::SetTheme { .. }
                | Op::Restore { .. }
        ) || edit.is_empty()
        {
            return None;
        }
        let entries = pool.entries();
        let fields = edit.fields.as_ref().and_then(|f| {
            pool.get(f.id).map(|b| {
                let before = FieldChange {
                    id: f.id,
                    title: b.title.clone(),
                    link: b.link.clone(),
                    note: b.note.clone(),
                };
                (before, f.clone())
            })
        });
        Some(Record {
            id: 0,
            label: String::new(),
            tags: edit
                .tags
                .iter()
                .filter_map(|(id, t)| pool.get(*id).map(|b| (*id, b.tags.clone(), t.clone())))
                .collect(),
            entries: edit
                .entries
                .iter()
                .map(|(p, e)| (p.clone(), entries.get(p).cloned(), e.clone()))
                .collect(),
            fields,
            queries: edit
                .queries
                .iter()
                .map(|(n, q)| (n.clone(), pool.queries().get(n).cloned(), q.clone()))
                .collect(),
            moved: crate::backend::rebases(pool, op),
        })
    }
}

/// A bookmark's own fields after an edit (spec §8.5).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct FieldChange {
    pub id: BookmarkId,
    pub title: String,
    pub link: String,
    pub note: String,
}

/// Why a tag path the owner typed is refused, or `None` when the host may send it (spec §8.9):
/// a tag that exists is used as stored; a new one must pass `path.valid`. The same rules as the
/// op's own check, so a refused path never reaches `dispatch`.
pub fn path_refusal(pool: &Pool, text: &str) -> Option<String> {
    let refusal = match TagPath::parse(text) {
        Ok(p) => new_path(pool, &p).err(),
        Err(_) if TagPath::parse_stored(text).is_some_and(|p| pool.find(&p).is_some()) => None,
        Err(e) => Some(bad_path(e, text)),
    };
    refusal.map(|r| r.message())
}

/// A link the client accepts: `http` or `https` with something after the scheme (spec §9: only
/// those links are ever opened).
pub fn check_link(link: &str) -> Result<(), Refusal> {
    let l = link.to_ascii_lowercase();
    let rest = l
        .strip_prefix("https://")
        .or_else(|| l.strip_prefix("http://"));
    match rest {
        Some(r) if !r.is_empty() && !r.contains(char::is_whitespace) => Ok(()),
        _ => Err(Refusal::BadLink {
            link: link.to_string(),
        }),
    }
}

/// What an operation changes. Empty when there is nothing to do.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Edit {
    /// Changed bookmarks with their full new tag strings.
    pub tags: Vec<(BookmarkId, Vec<String>)>,
    pub deleted: Vec<BookmarkId>,
    /// Catalog changes: `Some` sets an entry, `None` clears it.
    pub entries: BTreeMap<TagPath, Option<TagEntry>>,
    /// Saved query changes: `Some` sets one, `None` deletes it.
    #[serde(default)]
    pub queries: BTreeMap<String, Option<SavedFilter>>,
    /// Bookmarks this edit sends to the Inbox.
    pub to_inbox: usize,
    /// Bookmarks this edit takes out of the Inbox (their first path tag).
    pub from_inbox: usize,
    /// Tags removed with a deleted tag (the tag and its subtree).
    pub tags_removed: usize,
    /// A bookmark's own fields, when an edit changes them.
    pub fields: Option<FieldChange>,
    /// A bookmark to add; it enters the pool when the backend returns it with its id.
    pub created: Option<NewBookmark>,
    /// A setting of the account, written to the Tag catalog.
    pub setting: Option<Setting>,
}

impl Edit {
    pub fn is_empty(&self) -> bool {
        self.tags.is_empty()
            && self.deleted.is_empty()
            && self.entries.is_empty()
            && self.queries.is_empty()
            && self.fields.is_none()
            && self.created.is_none()
            && self.setting.is_none()
    }
}

/// Why an operation is refused. The core owns the message (spec §3.1).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "refusal", rename_all = "snake_case")]
pub enum Refusal {
    BadPath {
        error: PathErrorKind,
        /// The segment at fault, or the whole path for an empty segment or a bad escape.
        segment: String,
    },
    NoBookmarks,
    NothingEmpty,
    /// A saved query needs a name.
    NoName,
    /// A query that is empty or cannot be read cannot be saved.
    BadQuery,
    NoSuchQuery {
        name: String,
    },
    QueryExists {
        name: String,
    },
    NoSuchBookmark {
        id: BookmarkId,
    },
    NoSuchTag {
        tag: String,
    },
    TagExists {
        tag: String,
    },
    NotTagged {
        tag: String,
        did_you_mean: Vec<String>,
    },
    /// A plain tag has no place in the tree, which this operation needs.
    NoPlace {
        tag: String,
    },
    /// A plain tag and a path tag do not merge.
    OtherKind {
        from: String,
        into: String,
    },
    IntoItself {
        from: String,
        into: String,
    },
    CatalogFull {
        len: usize,
    },
    BadLink {
        link: String,
    },
    /// An undo or redo whose bookmarks or tags changed since (D46, decision 1a).
    Changed {
        undo: bool,
        count: usize,
        /// The first few bookmark titles or tag paths.
        names: Vec<String>,
    },
}

/// [`PathError`] as it crosses the boundary.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PathErrorKind {
    Empty,
    EmptySegment,
    BadEscape,
    Reserved,
    Unrooted,
    Control,
    Sign,
    Wildcard,
}

fn bad_path(e: PathError, segment: &str) -> Refusal {
    let error = match e {
        PathError::Empty => PathErrorKind::Empty,
        PathError::EmptySegment => PathErrorKind::EmptySegment,
        PathError::BadEscape => PathErrorKind::BadEscape,
        PathError::Reserved => PathErrorKind::Reserved,
        PathError::Unrooted => PathErrorKind::Unrooted,
        PathError::Control => PathErrorKind::Control,
        PathError::Sign => PathErrorKind::Sign,
        PathError::Wildcard => PathErrorKind::Wildcard,
    };
    Refusal::BadPath {
        error,
        segment: segment.to_string(),
    }
}

impl Refusal {
    /// The message shown to the owner (zh-TW).
    pub fn message(&self) -> String {
        crate::strings::refusal(self)
    }
}

/// The path an op writes for a name the owner supplies (spec §8.9, `path.valid`): a tag that
/// exists, or the longest existing prefix of it, is kept as stored; every segment after it is
/// normalized (NFC, trimmed) and checked.
fn new_path(pool: &Pool, p: &TagPath) -> Result<TagPath, Refusal> {
    if p.is_empty() {
        return Err(bad_path(PathError::Empty, ""));
    }
    let kept = (0..=p.len())
        .rev()
        .find(|&k| k == 0 || pool.find(&p.prefix(k)).is_some())
        .unwrap_or(0);
    let mut out = p.prefix(kept);
    for s in &p.segments()[kept..] {
        let n = normalize_segment(s);
        if let Some(e) = segment_problem(&n) {
            let shown = if e == PathError::EmptySegment {
                p.format()
            } else {
                n
            };
            return Err(bad_path(e, &shown));
        }
        out.push(n);
    }
    if kept == 0 && is_reserved(&out.segments()[0]) {
        return Err(bad_path(PathError::Reserved, &out.segments()[0]));
    }
    Ok(out)
}

/// `tag` at the top level; a reserved name, legal further down, is refused there.
fn top(tag: &TagPath) -> Result<TagPath, Refusal> {
    match tag.last() {
        n if is_reserved(n) => Err(bad_path(PathError::Reserved, n)),
        n => Ok(TagPath::from_trusted(vec![n.to_string()])),
    }
}

/// A place in the tree: what a move goes from and to.
fn place(p: &TagPath) -> Result<(), Refusal> {
    match p.placed() {
        true => Ok(()),
        false => Err(Refusal::NoPlace { tag: p.format() }),
    }
}

fn node(pool: &Pool, p: &TagPath) -> Result<NodeId, Refusal> {
    pool.find(p)
        .ok_or_else(|| Refusal::NoSuchTag { tag: p.format() })
}

fn bookmarks(pool: &Pool, ids: &[BookmarkId]) -> Result<Vec<Ix>, Refusal> {
    if ids.is_empty() {
        return Err(Refusal::NoBookmarks);
    }
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    for &id in ids {
        let ix = pool.ix_of(id).ok_or(Refusal::NoSuchBookmark { id })?;
        if seen.insert(ix) {
            out.push(ix);
        }
    }
    Ok(out)
}

/// The bookmark carries exactly this tag; a miss names case variants it carries.
fn carried(pool: &Pool, ix: Ix, p: &TagPath) -> Result<(), Refusal> {
    let mine = pool.tags_of(ix);
    if pool.find(p).is_some_and(|n| mine.contains(&n)) {
        return Ok(());
    }
    let named = if p.placed() {
        find_all(pool, p.segments())
    } else {
        let key = pool.names().key_of_folded(&fold(p.last()));
        let nodes = key.into_iter().flat_map(|k| pool.key_nodes(k));
        nodes.filter(|&n| pool.is_plain(n)).collect()
    };
    let did_you_mean = named
        .into_iter()
        .filter(|n| mine.contains(n))
        .map(|n| pool.path(n).format())
        .collect();
    Err(Refusal::NotTagged {
        tag: p.format(),
        did_you_mean,
    })
}

/// The bookmark has a tag inside `root`'s subtree (`root` itself or below).
fn within(pool: &Pool, ix: Ix, root: &TagPath) -> Result<(), Refusal> {
    let n = node(pool, root)?;
    if pool.sub(n).contains(ix) {
        Ok(())
    } else {
        Err(Refusal::NotTagged {
            tag: root.format(),
            did_you_mean: Vec::new(),
        })
    }
}

/// The tags inside `root`'s subtree that a bookmark carries, as paths: what a subtree-mode edit
/// at `root` acts on, and what its confirmation counts (`view.subtree-mode`).
pub fn tags_within(pool: &Pool, ix: Ix, root: &TagPath) -> Vec<TagPath> {
    pool.tags_of(ix)
        .iter()
        .map(|&n| pool.path(n))
        .filter(|p| p.starts_with(root))
        .collect()
}

/// A subtree-mode edit empties tags inside `root`'s subtree; like files leaving folders, the
/// tags stay (`pool.empty-tags`).
fn keep_subtree(pool: &Pool, d: &mut Draft, root: &TagPath) {
    d.keep.extend(
        pool.live_nodes()
            .map(|n| pool.path(n))
            .filter(|p| p.starts_with(root)),
    );
    d.keep.extend(ancestors(root));
}

fn maps_to(s: &str, p: &TagPath) -> bool {
    TagPath::parse_stored(s).is_some_and(|q| &q == p)
}

fn under(s: &str, p: &TagPath) -> bool {
    TagPath::parse_stored(s).is_some_and(|q| q.starts_with(p))
}

fn dedupe(v: Vec<String>) -> Vec<String> {
    let mut seen = BTreeSet::new();
    v.into_iter().filter(|s| seen.insert(s.clone())).collect()
}

fn ancestors(p: &TagPath) -> Vec<TagPath> {
    let mut out = Vec::new();
    let mut q = p.parent();
    while let Some(x) = q {
        q = x.parent();
        out.push(x);
    }
    out
}

/// Where Link folder puts `tag`: under `parent`, or at the top level.
pub fn link_target(tag: &TagPath, parent: Option<&TagPath>) -> TagPath {
    match parent {
        Some(p) => p.child(tag.last()),
        None => TagPath::from_trusted(vec![tag.last().to_string()]),
    }
}

struct Draft<'a> {
    pool: &'a Pool,
    tags: BTreeMap<Ix, Vec<String>>,
    deleted: BTreeSet<Ix>,
    before: BTreeMap<TagPath, TagEntry>,
    after: BTreeMap<TagPath, TagEntry>,
    /// Existing tags the edit may empty without meaning to remove them.
    keep: Vec<TagPath>,
    tags_removed: usize,
    queries: BTreeMap<String, Option<SavedFilter>>,
}

impl<'a> Draft<'a> {
    fn new(pool: &'a Pool) -> Self {
        let before = pool.entries();
        Draft {
            pool,
            tags: BTreeMap::new(),
            deleted: BTreeSet::new(),
            after: before.clone(),
            before,
            keep: Vec::new(),
            tags_removed: 0,
            queries: BTreeMap::new(),
        }
    }

    fn current(&self, ix: Ix) -> &[String] {
        match self.tags.get(&ix) {
            Some(v) => v,
            None => &self.pool.record(ix).expect("live bookmark").tags,
        }
    }

    fn set(&mut self, ix: Ix, v: Vec<String>) {
        if v.as_slice() != self.pool.record(ix).expect("live bookmark").tags.as_slice() {
            self.tags.insert(ix, v);
        } else {
            self.tags.remove(&ix);
        }
    }

    /// Every path under `from` becomes the same path under `to`, in bookmarks and entries.
    fn move_subtree(&mut self, from: &TagPath, to: &TagPath) -> Result<(), Refusal> {
        let n = node(self.pool, from)?;
        for ix in self.pool.sub(n).iter() {
            let v: Vec<String> = self
                .current(ix)
                .iter()
                .map(|s| match TagPath::parse_stored(s) {
                    Some(q) if q.starts_with(from) => q.rebase(from, to).format(),
                    _ => s.clone(),
                })
                .collect();
            self.set(ix, dedupe(v));
        }
        let moved: Vec<(TagPath, TagEntry)> = self
            .before
            .iter()
            .filter(|(p, _)| p.starts_with(from))
            .map(|(p, e)| (p.rebase(from, to), e.clone()))
            .collect();
        self.after.retain(|p, _| !p.starts_with(from));
        for (p, e) in moved {
            let slot = self.after.entry(p).or_default();
            if slot.description.is_none() {
                slot.description = e.description;
            }
        }
        self.keep.extend(ancestors(from));
        Ok(())
    }

    /// Every path under `from` is also given as the same path under `to`; the source keeps its
    /// tags. Entries are copied, a target's own description wins (`op.folder-copy`).
    fn link_subtree(&mut self, from: &TagPath, to: &TagPath) -> Result<(), Refusal> {
        let n = node(self.pool, from)?;
        for ix in self.pool.sub(n).iter() {
            let cur = self.current(ix).to_vec();
            let mut v = cur.clone();
            for s in &cur {
                if let Some(q) = TagPath::parse_stored(s).filter(|q| q.starts_with(from)) {
                    let r = q.rebase(from, to);
                    if !v.iter().any(|t| maps_to(t, &r)) {
                        v.push(r.format());
                    }
                }
            }
            self.set(ix, v);
        }
        let copied: Vec<(TagPath, TagEntry)> = self
            .before
            .iter()
            .filter(|(p, _)| p.starts_with(from))
            .map(|(p, e)| (p.rebase(from, to), e.clone()))
            .collect();
        for (p, e) in copied {
            match self.after.get_mut(&p) {
                Some(slot) if slot.description.is_none() => slot.description = e.description,
                Some(_) => {}
                None => {
                    self.after.insert(p, e);
                }
            }
        }
        Ok(())
    }

    fn survives(&self, p: &TagPath, edited: &RoaringBitmap) -> bool {
        let Some(n) = self.pool.find(p) else {
            return true;
        };
        !(self.pool.sub(n) - edited).is_empty()
            || self.tags.values().flatten().any(|s| under(s, p))
            || self.after.keys().any(|q| q.starts_with(p))
    }

    fn finish(mut self) -> Result<Edit, Refusal> {
        let edited: RoaringBitmap = self
            .tags
            .keys()
            .chain(self.deleted.iter())
            .copied()
            .collect();
        let mut keep = std::mem::take(&mut self.keep);
        keep.sort_by_key(|p| std::cmp::Reverse(p.len()));
        keep.dedup();
        for p in keep {
            if !self.survives(&p, &edited) {
                self.after.insert(p, TagEntry::default());
            }
        }
        let mut entries = BTreeMap::new();
        for (p, e) in &self.after {
            if self.before.get(p) != Some(e) {
                entries.insert(p.clone(), Some(e.clone()));
            }
        }
        for p in self.before.keys() {
            if !self.after.contains_key(p) {
                entries.insert(p.clone(), None);
            }
        }
        let pool = self.pool;
        self.queries
            .retain(|n, q| pool.queries().get(n) != q.as_ref());
        if !entries.is_empty() || !self.queries.is_empty() {
            let mut queries = pool.queries().clone();
            for (n, q) in &self.queries {
                match q {
                    Some(q) => queries.insert(n.clone(), q.clone()),
                    None => queries.remove(n),
                };
            }
            let note = catalog::serialize(&self.after, &Settings::default(), &queries);
            let len = catalog::note_len(&note);
            if len > CATALOG_LIMIT {
                return Err(Refusal::CatalogFull { len });
            }
        }
        let to_inbox = self
            .tags
            .iter()
            .filter(|(ix, v)| {
                !pool.tags_of(**ix).is_empty()
                    && v.iter().all(|s| TagPath::parse_stored(s).is_none())
            })
            .count();
        let from_inbox = self
            .tags
            .iter()
            .filter(|(ix, v)| {
                pool.tags_of(**ix).is_empty()
                    && v.iter().any(|s| TagPath::parse_stored(s).is_some())
            })
            .count();
        let id = |ix: Ix| pool.record(ix).expect("live bookmark").id;
        Ok(Edit {
            tags: self.tags.into_iter().map(|(ix, v)| (id(ix), v)).collect(),
            deleted: self.deleted.into_iter().map(id).collect(),
            entries,
            queries: self.queries,
            to_inbox,
            from_inbox,
            tags_removed: self.tags_removed,
            setting: None,
            fields: None,
            created: None,
        })
    }
}

fn clean_description(d: &Option<String>) -> Option<String> {
    d.as_ref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// The tags with no bookmark at them or below, in path order.
pub fn empty_tags(pool: &Pool) -> Vec<TagPath> {
    let mut out: Vec<TagPath> = pool
        .live_nodes()
        .filter(|&n| pool.sub(n).is_empty())
        .map(|n| pool.path(n))
        .collect();
    out.sort();
    out
}

fn query_name(name: &str) -> Result<String, Refusal> {
    let n = normalize_segment(name);
    if n.is_empty() {
        Err(Refusal::NoName)
    } else {
        Ok(n)
    }
}

fn saved_query(pool: &Pool, name: &str) -> Result<SavedFilter, Refusal> {
    let kept = pool.queries().get(name).cloned();
    kept.ok_or_else(|| Refusal::NoSuchQuery { name: name.into() })
}

/// Checks an operation and returns the edit it makes, or why it is refused.
pub fn plan(pool: &Pool, op: &Op) -> Result<Edit, Refusal> {
    if let Op::Group { ops } = op {
        return plan_group(pool, ops);
    }
    let mut d = Draft::new(pool);
    let mut fields = None;
    let mut created = None;
    let mut setting = None;
    match op {
        Op::AddTag { ids, tag } => {
            let tag = new_path(pool, tag)?;
            for ix in bookmarks(pool, ids)? {
                let cur = d.current(ix);
                if !cur.iter().any(|s| maps_to(s, &tag)) {
                    let mut v = cur.to_vec();
                    v.push(tag.format());
                    d.set(ix, v);
                }
            }
        }
        Op::RemoveTag { ids, tag } => {
            for ix in bookmarks(pool, ids)? {
                carried(pool, ix, tag)?;
                let v = d
                    .current(ix)
                    .iter()
                    .filter(|s| !maps_to(s, tag))
                    .cloned()
                    .collect();
                d.set(ix, v);
            }
            d.keep.push(tag.clone());
            d.keep.extend(ancestors(tag));
        }
        Op::MoveTag { ids, from, to } => {
            let to = new_path(pool, to)?;
            place(&to)?;
            let ixs = bookmarks(pool, ids)?;
            if let Some(from) = from {
                place(from)?;
                for &ix in &ixs {
                    carried(pool, ix, from)?;
                }
                if from == &to {
                    return Ok(Edit::default());
                }
                for ix in ixs {
                    let cur = d.current(ix);
                    let has_to = cur.iter().any(|s| maps_to(s, &to));
                    let mut v = Vec::new();
                    let mut placed = has_to;
                    for s in cur {
                        if maps_to(s, from) {
                            if !placed {
                                v.push(to.format());
                                placed = true;
                            }
                        } else {
                            v.push(s.clone());
                        }
                    }
                    d.set(ix, v);
                }
                d.keep.push(from.clone());
                d.keep.extend(ancestors(from));
            } else {
                return plan(
                    pool,
                    &Op::AddTag {
                        ids: ids.clone(),
                        tag: to,
                    },
                );
            }
        }
        Op::MoveWithin { ids, root, to } => {
            let to = new_path(pool, to)?;
            place(&to)?;
            let ixs = bookmarks(pool, ids)?;
            for &ix in &ixs {
                within(pool, ix, root)?;
            }
            for ix in ixs {
                let cur = d.current(ix);
                let mut placed = cur.iter().any(|s| maps_to(s, &to));
                let mut v = Vec::new();
                for s in cur {
                    if under(s, root) && !maps_to(s, &to) {
                        if !placed {
                            v.push(to.format());
                            placed = true;
                        }
                    } else {
                        v.push(s.clone());
                    }
                }
                d.set(ix, v);
            }
            keep_subtree(pool, &mut d, root);
        }
        Op::RemoveWithin { ids, root } => {
            for ix in bookmarks(pool, ids)? {
                within(pool, ix, root)?;
                let v = d
                    .current(ix)
                    .iter()
                    .filter(|s| !under(s, root))
                    .cloned()
                    .collect();
                d.set(ix, v);
            }
            keep_subtree(pool, &mut d, root);
        }
        Op::CreateTag { tag, description } => {
            let tag = new_path(pool, tag)?;
            if pool.find(&tag).is_some() {
                return Err(Refusal::TagExists { tag: tag.format() });
            }
            d.after.insert(
                tag,
                TagEntry {
                    description: clean_description(description),
                },
            );
        }
        Op::Describe { tag, description } => {
            let n = node(pool, tag)?;
            let description = clean_description(description);
            if description.is_none() && !pool.sub(n).is_empty() {
                d.after.remove(tag);
            } else {
                d.after.insert(tag.clone(), TagEntry { description });
            }
        }
        Op::Rename { tag, name } => {
            node(pool, tag)?;
            let to = new_path(pool, &tag.renamed(name))?;
            if &to != tag {
                d.move_subtree(tag, &to)?;
            }
        }
        Op::RenameKeyword { name, to } => {
            let to = normalize_segment(to);
            if let Some(e) = segment_problem(&to) {
                return Err(bad_path(e, &to));
            }
            if is_reserved(&to) {
                return Err(bad_path(PathError::Reserved, &to));
            }
            let key = pool.names().key_of_folded(&fold(name));
            let members = key
                .and_then(|k| pool.keyword(k))
                .ok_or_else(|| Refusal::NoSuchTag { tag: name.clone() })?;
            for ix in members {
                let v = d
                    .current(ix)
                    .iter()
                    .map(|s| match TagPath::parse_stored(s) {
                        Some(p) if p.rename_all(name, &to) != p => p.rename_all(name, &to).format(),
                        _ => s.clone(),
                    });
                let v = v.collect();
                d.set(ix, dedupe(v));
            }
            // An entry already at the new name keeps its own description.
            let (stay, moved): (Vec<_>, Vec<_>) = std::mem::take(&mut d.after)
                .into_iter()
                .partition(|(p, _)| &p.rename_all(name, &to) == p);
            d.after.extend(stay);
            for (p, e) in moved {
                let slot = d.after.entry(p.rename_all(name, &to)).or_default();
                if slot.description.is_none() {
                    slot.description = e.description;
                }
            }
        }
        Op::Reparent { tag, parent } => {
            node(pool, tag)?;
            place(tag)?;
            let to = match parent {
                Some(p) => {
                    node(pool, p)?;
                    place(p)?;
                    if p.starts_with(tag) {
                        return Err(Refusal::IntoItself {
                            from: tag.format(),
                            into: p.format(),
                        });
                    }
                    p.child(tag.last())
                }
                None => top(tag)?,
            };
            if &to != tag {
                d.move_subtree(tag, &to)?;
            }
        }
        Op::LinkFolder { tag, parent } => {
            node(pool, tag)?;
            place(tag)?;
            if let Some(p) = parent {
                node(pool, p)?;
                place(p)?;
                if p.starts_with(tag) {
                    return Err(Refusal::IntoItself {
                        from: tag.format(),
                        into: p.format(),
                    });
                }
            }
            if parent.is_none() {
                top(tag)?;
            }
            let to = link_target(tag, parent.as_ref());
            if &to == tag {
                return Ok(Edit::default());
            }
            d.link_subtree(tag, &to)?;
        }
        Op::Merge { from, into } => {
            node(pool, from)?;
            node(pool, into)?;
            if from.placed() != into.placed() {
                return Err(Refusal::OtherKind {
                    from: from.format(),
                    into: into.format(),
                });
            }
            if into.starts_with(from) {
                return Err(Refusal::IntoItself {
                    from: from.format(),
                    into: into.format(),
                });
            }
            d.move_subtree(from, into)?;
        }
        Op::DeleteTag { tag } => {
            let n = node(pool, tag)?;
            d.tags_removed = pool.live_nodes_under(n);
            for ix in pool.sub(n).iter() {
                let v = d
                    .current(ix)
                    .iter()
                    .filter(|s| !under(s, tag))
                    .cloned()
                    .collect();
                d.set(ix, v);
            }
            d.after.retain(|p, _| !p.starts_with(tag));
            d.keep.extend(ancestors(tag));
        }
        Op::CleanupEmpty => {
            let empty = empty_tags(pool);
            if empty.is_empty() {
                return Err(Refusal::NothingEmpty);
            }
            d.tags_removed = empty.len();
            let empty: BTreeSet<TagPath> = empty.into_iter().collect();
            d.after.retain(|p, _| !empty.contains(p));
        }
        Op::SaveQuery { name, query } => {
            let name = query_name(name)?;
            let (q, text) = (query.q.trim(), query.text.trim());
            if q.is_empty() && text.is_empty() || crate::query::query(pool, q).is_err() {
                return Err(Refusal::BadQuery);
            }
            let kept = SavedFilter {
                q: q.to_string(),
                place: query.place.clone(),
                text: text.to_string(),
                exact: query.exact && !text.is_empty(),
            };
            d.queries.insert(name, Some(kept));
        }
        Op::RenameQuery { from, to } => {
            let kept = saved_query(pool, from)?;
            let to = query_name(to)?;
            if &to != from {
                if pool.queries().contains_key(&to) {
                    return Err(Refusal::QueryExists { name: to });
                }
                d.queries.insert(from.clone(), None);
                d.queries.insert(to, Some(kept));
            }
        }
        Op::DeleteQuery { name } => {
            saved_query(pool, name)?;
            d.queries.insert(name.clone(), None);
        }
        Op::DeleteBookmarks { ids } => {
            for ix in bookmarks(pool, ids)? {
                d.deleted.insert(ix);
                for &n in pool.tags_of(ix) {
                    let p = pool.path(n);
                    d.keep.extend(ancestors(&p));
                    d.keep.push(p);
                }
            }
        }
        Op::EditBookmark {
            id,
            title,
            link,
            note,
        } => {
            let b = pool.get(*id).ok_or(Refusal::NoSuchBookmark { id: *id })?;
            if let Some(link) = link {
                check_link(link.trim())?;
            }
            let set = |new: &Option<String>, old: &String| {
                new.as_ref().map_or(old.clone(), |n| n.trim().into())
            };
            let change = FieldChange {
                id: *id,
                title: set(title, &b.title),
                link: set(link, &b.link),
                note: note.clone().unwrap_or_else(|| b.note.clone()),
            };
            if b.title != change.title || b.link != change.link || b.note != change.note {
                fields = Some(change);
            }
        }
        Op::CreateBookmark {
            link,
            title,
            tags,
            collection,
        } => {
            let link = link.trim();
            check_link(link)?;
            let mut strings: Vec<String> = Vec::new();
            for t in tags {
                let s = new_path(pool, t)?.format();
                if !strings.iter().any(|x| fold(x) == fold(&s)) {
                    strings.push(s);
                }
            }
            created = Some(NewBookmark {
                link: link.into(),
                title: title.trim().into(),
                tags: strings,
                collection: *collection,
                ..NewBookmark::default()
            });
        }
        Op::SetLang { lang } => setting = Some(Setting::Lang(*lang)),
        Op::SetTheme { theme } => setting = Some(Setting::Theme(*theme)),
        Op::Group { .. } => unreachable!("planned by plan_group"),
        Op::Restore { record, undo } => {
            // The three-way check (§5): at the state the change left, write the other one; at
            // the target already, nothing; anything else changed since.
            fn pick<T>(undo: bool, before: T, after: T) -> (T, T) {
                if undo {
                    (after, before)
                } else {
                    (before, after)
                }
            }
            let mut changed: Vec<String> = Vec::new();
            let mut gone = 0;
            // Bulk calls may leave tags in another order.
            let same = |a: &[String], b: &[String]| {
                a.iter().collect::<BTreeSet<_>>() == b.iter().collect::<BTreeSet<_>>()
            };
            for (id, before, after) in &record.tags {
                let (from, to) = pick(*undo, before, after);
                match pool
                    .ix_of(*id)
                    .and_then(|ix| pool.record(ix).map(|b| (ix, b)))
                {
                    Some((ix, b)) if same(&b.tags, from) => d.set(ix, to.clone()),
                    Some((_, b)) if same(&b.tags, to) => {}
                    Some((_, b)) => changed.push(b.title.clone()),
                    None => gone += 1,
                }
            }
            for (p, before, after) in &record.entries {
                let (from, to) = pick(*undo, before, after);
                let cur = d.before.get(p);
                if cur == from.as_ref() {
                    match to {
                        Some(e) => d.after.insert(p.clone(), e.clone()),
                        None => d.after.remove(p),
                    };
                } else if cur != to.as_ref() {
                    changed.push(p.format());
                }
            }
            for (name, before, after) in &record.queries {
                let (from, to) = pick(*undo, before, after);
                let cur = pool.queries().get(name);
                if cur == from.as_ref() {
                    d.queries.insert(name.clone(), to.clone());
                } else if cur != to.as_ref() {
                    changed.push(name.clone());
                }
            }
            if let Some((before, after)) = &record.fields {
                let (from, to) = pick(*undo, before, after);
                let same = |b: &crate::record::Bookmark, f: &FieldChange| {
                    b.title == f.title && b.link == f.link && b.note == f.note
                };
                match pool.get(from.id) {
                    Some(b) if same(b, from) => fields = Some(to.clone()),
                    Some(b) if same(b, to) => {}
                    Some(b) => changed.push(b.title.clone()),
                    None => gone += 1,
                }
            }
            if !changed.is_empty() || gone > 0 {
                let count = changed.len() + gone;
                changed.truncate(3);
                return Err(Refusal::Changed {
                    undo: *undo,
                    count,
                    names: changed,
                });
            }
        }
    }
    let mut edit = d.finish()?;
    edit.fields = fields;
    edit.created = created;
    edit.setting = setting;
    Ok(edit)
}

/// The folder a picked folder row's op acts on (D55).
fn group_folder(op: &Op) -> Option<&TagPath> {
    match op {
        Op::Reparent { tag, .. } | Op::LinkFolder { tag, .. } | Op::DeleteTag { tag } => Some(tag),
        _ => None,
    }
}

/// The parts of a group that act, without a folder inside another picked folder (D55).
pub fn group_parts(ops: &[Op]) -> Vec<&Op> {
    let folders: Vec<&TagPath> = ops.iter().filter_map(group_folder).collect();
    ops.iter()
        .filter(|o| {
            group_folder(o).is_none_or(|t| !folders.iter().any(|f| f != &t && t.starts_with(f)))
        })
        .collect()
}

/// Plans each part against the pool the parts before it leave, and merges their edits (D55).
fn plan_group(pool: &Pool, ops: &[Op]) -> Result<Edit, Refusal> {
    let mut scratch = pool.clone();
    let mut out = Edit::default();
    for op in group_parts(ops) {
        let e = plan(&scratch, op)?;
        apply(&mut scratch, &e);
        for (id, t) in &e.tags {
            match out.tags.iter_mut().find(|(i, _)| i == id) {
                Some(slot) => slot.1 = t.clone(),
                None => out.tags.push((*id, t.clone())),
            }
        }
        out.entries.extend(e.entries.clone());
        out.deleted.extend(e.deleted.iter().copied());
        out.to_inbox += e.to_inbox;
        out.from_inbox += e.from_inbox;
        out.tags_removed += e.tags_removed;
    }
    out.tags
        .retain(|(id, t)| pool.get(*id).is_none_or(|b| &b.tags != t));
    let entries = pool.entries();
    out.entries.retain(|p, e| entries.get(p) != e.as_ref());
    Ok(out)
}

/// Applies a planned edit in full.
pub fn apply(pool: &mut Pool, edit: &Edit) {
    for (name, q) in &edit.queries {
        pool.set_query(name, q.clone());
    }
    for (p, e) in &edit.entries {
        if let Some(e) = e {
            pool.set_entry(p, Some(e.clone()));
        }
    }
    for (id, tags) in &edit.tags {
        if let Some(r) = pool.get(*id) {
            let mut r = r.clone();
            r.tags = tags.clone();
            pool.upsert(r);
        }
    }
    if let Some(f) = &edit.fields
        && let Some(r) = pool.get(f.id)
    {
        let mut r = r.clone();
        (r.title, r.link, r.note) = (f.title.clone(), f.link.clone(), f.note.clone());
        pool.upsert(r);
    }
    for id in &edit.deleted {
        pool.remove(*id);
    }
    for (p, e) in &edit.entries {
        if e.is_none() {
            pool.set_entry(p, None);
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::pool::tests::{bm, p, synthetic};
    use crate::query::{brute::Brute, query};
    use proptest::prelude::*;

    fn run(pool: &mut Pool, op: Op) -> Result<Edit, Refusal> {
        let e = plan(pool, &op)?;
        apply(pool, &e);
        pool.verify().unwrap();
        Ok(e)
    }

    fn tags(pool: &Pool, id: i64) -> Vec<String> {
        pool.get(id).unwrap().tags.clone()
    }

    #[test]
    fn cleanup_empty_removes_only_empty_tags() {
        let described = |d: &str| TagEntry {
            description: Some(d.into()),
        };
        let mut pool = Pool::load(
            [bm(1, &["/a/b"])],
            [
                (p("/a"), described("kept")),
                (p("/a/gone"), TagEntry::default()),
                (p("/x/y/z"), described("d")),
            ],
        );
        assert_eq!(
            empty_tags(&pool),
            [p("/a/gone"), p("/x"), p("/x/y"), p("/x/y/z")]
        );
        let e = run(&mut pool, Op::CleanupEmpty).unwrap();
        assert_eq!(e.tags_removed, 4);
        assert!(e.tags.is_empty());
        assert_eq!(pool.entries(), [(p("/a"), described("kept"))].into());
        assert!(pool.find(&p("/x")).is_none() && pool.find(&p("/a/b")).is_some());
        assert_eq!(run(&mut pool, Op::CleanupEmpty), Err(Refusal::NothingEmpty));
    }

    #[test]
    fn edit_bookmark_sets_fields_only() {
        let mut pool = Pool::load([bm(1, &["/a/b"])], []);
        let op = |title: &str, link: &str| Op::EditBookmark {
            id: 1,
            title: Some(title.into()),
            link: Some(link.into()),
            note: Some("n".into()),
        };
        let e = run(&mut pool, op("T", " https://x.test/a ")).unwrap();
        assert!(e.tags.is_empty() && e.entries.is_empty());
        let b = pool.get(1).unwrap();
        assert_eq!(
            (b.title.as_str(), b.link.as_str(), b.note.as_str()),
            ("T", "https://x.test/a", "n")
        );
        assert_eq!(b.tags, ["/a/b"]);
        assert!(
            plan(&pool, &op("T", "https://x.test/a"))
                .unwrap()
                .is_empty()
        );
        for bad in [
            "",
            "/ftp://x",
            "javascript:alert(1)",
            "https://",
            "http://a b",
        ] {
            assert!(
                matches!(plan(&pool, &op("T", bad)), Err(Refusal::BadLink { .. })),
                "{bad}"
            );
        }
        assert!(matches!(
            plan(
                &pool,
                &Op::EditBookmark {
                    id: 9,
                    title: Some("".into()),
                    link: Some("https://x".into()),
                    note: None
                }
            ),
            Err(Refusal::NoSuchBookmark { id: 9 })
        ));
    }

    #[test]
    fn move_keeps_other_tags_and_strings() {
        let mut pool = Pool::load([bm(1, &["/a//b", "/x", "/keep\\me"]), bm(2, &["/a/b"])], []);
        run(
            &mut pool,
            Op::MoveTag {
                ids: vec![1],
                from: Some(p("/a/b")),
                to: p("/c"),
            },
        )
        .unwrap();
        assert_eq!(
            tags(&pool, 1),
            ["/c", "/x", "/keep\\me"],
            "untouched strings stay as stored"
        );
        let e = run(
            &mut pool,
            Op::MoveTag {
                ids: vec![2],
                from: Some(p("/a/b")),
                to: p("/x"),
            },
        )
        .unwrap();
        assert_eq!(
            e.entries,
            BTreeMap::from([(p("/a/b"), Some(TagEntry::default()))]),
            "emptied tag kept"
        );
        assert!(pool.find(&p("/a/b")).is_some());
        run(
            &mut pool,
            Op::MoveTag {
                ids: vec![1],
                from: Some(p("/c")),
                to: p("/x"),
            },
        )
        .unwrap();
        assert_eq!(
            tags(&pool, 1),
            ["/x", "/keep\\me"],
            "moving onto a carried tag drops the source"
        );
    }

    #[test]
    fn refusals_change_nothing() {
        let mut pool = Pool::load([bm(1, &["/x/Tools"]), bm(2, &[])], []);
        let before = pool.entries();
        let r = run(
            &mut pool,
            Op::RemoveTag {
                ids: vec![1],
                tag: p("/x/tools"),
            },
        )
        .unwrap_err();
        assert_eq!(
            r,
            Refusal::NotTagged {
                tag: "/x/tools".into(),
                did_you_mean: vec!["/x/Tools".into()]
            }
        );
        assert!(r.message().contains("/x/Tools"));
        let ws = TagPath::parse_stored("/a/ ").unwrap();
        let r = plan(
            &pool,
            &Op::AddTag {
                ids: vec![2],
                tag: ws,
            },
        )
        .unwrap_err();
        assert_eq!(
            r,
            Refusal::BadPath {
                error: PathErrorKind::EmptySegment,
                segment: "/a/ ".into()
            }
        );
        let bad = serde_json::from_str::<Op>(r#"{"op":"add_tag","ids":[2],"tag":"(untagged)"}"#);
        assert!(bad.is_err(), "reserved name refused at the boundary");
        let r = plan(
            &pool,
            &Op::AddTag {
                ids: vec![],
                tag: p("/z"),
            },
        )
        .unwrap_err();
        assert_eq!(r, Refusal::NoBookmarks);
        let r = plan(
            &pool,
            &Op::AddTag {
                ids: vec![2, 9],
                tag: p("/z"),
            },
        )
        .unwrap_err();
        assert_eq!(r, Refusal::NoSuchBookmark { id: 9 });
        assert!(
            pool.find(&p("/z")).is_none(),
            "a refused copy leaves no half edit"
        );
        let r = plan(
            &pool,
            &Op::MoveTag {
                ids: vec![2],
                from: Some(p("/nope")),
                to: p("/r"),
            },
        );
        assert!(matches!(r, Err(Refusal::NotTagged { .. })));
        assert!(matches!(
            plan(
                &pool,
                &Op::CreateTag {
                    tag: p("/x"),
                    description: None
                }
            ),
            Err(Refusal::TagExists { .. })
        ));
        assert_eq!(pool.entries(), before);
        pool.verify().unwrap();
    }

    #[test]
    fn link_folder_keeps_the_shape() {
        let entries = |pool: &Pool| pool.entries();
        let mut pool = Pool::load(
            [
                bm(1, &["/dev/rust"]),
                bm(2, &["/dev/rust/wasm", "/read"]),
                bm(3, &["/dev/web", "/dev/rust/async"]),
                bm(4, &["/box/rust/old"]),
            ],
            [
                (
                    p("/dev/rust/async"),
                    TagEntry {
                        description: Some("async".into()),
                    },
                ),
                (p("/dev/rust/empty"), TagEntry { description: None }),
                (
                    p("/box/rust/old"),
                    TagEntry {
                        description: Some("kept".into()),
                    },
                ),
                (
                    p("/dev/rust/old"),
                    TagEntry {
                        description: Some("loses".into()),
                    },
                ),
            ],
        );
        let source: Vec<Vec<String>> = (1..=3).map(|i| tags(&pool, i)).collect();
        run(
            &mut pool,
            Op::LinkFolder {
                tag: p("/dev/rust"),
                parent: Some(p("/box")),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/dev/rust", "/box/rust"]);
        assert_eq!(
            tags(&pool, 2),
            ["/dev/rust/wasm", "/read", "/box/rust/wasm"]
        );
        assert_eq!(
            tags(&pool, 3),
            ["/dev/web", "/dev/rust/async", "/box/rust/async"]
        );
        assert_eq!(
            tags(&pool, 4),
            ["/box/rust/old"],
            "outside the source: untouched"
        );
        for (i, t) in source.iter().enumerate() {
            assert!(
                t.iter().all(|s| tags(&pool, i as i64 + 1).contains(s)),
                "source kept"
            );
        }
        let e = entries(&pool);
        assert!(
            e.contains_key(&p("/box/rust/empty")),
            "empty tag comes along"
        );
        assert!(
            e.contains_key(&p("/dev/rust/empty")),
            "and stays at the source"
        );
        assert_eq!(
            e[&p("/box/rust/async")].description.as_deref(),
            Some("async")
        );
        assert_eq!(
            e[&p("/box/rust/old")].description.as_deref(),
            Some("kept"),
            "target wins"
        );
        // Into itself or below: refused; to the top level: `rust`.
        for parent in [p("/dev/rust"), p("/dev/rust/wasm")] {
            assert!(matches!(
                plan(
                    &pool,
                    &Op::LinkFolder {
                        tag: p("/dev/rust"),
                        parent: Some(parent)
                    }
                ),
                Err(Refusal::IntoItself { .. })
            ));
        }
        let same = Op::LinkFolder {
            tag: p("/dev/rust"),
            parent: Some(p("/dev")),
        };
        assert!(
            plan(&pool, &same).unwrap().is_empty(),
            "onto its own place: nothing"
        );
        run(
            &mut pool,
            Op::LinkFolder {
                tag: p("/dev/rust"),
                parent: None,
            },
        )
        .unwrap();
        assert!(
            pool.find(&p("/rust/empty")).is_some() && tags(&pool, 2).contains(&"/rust/wasm".into())
        );
    }

    #[test]
    fn rename_move_merge_rewrite_entries() {
        let mut pool = Pool::load(
            [
                bm(1, &["/dev/rust/wasm"]),
                bm(2, &["/dev/web", "/dev/rust"]),
                bm(3, &["/read/rust"]),
            ],
            [
                (
                    p("/dev/rust/async"),
                    TagEntry {
                        description: Some("async".into()),
                    },
                ),
                (
                    p("/dev/rust"),
                    TagEntry {
                        description: Some("old".into()),
                    },
                ),
                (p("/read/rust"), TagEntry { description: None }),
            ],
        );
        run(
            &mut pool,
            Op::Rename {
                tag: p("/dev/rust"),
                name: "Rust".into(),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/dev/Rust/wasm"]);
        assert!(
            pool.find(&p("/dev/Rust/async")).is_some(),
            "entries follow a rename"
        );
        run(
            &mut pool,
            Op::Reparent {
                tag: p("/dev/Rust"),
                parent: Some(p("/read")),
            },
        )
        .unwrap();
        // read/rust existed with no description: exact-name clash? `Rust` != `rust`, so no merge.
        assert!(pool.find(&p("/read/Rust")).is_some() && pool.find(&p("/read/rust")).is_some());
        run(
            &mut pool,
            Op::Merge {
                from: p("/read/Rust"),
                into: p("/read/rust"),
            },
        )
        .unwrap();
        let e = pool.entries();
        assert_eq!(
            e[&p("/read/rust")].description.as_deref(),
            Some("old"),
            "target had none: source's wins"
        );
        assert!(e.contains_key(&p("/read/rust/async")));
        assert_eq!(tags(&pool, 2), ["/dev/web", "/read/rust"]);
        assert_eq!(query(&pool, "/read/rust").unwrap().len(), 3);
        let r = plan(
            &pool,
            &Op::Reparent {
                tag: p("/read"),
                parent: Some(p("/read/rust")),
            },
        )
        .unwrap_err();
        assert!(matches!(r, Refusal::IntoItself { .. }));
        assert!(matches!(
            plan(
                &pool,
                &Op::Merge {
                    from: p("/read"),
                    into: p("/read")
                }
            ),
            Err(Refusal::IntoItself { .. })
        ));
    }

    #[test]
    fn delete_tag_counts_and_inbox() {
        let mut pool = Pool::load(
            [
                bm(1, &["/a/b"]),
                bm(2, &["/a/b/c", "/k"]),
                bm(3, &["/a"]),
                bm(4, &["/z/a"]),
            ],
            [(p("/a/e"), TagEntry::default())],
        );
        let e = run(&mut pool, Op::DeleteTag { tag: p("/a/b") }).unwrap();
        assert_eq!((e.to_inbox, e.tags_removed), (1, 2));
        assert_eq!(tags(&pool, 2), ["/k"]);
        assert_eq!(pool.len(), 4, "no bookmark leaves the pool");
        let e = run(&mut pool, Op::DeleteTag { tag: p("/a") }).unwrap();
        assert_eq!(
            e.entries,
            BTreeMap::from([(p("/a/e"), None)]),
            "entries under a deleted tag go"
        );
        assert!(pool.find(&p("/a")).is_none());
        assert_eq!(query(&pool, "(untagged)").unwrap().len(), 2);
    }

    #[test]
    fn delete_bookmark_keeps_its_tags() {
        let mut pool = Pool::load([bm(1, &["/x/y"]), bm(2, &["/x"])], []);
        let e = run(&mut pool, Op::DeleteBookmarks { ids: vec![1] }).unwrap();
        assert_eq!(
            e.entries,
            BTreeMap::from([(p("/x/y"), Some(TagEntry::default()))])
        );
        assert!(pool.get(1).is_none() && pool.find(&p("/x/y")).is_some());
    }

    #[test]
    fn describe_and_create() {
        let mut pool = Pool::load([bm(1, &["/a"])], []);
        run(
            &mut pool,
            Op::CreateTag {
                tag: p("/plan/later"),
                description: Some("  ".into()),
            },
        )
        .unwrap();
        assert_eq!(pool.entries()[&p("/plan/later")], TagEntry::default());
        run(
            &mut pool,
            Op::Describe {
                tag: p("/a"),
                description: Some("A".into()),
            },
        )
        .unwrap();
        run(
            &mut pool,
            Op::Describe {
                tag: p("/a"),
                description: None,
            },
        )
        .unwrap();
        assert!(
            !pool.entries().contains_key(&p("/a")),
            "a tag with members needs no entry"
        );
        run(
            &mut pool,
            Op::Describe {
                tag: p("/plan/later"),
                description: None,
            },
        )
        .unwrap();
        assert!(
            pool.find(&p("/plan/later")).is_some(),
            "an empty tag keeps its entry"
        );
    }

    #[test]
    fn catalog_budget_refuses() {
        let long = "x".repeat(4_900);
        let mut pool = Pool::load([bm(1, &["/a"])], []);
        run(
            &mut pool,
            Op::CreateTag {
                tag: p("/t1"),
                description: Some(long.clone()),
            },
        )
        .unwrap();
        run(
            &mut pool,
            Op::CreateTag {
                tag: p("/t2"),
                description: Some(long.clone()),
            },
        )
        .unwrap();
        let before = pool.entries();
        let r = plan(
            &pool,
            &Op::CreateTag {
                tag: p("/t3"),
                description: Some(long),
            },
        )
        .unwrap_err();
        assert!(matches!(r, Refusal::CatalogFull { len } if len > CATALOG_LIMIT));
        assert_eq!(pool.entries(), before);
        assert!(
            plan(
                &pool,
                &Op::AddTag {
                    ids: vec![1],
                    tag: p("/b")
                }
            )
            .is_ok(),
            "no catalog change, no check"
        );
    }

    /// Subtree-mode edits match the reference `move_listed` / `remove_listed`: every tag inside
    /// the subtree goes, the others stay, emptied tags stay (`view.subtree-mode`).
    #[test]
    fn move_and_remove_within() {
        let mut pool = Pool::load(
            [
                bm(1, &["/dev/rust/async", "/dev/rust/wasm", "/read/later"]),
                bm(2, &["/dev/rust"]),
                bm(3, &["/dev/rust/async", "/dev/web"]),
                bm(4, &["/dev/web"]),
            ],
            [],
        );
        let root = p("/dev/rust");
        let ix = |pool: &Pool, id| pool.ix_of(id).unwrap();
        assert_eq!(tags_within(&pool, ix(&pool, 1), &root).len(), 2);
        let e = run(
            &mut pool,
            Op::MoveWithin {
                ids: vec![1],
                root: root.clone(),
                to: p("/read/book"),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/read/book", "/read/later"]);
        assert_eq!(e.tags.len(), 1);
        assert!(
            pool.find(&p("/dev/rust/wasm")).is_some(),
            "an emptied tag stays"
        );
        // A target inside the subtree is kept, the rest of the subtree goes.
        run(
            &mut pool,
            Op::MoveWithin {
                ids: vec![3],
                root: root.clone(),
                to: p("/dev/rust"),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 3), ["/dev/rust", "/dev/web"]);
        // Not in the subtree: refused, nothing changes.
        let r = plan(
            &pool,
            &Op::RemoveWithin {
                ids: vec![2, 4],
                root: root.clone(),
            },
        )
        .unwrap_err();
        assert!(matches!(r, Refusal::NotTagged { .. }));
        let e = run(
            &mut pool,
            Op::RemoveWithin {
                ids: vec![2, 3],
                root: root.clone(),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 2), Vec::<String>::new());
        assert_eq!(tags(&pool, 3), ["/dev/web"]);
        assert_eq!(e.to_inbox, 1);
        assert!(pool.find(&root).is_some(), "the root stays as an empty tag");
    }

    /// `path.kind`: moves need a place at both ends, and the kinds do not merge.
    #[test]
    fn plain_tags_have_no_place() {
        let mut pool = Pool::load([bm(1, &["repo", "/dev/rust"]), bm(2, &["repo"])], []);
        let bad = [
            Op::MoveTag {
                ids: vec![1],
                from: Some(p("/dev/rust")),
                to: p("x"),
            },
            Op::MoveTag {
                ids: vec![1],
                from: Some(p("repo")),
                to: p("/x"),
            },
            Op::Reparent {
                tag: p("repo"),
                parent: Some(p("/dev")),
            },
            Op::Reparent {
                tag: p("/dev/rust"),
                parent: Some(p("repo")),
            },
            Op::LinkFolder {
                tag: p("/dev"),
                parent: Some(p("repo")),
            },
        ];
        for op in bad {
            assert!(
                matches!(plan(&pool, &op), Err(Refusal::NoPlace { .. })),
                "{op:?}"
            );
        }
        let op = Op::Merge {
            from: p("repo"),
            into: p("/dev"),
        };
        assert!(matches!(plan(&pool, &op), Err(Refusal::OtherKind { .. })));
        // A reserved name is legal below the first segment only.
        let deep = Pool::load([bm(1, &["/a/(untagged)"])], []);
        for op in [
            Op::Reparent {
                tag: p("/a/(untagged)"),
                parent: None,
            },
            Op::LinkFolder {
                tag: p("/a/(untagged)"),
                parent: None,
            },
        ] {
            assert!(matches!(plan(&deep, &op), Err(Refusal::BadPath { .. })));
        }
        // A bookmark at no place gains the tag and keeps the plain ones.
        run(
            &mut pool,
            Op::MoveTag {
                ids: vec![2],
                from: None,
                to: p("/dev"),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 2), ["repo", "/dev"]);
        run(
            &mut pool,
            Op::Rename {
                tag: p("repo"),
                name: "code".into(),
            },
        )
        .unwrap();
        run(
            &mut pool,
            Op::Describe {
                tag: p("code"),
                description: Some("d".into()),
            },
        )
        .unwrap();
        assert_eq!(pool.entries()[&p("code")].description.as_deref(), Some("d"));
        run(&mut pool, Op::DeleteTag { tag: p("code") }).unwrap();
        assert_eq!(
            (tags(&pool, 1), tags(&pool, 2)),
            (vec!["/dev/rust".into()], vec!["/dev".into()])
        );
    }

    /// A stored `a/b` is one plain name; the string stays as stored until it is edited.
    #[test]
    fn stored_without_the_slash_is_one_name() {
        let mut pool = Pool::load([bm(1, &["a/b", "/a/b"])], []);
        let odd = TagPath::plain("a/b");
        assert_eq!(pool.live_nodes().count(), 3);
        run(
            &mut pool,
            Op::RemoveTag {
                ids: vec![1],
                tag: odd,
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/a/b"]);
    }

    // ---------------------------------------------------------------- random sequences

    pub(crate) fn random_op(pool: &Pool, r: &mut impl FnMut(usize) -> usize) -> Op {
        let vocab = ["dev", "web", "tools", "Tools", "I/O", "x", "ß"];
        let roots = ["topic", "type", "status"];
        let ids: Vec<i64> = pool.records().map(|(_, b)| b.id).collect();
        let nodes: Vec<TagPath> = pool.live_nodes().map(|n| pool.path(n)).collect();
        let new = match r(4) {
            0 => TagPath::plain(vocab[r(vocab.len())]),
            _ => TagPath::new([roots[r(3)], vocab[r(vocab.len())]]).unwrap(),
        };
        let id = ids[r(ids.len())];
        let other = ids[r(ids.len())];
        let ix = pool.ix_of(id).unwrap();
        let carried: Vec<TagPath> = pool.tags_of(ix).iter().map(|&n| pool.path(n)).collect();
        let pick = |k: usize, v: &[TagPath]| v[k % v.len()].clone();
        let (k1, k2, k3, name) = (r(997), r(991), r(3), vocab[r(vocab.len())]);
        let prefixes: Vec<TagPath> = carried
            .iter()
            .flat_map(|t| std::iter::once(t.clone()).chain(ancestors(t)))
            .collect();
        match r(13) {
            12 if !nodes.is_empty() => Op::RenameKeyword {
                name: pick(k1, &nodes).last().into(),
                to: name.into(),
            },
            10 if !prefixes.is_empty() => Op::MoveWithin {
                ids: vec![id, other],
                root: pick(k1, &prefixes),
                to: if k3 == 0 { pick(k2, &nodes) } else { new },
            },
            11 if !prefixes.is_empty() => Op::RemoveWithin {
                ids: vec![id],
                root: pick(k1, &prefixes),
            },
            0 if !carried.is_empty() => Op::MoveTag {
                ids: vec![id],
                from: Some(pick(k1, &carried)),
                to: new,
            },
            1 => Op::AddTag {
                ids: vec![id, other],
                tag: new,
            },
            2 if !carried.is_empty() => Op::RemoveTag {
                ids: vec![id],
                tag: pick(k1, &carried),
            },
            3 if !nodes.is_empty() => Op::Rename {
                tag: pick(k1, &nodes),
                name: name.into(),
            },
            4 if !nodes.is_empty() => Op::Reparent {
                tag: pick(k1, &nodes),
                parent: if k3 == 0 {
                    None
                } else {
                    Some(pick(k2, &nodes))
                },
            },
            5 if !nodes.is_empty() => Op::Merge {
                from: pick(k1, &nodes),
                into: pick(k2, &nodes),
            },
            6 if !nodes.is_empty() => Op::DeleteTag {
                tag: pick(k1, &nodes),
            },
            7 if ids.len() > 1 => Op::DeleteBookmarks { ids: vec![id] },
            9 if !nodes.is_empty() => Op::LinkFolder {
                tag: pick(k1, &nodes),
                parent: if k3 == 0 {
                    None
                } else {
                    Some(pick(k2, &nodes))
                },
            },
            8 => Op::CreateTag {
                tag: new,
                description: None,
            },
            _ => Op::MoveTag {
                ids: vec![id],
                from: None,
                to: new,
            },
        }
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(24))]
        #[test]
        fn random_sequences_verify(seed in 1u64..100_000, n in 2usize..120) {
            let mut pool = Pool::load(synthetic(n, seed), []);
            let mut s = seed | 1;
            let mut r = move |m: usize| {
                s ^= s << 13; s ^= s >> 7; s ^= s << 17;
                (s % m.max(1) as u64) as usize
            };
            for step in 0..120 {
                let op = random_op(&pool, &mut r);
                let before: BTreeSet<TagPath> = pool.live_nodes().map(|n| pool.path(n)).collect();
                let live = pool.len();
                let Ok(e) = plan(&pool, &op) else { continue };
                // The keyword renamed in every tag, written out by hand (`op.rename-keyword`).
                let renamed = match &op {
                    Op::RenameKeyword { name, to } => {
                        let sub = |p: &TagPath| {
                            let segs = p.segments().iter().map(|s| if fold(s) == fold(name) { to } else { s });
                            let s = segs.map(|s| crate::path::escape_segment(s)).collect::<Vec<_>>().join("/");
                            if p.placed() { format!("/{s}") } else { s }
                        };
                        let of = |b: &crate::record::Bookmark| -> BTreeSet<String> {
                            b.tags.iter().map(|t| sub(&TagPath::parse_stored(t).unwrap())).collect()
                        };
                        let rows: BTreeMap<i64, _> = pool.records().map(|(_, b)| (b.id, of(b))).collect();
                        let tags: BTreeSet<String> = before.iter().map(sub).collect();
                        Some((rows, tags))
                    }
                    _ => None,
                };
                apply(&mut pool, &e);
                if let Some((rows, tags)) = renamed {
                    let have: BTreeMap<i64, BTreeSet<String>> =
                        pool.records().map(|(_, b)| (b.id, b.tags.iter().cloned().collect())).collect();
                    prop_assert_eq!(have, rows, "{:?}", op);
                    let now: BTreeSet<String> = pool.live_nodes().map(|n| pool.path(n).format()).collect();
                    prop_assert_eq!(now, tags, "{:?}", op);
                }
                prop_assert_eq!(pool.verify(), Ok(()), "after {:?}", op);
                // No existing tag disappears unless the operation removes or moves it.
                let gone_ok = |q: &TagPath| match &op {
                    Op::Rename { tag, .. } | Op::Reparent { tag, .. } | Op::DeleteTag { tag } => q.starts_with(tag),
                    Op::Merge { from, .. } => q.starts_with(from),
                    Op::RenameKeyword { name, .. } => q.segments().iter().any(|s| fold(s) == fold(name)),
                    _ => false,
                };
                for q in &before {
                    prop_assert!(pool.find(q).is_some() || gone_ok(q), "{} vanished after {:?}", q, op);
                }
                if let Op::DeleteTag { .. } = op {
                    prop_assert_eq!(pool.len(), live, "delete tag keeps every bookmark");
                }
                // A subtree-mode edit leaves no tag inside the subtree but the target.
                let within = match &op {
                    Op::MoveWithin { ids, root, to } => Some((ids, root, Some(to))),
                    Op::RemoveWithin { ids, root } => Some((ids, root, None)),
                    _ => None,
                };
                if let Some((ids, root, to)) = within {
                    for id in ids {
                        let ix = pool.ix_of(*id).unwrap();
                        for t in tags_within(&pool, ix, root) {
                            prop_assert!(to == Some(&t), "{} left inside {} after {:?}", t, root, op);
                        }
                    }
                }
                if step % 20 == 0 {
                    let brute = Brute::new(&pool);
                    for q in ["/dev", "tools -web", "/topic/dev", "*/type/x", "(untagged)", "ss|web", "I\\/O", "(unplaced)", "(unplaced) -(untagged)"] {
                        prop_assert_eq!(query(&pool, q).unwrap(), brute.query(q), "query {}", q);
                    }
                }
            }
        }
    }

    /// `path.valid` (spec §8.9): new names are normalized and checked; existing tags stay usable.
    /// Whatever the host may send, the op accepts.
    #[test]
    fn typed_paths_are_refused_before_dispatch() {
        let pool = Pool::load(
            [
                bm(1, &["/工具/-舊", "/a/b", "/生活/Cafe\u{301}"]),
                bm(2, &[]),
            ],
            [],
        );
        let cases = [
            ("/開發/rust", true),
            ("e-commerce", true),
            ("/C++/a,b", true),
            ("/工具/-舊", true),
            ("/工具/-舊/新", true),
            ("/生活/Cafe\u{301}", true),
            ("生活/書", false),
            ("(unplaced)", false),
            ("/a//b", true),
            ("a\\/b", true),
            ("/a//c", false),
            ("-x", false),
            ("/a/+1", false),
            ("/a/*", false),
            ("/a/b\nc", false),
            ("(untagged)", false),
            ("/(untagged)/x", false),
            ("/", false),
            ("", false),
            ("a\\x", false),
            ("/工具/-新", false),
        ];
        for (text, ok) in cases {
            let why = path_refusal(&pool, text);
            assert_eq!(why.is_none(), ok, "{text:?}: {why:?}");
            if let (true, Ok(tag)) = (
                ok,
                serde_json::from_value::<TagPath>(serde_json::json!(text)),
            ) {
                assert!(
                    plan(&pool, &Op::AddTag { ids: vec![2], tag }).is_ok(),
                    "{text:?}"
                );
            }
        }
        assert_eq!(
            path_refusal(&pool, "/工具/-新").unwrap(),
            "「-新」不能用 - 或 + 開頭：查詢會把它當成排除或必含。"
        );
        assert_eq!(
            path_refusal(&pool, "/a//c").unwrap(),
            "「/a//c」有空的一段。"
        );
        assert_eq!(
            path_refusal(&pool, "/x/a\nb").unwrap(),
            "「a\\nb」含有控制字元或換行。",
            "a control character is shown escaped"
        );
    }

    /// New names are stored normalized: NFC, trimmed (reference `add_tag`, `rename`).
    #[test]
    fn new_names_are_normalized() {
        let mut pool = Pool::load(
            [
                bm(1, &["/b"]),
                bm(2, &["/生活/Caf\u{e9}"]),
                bm(3, &["/生活/Cafe\u{301}"]),
            ],
            [],
        );
        run(
            &mut pool,
            Op::AddTag {
                ids: vec![1],
                tag: TagPath::parse_stored("/ x / c\u{301} ").unwrap(),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/b", "/x/\u{107}"]);
        run(
            &mut pool,
            Op::Rename {
                tag: p("/b"),
                name: " B2 ".into(),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 1), ["/B2", "/x/\u{107}"]);
        assert!(
            plan(
                &pool,
                &Op::Rename {
                    tag: p("/B2"),
                    name: "+a".into()
                }
            )
            .is_err()
        );
        // 轉成 NFC: the decomposed tag renamed to its NFC spelling merges into the existing one.
        run(
            &mut pool,
            Op::Rename {
                tag: p("/生活/Cafe\u{301}"),
                name: "Caf\u{e9}".into(),
            },
        )
        .unwrap();
        assert_eq!(tags(&pool, 3), ["/生活/Caf\u{e9}"]);
        assert!(pool.find(&p("/生活/Cafe\u{301}")).is_none());
    }
}
