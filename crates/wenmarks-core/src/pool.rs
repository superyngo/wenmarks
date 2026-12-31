//! The pool and its tag trie (spec §4; `taganize-design` model and performance rules).
//!
//! The truth is the bookmark records plus the Tag catalog's entries; the trie is an index over
//! them, kept equal to a rebuild after every change ([`Pool::verify`]):
//! - a tag exists exactly when it is a stored path of a live bookmark, a catalog entry, or an
//!   ancestor of one, so a tag emptied elsewhere disappears and an empty tag lives only through
//!   the catalog (`pool.empty-tags`, spec §4);
//! - per tag: direct and subtree member bitmaps over dense bookmark indexes;
//! - per keyword (folded segment): the tags carrying it and the union of their subtree bitmaps.
//!
//! A bookmark's membership in a subtree or keyword set depends only on its own tags, so a change
//! to one bookmark unlinks and relinks along its own ancestor chains (`perf.ancestor-refresh`).

use std::collections::{BTreeMap, BTreeSet};

use roaring::RoaringBitmap;
use rustc_hash::{FxHashMap, FxHashSet};

use crate::catalog::{CATALOG_LINK, TagEntry};
use crate::path::{Interner, KeyId, SegId, TagPath};
use crate::record::{Bookmark, BookmarkId, CollectionId};

/// Internal tag id. Hosts and operations exchange [`TagPath`]s (`agent.path-strings`).
pub type NodeId = u32;
/// Dense bookmark index, the bit position in every member bitmap.
pub type Ix = u32;

pub const ROOT: NodeId = 0;
/// The hidden top of the plain tags, beside [`ROOT`], so the tree below `ROOT` holds path tags only.
pub const PLAIN: NodeId = 1;
const DETACHED: NodeId = NodeId::MAX;

#[derive(Clone, Debug)]
struct Node {
    parent: NodeId,
    seg: SegId,
    children: FxHashMap<SegId, NodeId>,
    direct: RoaringBitmap,
    sub: RoaringBitmap,
    entry: Option<TagEntry>,
}

#[derive(Clone, Debug)]
struct Slot {
    rec: Bookmark,
    /// Distinct tags the record's strings map to.
    nodes: Vec<NodeId>,
    /// The fields the text search reads, folded (`text::folded`).
    text: String,
}

#[derive(Clone, Debug)]
pub struct Pool {
    /// Saved queries by name (the Tag catalog's `queries`).
    queries: crate::catalog::Queries,
    names: Interner,
    nodes: Vec<Node>,
    free_nodes: Vec<NodeId>,
    by_key: FxHashMap<KeyId, FxHashSet<NodeId>>,
    kw: FxHashMap<KeyId, RoaringBitmap>,
    slots: Vec<Option<Slot>>,
    free_slots: Vec<Ix>,
    by_id: FxHashMap<BookmarkId, Ix>,
    alive: RoaringBitmap,
    untagged: RoaringBitmap,
    by_collection: FxHashMap<CollectionId, RoaringBitmap>,
    /// Records with the Tag catalog's link, kept out of the pool (spec §4.1).
    metas: BTreeMap<BookmarkId, Bookmark>,
}

impl Default for Pool {
    fn default() -> Self {
        let mut names = Interner::default();
        let root_seg = names.intern("");
        let top = Node {
            parent: DETACHED,
            seg: root_seg,
            children: FxHashMap::default(),
            direct: RoaringBitmap::new(),
            sub: RoaringBitmap::new(),
            entry: None,
        };
        Pool {
            queries: Default::default(),
            names,
            nodes: vec![top.clone(), top],
            free_nodes: Vec::new(),
            by_key: FxHashMap::default(),
            kw: FxHashMap::default(),
            slots: Vec::new(),
            free_slots: Vec::new(),
            by_id: FxHashMap::default(),
            alive: RoaringBitmap::new(),
            untagged: RoaringBitmap::new(),
            by_collection: FxHashMap::default(),
            metas: BTreeMap::new(),
        }
    }
}

fn is_top(n: NodeId) -> bool {
    n == ROOT || n == PLAIN
}

fn top_of(path: &TagPath) -> NodeId {
    if path.placed() { ROOT } else { PLAIN }
}

impl Pool {
    /// Builds the index from cached records and catalog entries (spec §6).
    pub fn load(
        records: impl IntoIterator<Item = Bookmark>,
        entries: impl IntoIterator<Item = (TagPath, TagEntry)>,
    ) -> Self {
        let mut pool = Pool::default();
        for (path, entry) in entries {
            pool.set_entry(&path, Some(entry));
        }
        for rec in records {
            pool.upsert(rec);
        }
        pool
    }

    // ------------------------------------------------------------------ records

    /// Inserts or replaces a bookmark (a server-confirmed record). A record with the Tag
    /// catalog's link is kept aside, never indexed, and gets no index.
    pub fn upsert(&mut self, rec: Bookmark) -> Option<Ix> {
        if rec.link == CATALOG_LINK {
            self.remove(rec.id);
            self.metas.insert(rec.id, rec);
            return None;
        }
        self.metas.remove(&rec.id);
        let ix = match self.by_id.get(&rec.id) {
            Some(&ix) => ix,
            None => {
                let ix = self.free_slots.pop().unwrap_or(self.slots.len() as Ix);
                if ix as usize == self.slots.len() {
                    self.slots.push(None);
                }
                self.by_id.insert(rec.id, ix);
                self.alive.insert(ix);
                ix
            }
        };
        let (old, old_col) = match self.slots[ix as usize].take() {
            Some(s) => (s.nodes, Some(s.rec.collection)),
            None => (Vec::new(), None),
        };
        if let Some(c) = old_col {
            self.uncollect(c, ix);
        }
        self.by_collection
            .entry(rec.collection)
            .or_default()
            .insert(ix);
        self.unlink_all(ix, &old);
        let nodes = self.nodes_for(&rec.tags);
        self.link_all(ix, &nodes);
        let text = crate::text::folded(&rec);
        self.slots[ix as usize] = Some(Slot { rec, nodes, text });
        for n in old {
            self.prune(n);
        }
        Some(ix)
    }

    fn uncollect(&mut self, c: CollectionId, ix: Ix) {
        if let Some(b) = self.by_collection.get_mut(&c) {
            b.remove(ix);
            if b.is_empty() {
                self.by_collection.remove(&c);
            }
        }
    }

    /// Removes a bookmark (trashed or deleted on the server).
    pub fn remove(&mut self, id: BookmarkId) -> Option<Bookmark> {
        if let Some(m) = self.metas.remove(&id) {
            return Some(m);
        }
        let ix = self.by_id.remove(&id)?;
        let slot = self.slots[ix as usize].take()?;
        self.uncollect(slot.rec.collection, ix);
        self.unlink_all(ix, &slot.nodes);
        self.alive.remove(ix);
        self.free_slots.push(ix);
        for n in slot.nodes {
            self.prune(n);
        }
        Some(slot.rec)
    }

    fn nodes_for(&mut self, tags: &[String]) -> Vec<NodeId> {
        let mut out: Vec<NodeId> = Vec::new();
        for t in tags {
            if let Some(p) = TagPath::parse_stored(t) {
                let n = self.ensure(&p);
                if !out.contains(&n) {
                    out.push(n);
                }
            }
        }
        out
    }

    fn unlink_all(&mut self, ix: Ix, nodes: &[NodeId]) {
        self.untagged.remove(ix);
        for &n in nodes {
            self.nodes[n as usize].direct.remove(ix);
            let mut a = n;
            while a != DETACHED {
                let node = &mut self.nodes[a as usize];
                node.sub.remove(ix);
                let (parent, seg) = (node.parent, node.seg);
                if !is_top(a) {
                    let k = self.names.key(seg);
                    if let Some(b) = self.kw.get_mut(&k) {
                        b.remove(ix);
                    }
                }
                a = parent;
            }
        }
    }

    fn link_all(&mut self, ix: Ix, nodes: &[NodeId]) {
        if nodes.is_empty() {
            self.untagged.insert(ix);
        }
        for &n in nodes {
            self.nodes[n as usize].direct.insert(ix);
            let mut a = n;
            while a != DETACHED {
                let node = &mut self.nodes[a as usize];
                node.sub.insert(ix);
                let (parent, seg) = (node.parent, node.seg);
                if !is_top(a) {
                    let k = self.names.key(seg);
                    self.kw.entry(k).or_default().insert(ix);
                }
                a = parent;
            }
        }
    }

    // ------------------------------------------------------------------ catalog entries

    pub fn queries(&self) -> &crate::catalog::Queries {
        &self.queries
    }

    /// Sets or clears one saved query.
    pub fn set_query(&mut self, name: &str, query: Option<crate::catalog::SavedFilter>) {
        match query {
            Some(q) => self.queries.insert(name.to_string(), q),
            None => self.queries.remove(name),
        };
    }

    /// Replaces every saved query; whether anything changed.
    pub fn set_queries(&mut self, queries: crate::catalog::Queries) -> bool {
        let changed = self.queries != queries;
        self.queries = queries;
        changed
    }

    /// Sets or clears the catalog entry of a tag. A tag with an entry stays while empty.
    pub fn set_entry(&mut self, path: &TagPath, entry: Option<TagEntry>) {
        match entry {
            Some(e) => {
                let n = self.ensure(path);
                self.nodes[n as usize].entry = Some(e);
            }
            None => {
                if let Some(n) = self.find(path) {
                    self.nodes[n as usize].entry = None;
                    self.prune(n);
                }
            }
        }
    }

    pub fn entry(&self, n: NodeId) -> Option<&TagEntry> {
        self.nodes[n as usize].entry.as_ref()
    }

    /// Every catalog entry, by path.
    pub fn entries(&self) -> BTreeMap<TagPath, TagEntry> {
        self.live_nodes()
            .filter_map(|n| self.entry(n).map(|e| (self.path(n), e.clone())))
            .collect()
    }

    // ------------------------------------------------------------------ trie

    fn ensure(&mut self, path: &TagPath) -> NodeId {
        let mut n = top_of(path);
        for s in path.segments() {
            let seg = self.names.intern(s);
            n = match self.nodes[n as usize].children.get(&seg) {
                Some(&c) => c,
                None => {
                    let node = Node {
                        parent: n,
                        seg,
                        children: FxHashMap::default(),
                        direct: RoaringBitmap::new(),
                        sub: RoaringBitmap::new(),
                        entry: None,
                    };
                    let c = match self.free_nodes.pop() {
                        Some(c) => {
                            self.nodes[c as usize] = node;
                            c
                        }
                        None => {
                            self.nodes.push(node);
                            (self.nodes.len() - 1) as NodeId
                        }
                    };
                    self.nodes[n as usize].children.insert(seg, c);
                    let k = self.names.key(seg);
                    self.by_key.entry(k).or_default().insert(c);
                    self.kw.entry(k).or_default();
                    c
                }
            };
        }
        n
    }

    /// Detaches `n` and then each ancestor while it has no member, no child and no entry.
    fn prune(&mut self, mut n: NodeId) {
        while !is_top(n) && n != DETACHED {
            let node = &self.nodes[n as usize];
            if node.parent == DETACHED
                || !node.direct.is_empty()
                || !node.children.is_empty()
                || node.entry.is_some()
            {
                return;
            }
            let (parent, seg) = (node.parent, node.seg);
            self.nodes[parent as usize].children.remove(&seg);
            let k = self.names.key(seg);
            if let Some(set) = self.by_key.get_mut(&k) {
                set.remove(&n);
                if set.is_empty() {
                    self.by_key.remove(&k);
                    self.kw.remove(&k);
                }
            }
            let node = &mut self.nodes[n as usize];
            node.parent = DETACHED;
            node.sub = RoaringBitmap::new();
            self.free_nodes.push(n);
            n = parent;
        }
    }

    /// The tag at exactly this path (operations resolve exact spellings).
    pub fn find(&self, path: &TagPath) -> Option<NodeId> {
        let mut n = top_of(path);
        for s in path.segments() {
            let seg = self.names.get(s)?;
            n = *self.nodes[n as usize].children.get(&seg)?;
        }
        Some(n)
    }

    pub fn path(&self, mut n: NodeId) -> TagPath {
        if self.is_plain(n) {
            return TagPath::plain(self.segment(n));
        }
        let mut segs = Vec::new();
        while !is_top(n) && n != DETACHED {
            let node = &self.nodes[n as usize];
            segs.push(self.names.seg(node.seg).to_string());
            n = node.parent;
        }
        segs.reverse();
        TagPath::from_trusted(segs)
    }

    pub fn segment(&self, n: NodeId) -> &str {
        self.names.seg(self.nodes[n as usize].seg)
    }

    /// The tag above, [`ROOT`] for a first segment; none for a plain tag.
    pub fn parent(&self, n: NodeId) -> Option<NodeId> {
        let p = self.nodes[n as usize].parent;
        (p != DETACHED && p != PLAIN).then_some(p)
    }

    /// Whether it is a plain tag, outside the tree.
    pub fn is_plain(&self, n: NodeId) -> bool {
        self.nodes[n as usize].parent == PLAIN
    }

    /// 1 for a first segment, 0 for a plain tag.
    pub fn depth(&self, mut n: NodeId) -> usize {
        if self.is_plain(n) {
            return 0;
        }
        let mut d = 0;
        while n != ROOT {
            d += 1;
            n = self.nodes[n as usize].parent;
        }
        d
    }

    pub fn children(&self, n: NodeId) -> impl Iterator<Item = NodeId> + '_ {
        self.nodes[n as usize].children.values().copied()
    }

    pub fn has_children(&self, n: NodeId) -> bool {
        !self.nodes[n as usize].children.is_empty()
    }

    /// Bookmarks tagged exactly here.
    pub fn direct(&self, n: NodeId) -> &RoaringBitmap {
        &self.nodes[n as usize].direct
    }

    /// Bookmarks tagged here or below (`view.distinct-counts`).
    pub fn sub(&self, n: NodeId) -> &RoaringBitmap {
        &self.nodes[n as usize].sub
    }

    /// Every live tag of both kinds, parents before children.
    pub fn live_nodes(&self) -> impl Iterator<Item = NodeId> + '_ {
        let mut stack: Vec<NodeId> = self.children(ROOT).chain(self.children(PLAIN)).collect();
        std::iter::from_fn(move || {
            let n = stack.pop()?;
            stack.extend(self.children(n));
            Some(n)
        })
    }

    /// Number of tags in the subtree of `n`, `n` included.
    pub fn live_nodes_under(&self, n: NodeId) -> usize {
        let mut stack = vec![n];
        let mut count = 0;
        while let Some(x) = stack.pop() {
            count += 1;
            stack.extend(self.children(x));
        }
        count
    }

    pub fn node_count(&self) -> usize {
        self.live_nodes().count()
    }

    pub fn names(&self) -> &Interner {
        &self.names
    }

    /// Tags carrying a keyword.
    pub fn key_nodes(&self, k: KeyId) -> impl Iterator<Item = NodeId> + '_ {
        self.by_key.get(&k).into_iter().flatten().copied()
    }

    /// The keyword's union of subtree sets.
    pub fn keyword(&self, k: KeyId) -> Option<&RoaringBitmap> {
        self.kw.get(&k)
    }

    /// Every keyword with its member set.
    pub fn keywords(&self) -> impl Iterator<Item = (KeyId, &RoaringBitmap)> {
        self.kw.iter().map(|(k, b)| (*k, b))
    }

    pub fn key_of_node(&self, n: NodeId) -> KeyId {
        self.names.key(self.nodes[n as usize].seg)
    }

    // ------------------------------------------------------------------ bookmarks

    pub fn alive(&self) -> &RoaringBitmap {
        &self.alive
    }

    /// The Inbox: live bookmarks with no tag (`pool.untagged-inbox`).
    pub fn untagged(&self) -> &RoaringBitmap {
        &self.untagged
    }

    /// Bookmarks at no place: without a path tag, the untagged ones included (`pool.unplaced`).
    pub fn unplaced(&self) -> RoaringBitmap {
        &self.alive - self.sub(ROOT)
    }

    pub fn len(&self) -> usize {
        self.alive.len() as usize
    }

    pub fn is_empty(&self) -> bool {
        self.alive.is_empty()
    }

    pub fn ix_of(&self, id: BookmarkId) -> Option<Ix> {
        self.by_id.get(&id).copied()
    }

    pub fn record(&self, ix: Ix) -> Option<&Bookmark> {
        self.slots.get(ix as usize)?.as_ref().map(|s| &s.rec)
    }

    pub fn get(&self, id: BookmarkId) -> Option<&Bookmark> {
        self.record(self.ix_of(id)?)
    }

    /// What the text search reads of a bookmark; empty for a free index.
    pub fn text(&self, ix: Ix) -> &str {
        self.slots
            .get(ix as usize)
            .and_then(|s| s.as_ref())
            .map_or("", |s| &s.text)
    }

    /// Records carrying the Tag catalog's link, outside the pool.
    pub fn metas(&self) -> impl Iterator<Item = &Bookmark> {
        self.metas.values()
    }

    /// Members of a collection.
    pub fn collection(&self, c: CollectionId) -> Option<&RoaringBitmap> {
        self.by_collection.get(&c)
    }

    /// Every collection that has a member, with its members.
    pub fn collections(&self) -> impl Iterator<Item = (CollectionId, &RoaringBitmap)> {
        self.by_collection.iter().map(|(c, b)| (*c, b))
    }

    /// The tags a bookmark is on.
    pub fn tags_of(&self, ix: Ix) -> &[NodeId] {
        self.slots
            .get(ix as usize)
            .and_then(|s| s.as_ref())
            .map(|s| &s.nodes[..])
            .unwrap_or(&[])
    }

    pub fn records(&self) -> impl Iterator<Item = (Ix, &Bookmark)> {
        self.slots
            .iter()
            .enumerate()
            .filter_map(|(i, s)| s.as_ref().map(|s| (i as Ix, &s.rec)))
    }

    // ------------------------------------------------------------------ verify

    /// Recomputes every set from the records and entries and compares it with the incremental
    /// index (reference `Pool.verify`). `Err` names the first difference.
    pub fn verify(&self) -> Result<(), String> {
        let mut direct: BTreeMap<TagPath, RoaringBitmap> = BTreeMap::new();
        let mut want: BTreeSet<TagPath> = BTreeSet::new();
        let mut untagged = RoaringBitmap::new();
        let mut alive = RoaringBitmap::new();
        let mut kw: BTreeMap<String, RoaringBitmap> = BTreeMap::new();
        let add_chain = |p: &TagPath, want: &mut BTreeSet<TagPath>| {
            let mut q = Some(p.clone());
            while let Some(x) = q {
                q = x.parent();
                want.insert(x);
            }
        };
        for (ix, slot) in self.slots.iter().enumerate() {
            let Some(slot) = slot else { continue };
            let ix = ix as Ix;
            alive.insert(ix);
            if self.by_id.get(&slot.rec.id) != Some(&ix) {
                return Err(format!("id {} not indexed at {ix}", slot.rec.id));
            }
            let paths: BTreeSet<TagPath> = slot
                .rec
                .tags
                .iter()
                .filter_map(|t| TagPath::parse_stored(t))
                .collect();
            if paths.is_empty() {
                untagged.insert(ix);
            }
            let mut keys = BTreeSet::new();
            for p in &paths {
                direct.entry(p.clone()).or_default().insert(ix);
                add_chain(p, &mut want);
                for s in p.segments() {
                    keys.insert(crate::path::fold(s));
                }
            }
            for k in keys {
                kw.entry(k).or_default().insert(ix);
            }
            let mine: BTreeSet<TagPath> = slot.nodes.iter().map(|&n| self.path(n)).collect();
            if mine != paths {
                return Err(format!(
                    "bookmark {} nodes {mine:?} != tags {paths:?}",
                    slot.rec.id
                ));
            }
        }
        if alive != self.alive {
            return Err("alive set".into());
        }
        if untagged != self.untagged {
            return Err("untagged set".into());
        }
        if self.by_id.len() as u64 != alive.len() {
            return Err("id index size".into());
        }
        let mut cols: BTreeMap<CollectionId, RoaringBitmap> = BTreeMap::new();
        for (ix, r) in self.records() {
            cols.entry(r.collection).or_default().insert(ix);
        }
        let have_cols: BTreeMap<CollectionId, RoaringBitmap> = self
            .by_collection
            .iter()
            .map(|(c, b)| (*c, b.clone()))
            .collect();
        if cols != have_cols {
            return Err("collection sets".into());
        }
        if self.metas.keys().any(|id| self.by_id.contains_key(id))
            || self.metas.values().any(|m| m.link != CATALOG_LINK)
        {
            return Err("catalog records".into());
        }
        for n in self.live_nodes() {
            if self.nodes[n as usize].entry.is_some() {
                add_chain(&self.path(n), &mut want);
            }
        }
        let have: BTreeSet<TagPath> = self.live_nodes().map(|n| self.path(n)).collect();
        if have != want {
            let extra: Vec<_> = have.difference(&want).map(|p| p.format()).collect();
            let missing: Vec<_> = want.difference(&have).map(|p| p.format()).collect();
            return Err(format!("tags: extra {extra:?}, missing {missing:?}"));
        }
        // Subtree sets, children first.
        let mut order: Vec<NodeId> = self.live_nodes().collect();
        order.reverse();
        let mut sub: FxHashMap<NodeId, RoaringBitmap> = FxHashMap::default();
        for &n in &order {
            let node = &self.nodes[n as usize];
            let p = self.path(n);
            if self.nodes[node.parent as usize].children.get(&node.seg) != Some(&n) {
                return Err(format!("{p}: parent link"));
            }
            let d = direct.remove(&p).unwrap_or_default();
            if node.direct != d {
                return Err(format!("{p}: direct set"));
            }
            let mut s = d;
            for c in self.children(n) {
                s |= &sub[&c];
            }
            if node.sub != s {
                return Err(format!("{p}: subtree set"));
            }
            sub.insert(n, s);
        }
        for top in [ROOT, PLAIN] {
            let mut all = RoaringBitmap::new();
            for c in self.children(top) {
                all |= &sub[&c];
            }
            if self.nodes[top as usize].sub != all {
                return Err("root subtree set".into());
            }
        }
        if self.children(PLAIN).any(|n| self.has_children(n)) {
            return Err("a plain tag with children".into());
        }
        // Keywords: same keys, same sets, same carrying tags.
        let have_kw: BTreeMap<String, RoaringBitmap> = self
            .kw
            .iter()
            .map(|(k, b)| (self.names.key_str(*k).to_string(), b.clone()))
            .collect();
        let mut want_kw = kw;
        for n in self.live_nodes() {
            want_kw
                .entry(crate::path::fold(self.segment(n)))
                .or_default();
        }
        if have_kw != want_kw {
            return Err("keyword sets".into());
        }
        for n in self.live_nodes() {
            if !self
                .by_key
                .get(&self.key_of_node(n))
                .is_some_and(|s| s.contains(&n))
            {
                return Err(format!("{}: keyword index", self.path(n)));
            }
        }
        let carried: usize = self.by_key.values().map(|s| s.len()).sum();
        if carried != have.len() {
            return Err("keyword index holds detached tags".into());
        }
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use proptest::prelude::*;

    pub fn bm(id: BookmarkId, tags: &[&str]) -> Bookmark {
        Bookmark {
            id,
            link: format!("https://example.com/{id}"),
            title: format!("b{id}"),
            excerpt: String::new(),
            note: String::new(),
            tags: tags.iter().map(|t| t.to_string()).collect(),
            collection: -1,
            created: format!("2026-01-01T00:00:{:02}.000Z", id % 60),
            last_update: String::new(),
            domain: "example.com".into(),
            kind: "link".into(),
            cover: String::new(),
        }
    }

    pub fn p(s: &str) -> TagPath {
        TagPath::parse(s).unwrap()
    }

    fn ids(pool: &Pool, b: &RoaringBitmap) -> BTreeSet<BookmarkId> {
        b.iter().map(|ix| pool.record(ix).unwrap().id).collect()
    }

    #[test]
    fn load_and_counts() {
        let pool = Pool::load(
            [
                bm(1, &["/a/b/c"]),
                bm(2, &["/a/d"]),
                bm(3, &["/a/b/c", "/a/b/e"]),
                bm(4, &[]),
                bm(5, &["/dev", "/dev/web"]),
            ],
            [(p("/plan/later"), TagEntry::default())],
        );
        pool.verify().unwrap();
        let ab = pool.find(&p("/a/b")).unwrap();
        assert_eq!(
            pool.sub(ab).len(),
            2,
            "distinct count: 3 counts once under /a/b"
        );
        assert!(pool.direct(ab).is_empty());
        assert_eq!(ids(&pool, pool.untagged()), [4].into());
        let dev = pool.find(&p("/dev")).unwrap();
        assert_eq!(
            ids(&pool, pool.direct(dev)),
            [5].into(),
            "prefix tag kept as stored"
        );
        let later = pool.find(&p("/plan/later")).unwrap();
        assert!(
            pool.sub(later).is_empty(),
            "empty tag lives through its entry"
        );
        assert_eq!(pool.find(&p("/A/b")), None, "find is exact");
    }

    #[test]
    fn upsert_remove_prune() {
        let mut pool = Pool::load([bm(1, &["/a/b"]), bm(2, &["/a/c"])], []);
        pool.upsert(bm(1, &["/x"]));
        pool.verify().unwrap();
        assert_eq!(
            pool.find(&p("/a/b")),
            None,
            "a tag emptied elsewhere disappears"
        );
        assert!(pool.find(&p("/a")).is_some());
        pool.remove(2);
        pool.verify().unwrap();
        assert_eq!(pool.find(&p("/a")), None);
        assert_eq!(pool.upsert(bm(3, &[])), Some(1), "freed index reused");
        pool.upsert(bm(1, &[]));
        pool.verify().unwrap();
        assert_eq!(pool.untagged().len(), 2);
        pool.set_entry(&p("/k/l"), Some(TagEntry::default()));
        pool.set_entry(&p("/k/l"), None);
        pool.verify().unwrap();
        assert_eq!(pool.node_count(), 0);
        pool.upsert(bm(9, &["/k"]));
        pool.verify().unwrap();
    }

    #[test]
    fn stored_strings_map_leniently() {
        let pool = Pool::load(
            [
                bm(1, &["/a//b", "/a/b", "(untagged)"]),
                bm(2, &["(untagged)"]),
            ],
            [],
        );
        pool.verify().unwrap();
        let ab = pool.find(&p("/a/b")).unwrap();
        assert_eq!(pool.tags_of(pool.ix_of(1).unwrap()), [ab]);
        assert_eq!(ids(&pool, pool.untagged()), [2].into());
        assert_eq!(pool.get(1).unwrap().tags.len(), 3, "stored strings kept");
    }

    /// Synthetic pool: homonyms, case variants, escaped delimiters, untagged bookmarks.
    pub fn synthetic(n: usize, seed: u64) -> Vec<Bookmark> {
        let roots = ["topic", "type", "status", "source"];
        let vocab = [
            "dev",
            "web",
            "tools",
            "Tools",
            "ai",
            "I\\/O",
            "read later",
            "rust",
            "ß",
            "back\\\\slash",
        ];
        let mut s = seed | 1;
        let mut next = move |m: usize| {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            (s % m as u64) as usize
        };
        (0..n)
            .map(|i| {
                let k = [0, 1, 1, 2, 2, 3, 4][next(7)];
                let tags: Vec<String> = (0..k)
                    .map(|_| {
                        let mut segs = vec![roots[next(4)].to_string()];
                        for _ in 0..next(4) {
                            segs.push(vocab[next(vocab.len())].to_string());
                        }
                        match next(4) {
                            0 => segs[segs.len() - 1].clone(),
                            _ => format!("/{}", segs.join("/")),
                        }
                    })
                    .collect();
                let t: Vec<&str> = tags.iter().map(String::as_str).collect();
                bm(i as i64 + 1, &t)
            })
            .collect()
    }

    #[test]
    fn synthetic_sizes_verify() {
        for n in [10, 100, 1_000, 10_000] {
            let pool = Pool::load(synthetic(n, n as u64), []);
            assert_eq!(pool.len(), n);
            pool.verify().unwrap();
        }
    }

    const VOCAB: &[&str] = &[
        "dev", "web", "Tools", "tools", "I\\/O", "a b", "ß", "ss", "x",
    ];

    fn tag() -> impl Strategy<Value = String> {
        prop::collection::vec(prop::sample::select(VOCAB), 1..4).prop_flat_map(|v| {
            let (plain, path) = (v[0].to_string(), format!("/{}", v.join("/")));
            prop::sample::select(vec![path.clone(), path, plain])
        })
    }

    fn records() -> impl Strategy<Value = Vec<Vec<String>>> {
        prop::collection::vec(prop::collection::vec(tag(), 0..4), 0..40)
    }

    proptest! {
        #[test]
        fn incremental_equals_rebuild(rows in records(), edits in prop::collection::vec((0..40i64, prop::collection::vec(tag(), 0..3), any::<bool>()), 0..40)) {
            let mut pool = Pool::load(
                rows.iter().enumerate().map(|(i, t)| {
                    let t: Vec<&str> = t.iter().map(String::as_str).collect();
                    bm(i as i64, &t)
                }),
                [],
            );
            prop_assert_eq!(pool.verify(), Ok(()));
            for (id, tags, del) in edits {
                if del {
                    pool.remove(id);
                } else {
                    let t: Vec<&str> = tags.iter().map(String::as_str).collect();
                    pool.upsert(bm(id, &t));
                }
                prop_assert_eq!(pool.verify(), Ok(()));
            }
        }
    }
}
