//! The Session (spec §3.2): the host turns each gesture into one [`Intent`];
//! [`Session::dispatch`] runs synchronously and returns a [`Snapshot`] to render. Work the host
//! must do (HTTP, IndexedDB, toasts, dialogs) comes back as [`Effect`]s in that snapshot, each with
//! an id and emitted once. Time enters only through intents (epoch milliseconds).
//!
//! The token never enters the core: the host adds it to each request. No intent, effect or
//! snapshot has a field for it.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use roaring::RoaringBitmap;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::backend::{Backend, Call, Method, Response, cost, plan_calls, subtree_moves};
use crate::catalog::{self, CATALOG_LIMIT, Setting, Settings};
use crate::health::{self, DEFAULT_MAX_DEPTH, Finding, Numbers};
use crate::ops::{Op, Record, Refusal, plan};
use crate::path::TagPath;
use crate::query::query;
use crate::record::{Bookmark, BookmarkId, Collection, CollectionId};
use crate::strings::{self as s, Lang};
use crate::sync::{
    Batch, Cache, CatalogJob, CatalogStore, Delta, Dirty, ESTIMATE_OVER, FullPass, Job, SyncError,
    SyncState, Warning, estimate, iso,
};
use crate::views::{self, CollectionRow, KeywordRow, Pivot, TreeRow};

pub type EffectId = u64;

/// A delta every 5 minutes while the page is visible (spec §7.2).
pub const DELTA_EVERY_MS: u64 = 5 * 60 * 1000;
/// How long a sync stopped by an error waits before it goes on (D84, D122).
const READ_RETRY_MS: u64 = 30_000;

/// Every user action and host report. `now` is the host's clock in epoch milliseconds.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "intent", rename_all = "snake_case")]
pub enum Intent {
    /// Start: the stores the host read (spec §6), whether a token is stored, and the network state.
    Load {
        now: u64,
        has_token: bool,
        online: bool,
        bookmarks: Vec<Bookmark>,
        collections: Vec<Collection>,
        catalog: CatalogStore,
        sync: SyncState,
    },
    /// The owner saved a new token (the host keeps it).
    TokenSaved {
        now: u64,
    },
    /// The host cleared the token and the cache.
    SignOut,
    Online {
        now: u64,
        online: bool,
    },
    Focus {
        now: u64,
    },
    /// The host's timer, while the page is visible.
    Tick {
        now: u64,
    },
    Response {
        now: u64,
        id: EffectId,
        status: u16,
        headers: BTreeMap<String, String>,
        body: String,
    },
    NetworkError {
        now: u64,
        id: EffectId,
    },
    /// The host kept a request back for longer than a moment and did not send it (D113).
    Held {
        now: u64,
        id: EffectId,
    },
    PersistFailed {
        id: EffectId,
        message: String,
    },
    Confirmed {
        now: u64,
        id: EffectId,
    },
    Dismissed {
        id: EffectId,
    },
    /// Run an operation (spec §7.6): refused, confirmed first, or queued.
    Run {
        now: u64,
        op: Op,
    },
    /// Undo the latest change (D46): ⌘Z, or a toast's button naming its `record`.
    Undo {
        now: u64,
        record: Option<u64>,
    },
    /// Redo the latest undo: ⇧⌘Z, or an undo toast's button.
    Redo {
        now: u64,
        record: Option<u64>,
    },
    SyncNow {
        now: u64,
    },
    ReconcileNow {
        now: u64,
    },
    /// The one view: at `tag`, at the row root (`root`), or at no place, which lists every bookmark.
    ShowTree {
        tag: Option<TagPath>,
        #[serde(default)]
        root: bool,
    },
    /// The pivot on a keyword (`view.derived`), at a row of its merged tree; empty `path` is the
    /// root.
    ShowPivot {
        keyword: String,
        #[serde(default)]
        path: Vec<String>,
    },
    /// Open or close a row of the pivot's merged tree.
    TogglePivot {
        path: Vec<String>,
    },
    ShowInbox,
    ShowHealth,
    ToggleOpen {
        tag: TagPath,
    },
    /// Open or fold every branch of the tree (D144).
    OpenAll {
        on: bool,
    },
    /// Set how the query names a keyword (spec §8.2): the keyword list's click, ⇧-click and the
    /// phone menu.
    SetKeyword {
        name: String,
        mark: crate::query::Mark,
    },
    /// Drop a term the keyword groups cannot say, by its text (D134).
    DropTerm {
        term: String,
    },
    /// The text search (D134): 精確 when `exact`, else 模糊.
    SetText {
        text: String,
        exact: bool,
    },
    /// Clear the keywords and the text; the place, the collection and the switches stay.
    ClearFilters,
    /// The tree's 只列這層 / 含子 tag switch (`view.subtree-mode`).
    SetSubtree {
        on: bool,
    },
    SetQuery {
        query: String,
    },
    SetCollection {
        id: Option<CollectionId>,
    },
    Select {
        ids: Vec<BookmarkId>,
    },
    SetMaxDepth {
        depth: usize,
    },
    /// The browser's languages in order (`navigator.languages`), for 跟瀏覽器 (spec §8.10).
    Locale {
        languages: Vec<String>,
    },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tone {
    #[default]
    Info,
    Warn,
    Danger,
}

/// Work for the host, each emitted once.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "effect", rename_all = "snake_case")]
pub enum Effect {
    /// One HTTP call through the host's rate limiter; reported back as `Response` or
    /// `NetworkError`. `path` is under `base_url`.
    Request {
        id: EffectId,
        base_url: String,
        method: Method,
        path: String,
        query: Vec<(String, String)>,
        body: Option<Value>,
    },
    /// Write to IndexedDB (spec §6); a failure comes back as `PersistFailed`.
    Persist {
        id: EffectId,
        upserts: Vec<Bookmark>,
        deletes: Vec<BookmarkId>,
        collections: Option<Vec<Collection>>,
        catalog: Option<CatalogStore>,
        sync_state: Option<SyncState>,
    },
    Toast {
        id: EffectId,
        text: String,
        tone: Tone,
        /// A finished change's 復原 button, or an undo's 重做 (D46).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        action: Option<ToastAction>,
    },
    /// A dialog; answered with `Confirmed` or `Dismissed`. Focus starts on `cancel` when `danger`,
    /// on the dialog itself when `unasked`.
    Confirm {
        id: EffectId,
        title: String,
        tags: Vec<String>,
        lines: Vec<String>,
        note: Option<String>,
        confirm: String,
        cancel: String,
        danger: bool,
        /// Opened without the owner asking (a stopped batch, a lost catalog), so a key meant for
        /// something else must not answer it.
        unasked: bool,
    },
}

/// A toast's button: dispatch `Undo` (or `Redo` when `undo` is false) with `record`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToastAction {
    pub undo: bool,
    pub record: u64,
    pub label: String,
}

/// Undo steps kept in memory (D46, decision 2a).
pub const UNDO_DEPTH: usize = 50;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Auth {
    #[default]
    Missing,
    Set,
    Rejected,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// The one view (D134): the place, the row root, or neither (D146).
    #[default]
    Tree,
    Pivot,
    Inbox,
    Health,
}

/// The pivot shown (`Mode::Pivot`): the keyword and the row of its merged tree.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PivotAt {
    pub keyword: String,
    /// Case-folded segments below the keyword.
    pub path: Vec<String>,
    /// Rows closed in the merged tree; every other one is open.
    pub closed: BTreeSet<Vec<String>>,
}

/// What the owner is looking at.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub mode: Mode,
    pub tag: Option<TagPath>,
    /// The row root is selected. With no `tag` either, no place is, and every bookmark is listed.
    pub root: bool,
    /// The keywords, in the query grammar.
    pub query: String,
    /// The text search, as typed, and whether it is 精確.
    pub text: String,
    pub exact: bool,
    pub collection: Option<CollectionId>,
    pub open: BTreeSet<TagPath>,
    pub selection: BTreeSet<BookmarkId>,
    pub max_depth: usize,
    /// Subtree mode: the tree lists every bookmark of the shown tag's subtree.
    pub subtree: bool,
    pub pivot: Option<PivotAt>,
}

impl Default for View {
    fn default() -> Self {
        View {
            mode: Mode::Tree,
            tag: None,
            root: false,
            query: String::new(),
            text: String::new(),
            exact: false,
            collection: None,
            open: BTreeSet::new(),
            selection: BTreeSet::new(),
            max_depth: DEFAULT_MAX_DEPTH,
            subtree: false,
            pivot: None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    pub text: String,
    pub tone: Tone,
    /// A button label, for the token banner.
    pub action: Option<String>,
    /// Progress in percent of a first pull or a reconcile.
    pub meter: Option<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BatchView {
    /// "加 tag 閱讀/書：18 / 40"
    pub text: String,
    pub done: usize,
    pub total: usize,
    pub failed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FindingRow {
    pub check: String,
    pub action: String,
    pub note: Option<String>,
    pub finding: Finding,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HealthView {
    pub numbers: Numbers,
    pub findings: Vec<FindingRow>,
}

/// One saved query and how many bookmarks match it now, whatever the view's own query is.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SavedQuery {
    pub name: String,
    pub query: catalog::SavedFilter,
    pub count: u64,
    /// The place and the parts of the query that name no tag (`view.saved-query`); empty until the first pull ends.
    pub missing: Vec<String>,
}

/// Everything the host renders (spec §3.2).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Snapshot {
    pub effects: Vec<Effect>,
    pub auth: Auth,
    pub online: bool,
    pub can_edit: bool,
    pub status: Option<Line>,
    pub banner: Option<Line>,
    pub batch: Option<BatchView>,
    pub warning: Option<Warning>,
    pub view: View,
    pub query_error: Option<String>,
    /// The query as the search box shows it (D134).
    pub chips: Vec<crate::query::Chip>,
    /// Every bookmark within keywords, text and collection: the count of the tree's root.
    pub root_count: u64,
    /// Those of them in the subtree of the shown place, listed or not.
    pub matches: u64,
    pub tree: Vec<TreeRow>,
    /// The merged tree and contexts in the pivot view (`view.derived`).
    pub pivot: Option<Pivot>,
    pub keywords: Vec<KeywordRow>,
    /// The child tags of the shown tag or the row root, listed before its bookmarks under 只列這層 (D42);
    /// empty elsewhere. Pruned by the filter like the tree.
    pub folders: Vec<TreeRow>,
    pub list: Vec<Bookmark>,
    /// In subtree mode, for each bookmark of `list`, its tags below the shown tag, relative to it;
    /// empty for one tagged at the tag itself. Empty outside subtree mode.
    pub under: Vec<Vec<String>>,
    pub total: u64,
    pub inbox_count: u64,
    pub collections: Vec<CollectionRow>,
    /// Saved queries by name (`view.derived`).
    pub saved: Vec<SavedQuery>,
    pub health: Option<HealthView>,
    /// Tag catalog `note` length and its limit (settings, spec §8.7).
    pub catalog_used: usize,
    pub catalog_limit: usize,
    /// Times of the last full pull, delta and reconcile (settings, spec §8.7).
    pub sync: SyncState,
    /// About how many requests a reconcile takes now (the settings button).
    pub reconcile_calls: u64,
    /// The account's settings, a change shown at once while it is written (spec §8.10).
    pub settings: Settings,
    /// The language every string is in: the setting, else the browser's.
    pub lang: Lang,
}

#[derive(Clone, Debug)]
enum Pending {
    Run(Op),
    /// A stopped batch, kept by its own dialog (D88).
    Retry(Box<Batch>),
    Recreate,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Lane {
    Write,
    Read,
}

/// Two filters together; `None` filters nothing.
fn both(a: Option<RoaringBitmap>, b: Option<&RoaringBitmap>) -> Option<RoaringBitmap> {
    match (a, b) {
        (Some(a), Some(b)) => Some(a & b),
        (a, b) => a.or_else(|| b.cloned()),
    }
}

/// The bookmarks and how many tags inside `root`'s subtree they carry together
/// (`view.subtree-mode`): more tags than bookmarks asks first.
fn within_count(pool: &crate::pool::Pool, ids: &[BookmarkId], root: &TagPath) -> (usize, usize) {
    let ixs: BTreeSet<_> = ids.iter().filter_map(|&id| pool.ix_of(id)).collect();
    let tags = ixs
        .iter()
        .map(|&ix| crate::ops::tags_within(pool, ix, root).len())
        .sum();
    (ixs.len(), tags)
}

/// The headless app.
#[derive(Debug, Default)]
pub struct Session {
    backend: Backend,
    cache: Cache,
    now: u64,
    online: bool,
    auth: Auth,
    loaded: bool,
    writes: VecDeque<Job>,
    reads: VecDeque<Job>,
    inflight: Option<(EffectId, Lane)>,
    wait_until: Option<u64>,
    pending: BTreeMap<EffectId, Pending>,
    catalog_asked: bool,
    last_delta: u64,
    /// A sync stopped by an error waits until then, or until a focus (D84, D122).
    read_after: Option<u64>,
    error: Option<String>,
    view: View,
    outbox: Vec<Effect>,
    next_id: EffectId,
    /// The browser's languages, for 跟瀏覽器.
    languages: Vec<String>,
    /// A setting change shown before its catalog write lands.
    shown: Option<Settings>,
    /// Finished changes to undo, latest last, and undone ones to redo (D46).
    undos: Vec<Record>,
    redos: Vec<Record>,
    next_record: u64,
}

impl Session {
    pub fn new() -> Self {
        Session::default()
    }

    pub fn dispatch(&mut self, intent: Intent) -> Snapshot {
        s::set_lang(self.lang());
        self.handle(intent);
        self.pump();
        self.settle_settings();
        s::set_lang(self.lang());
        self.persist();
        self.ask_catalog();
        let mut snap = self.snapshot();
        snap.effects = std::mem::take(&mut self.outbox);
        snap
    }

    pub fn cache(&self) -> &Cache {
        &self.cache
    }

    /// The account's settings, with a change not yet written shown already.
    pub fn settings(&self) -> Settings {
        self.shown.unwrap_or(self.cache.settings())
    }

    /// The language of every string: the account's setting, else the browser's (spec §8.10).
    pub fn lang(&self) -> Lang {
        self.settings()
            .lang
            .unwrap_or_else(|| Lang::from_browser(&self.languages))
    }

    /// Drops the shown change once no settings batch is queued or stopped: it landed in the
    /// cache, or was dropped and the account's value shows again.
    fn settle_settings(&mut self) {
        let is_setting = |b: &Batch| matches!(b.op, Op::SetLang { .. } | Op::SetTheme { .. });
        let pending = self
            .writes
            .iter()
            .any(|j| matches!(j, Job::Batch(b) if is_setting(b)))
            || self.stopped().any(is_setting);
        if !pending {
            self.shown = None;
        }
    }

    /// The stopped batches, in the order their dialogs opened.
    fn stopped(&self) -> impl Iterator<Item = &Batch> {
        self.pending.values().filter_map(|p| match p {
            Pending::Retry(b) => Some(b.as_ref()),
            _ => None,
        })
    }

    fn id(&mut self) -> EffectId {
        self.next_id += 1;
        self.next_id
    }

    fn toast(&mut self, text: String, tone: Tone) {
        self.toast_with(text, tone, None);
    }

    fn toast_with(&mut self, text: String, tone: Tone, action: Option<ToastAction>) {
        let id = self.id();
        self.outbox.push(Effect::Toast {
            id,
            text,
            tone,
            action,
        });
    }

    /// ⌘Z or ⇧⌘Z (D46): the latest record runs as a `Restore` op, confirmed when large.
    fn restore(&mut self, undo: bool, want: Option<u64>) {
        let stack = if undo { &self.undos } else { &self.redos };
        let Some(top) = stack.last() else {
            let text = if undo {
                s::nothing_to_undo()
            } else {
                s::nothing_to_redo()
            };
            return self.toast(text.into(), Tone::Info);
        };
        if want.is_some_and(|w| w != top.id) {
            return self.toast(s::undo_not_latest().into(), Tone::Warn);
        }
        if !self.writes.is_empty() {
            return self.toast(s::undo_busy().into(), Tone::Warn);
        }
        let record = Box::new(top.clone());
        self.run(Op::Restore { record, undo });
    }

    /// A refused undo drops its record, so the next ⌘Z reaches the step below (D46).
    fn drop_record(&mut self, op: &Op, r: &Refusal) {
        if let (Op::Restore { record, .. }, Refusal::Changed { .. }) = (op, r) {
            self.undos.retain(|x| x.id != record.id);
            self.redos.retain(|x| x.id != record.id);
        }
    }

    /// A finished batch's record goes on the undo stack; a finished undo moves its record to
    /// the redo stack and back. The toast's button for what can be undone or redone next.
    fn recorded(&mut self, op: &Op, kept: Option<&Record>, text: &str) -> Option<ToastAction> {
        match op {
            Op::Restore { record, undo } => {
                let (from, to) = if *undo {
                    (&mut self.undos, &mut self.redos)
                } else {
                    (&mut self.redos, &mut self.undos)
                };
                let i = from.iter().position(|r| r.id == record.id)?;
                to.push(from.remove(i));
                let label = if *undo {
                    s::redo_button()
                } else {
                    s::undo_button()
                };
                Some(ToastAction {
                    undo: !undo,
                    record: record.id,
                    label: label.into(),
                })
            }
            Op::SetLang { .. } | Op::SetTheme { .. } => None,
            _ => {
                self.redos.clear();
                let mut r = kept?.clone();
                self.next_record += 1;
                r.id = self.next_record;
                r.label = text.to_string();
                self.undos.push(r);
                if self.undos.len() > UNDO_DEPTH {
                    self.undos.remove(0);
                }
                Some(ToastAction {
                    undo: true,
                    record: self.next_record,
                    label: s::undo_button().into(),
                })
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn confirm(
        &mut self,
        pending: Pending,
        title: String,
        tags: Vec<String>,
        lines: Vec<String>,
        note: Option<String>,
        confirm: &str,
        cancel: &str,
        danger: bool,
    ) {
        let id = self.id();
        let unasked = matches!(pending, Pending::Retry(_) | Pending::Recreate);
        self.pending.insert(id, pending);
        self.outbox.push(Effect::Confirm {
            id,
            title,
            tags,
            lines,
            note,
            confirm: confirm.into(),
            cancel: cancel.into(),
            danger,
            unasked,
        });
    }

    /// Whether requests go out.
    fn connected(&self) -> bool {
        self.loaded && self.online && self.auth == Auth::Set
    }

    /// Writes also wait for the first pull: a tag operation over part of the bookmarks would miss
    /// the rest (D84).
    fn can_edit(&self) -> bool {
        self.connected() && self.cache.sync_state().last_pull.is_some()
    }

    fn time(&mut self, now: u64) {
        self.now = self.now.max(now);
    }

    fn handle(&mut self, intent: Intent) {
        match intent {
            Intent::Load {
                now,
                has_token,
                online,
                bookmarks,
                collections,
                catalog,
                sync,
            } => {
                self.time(now);
                self.cache = Cache::load(bookmarks, collections, catalog, sync);
                self.auth = if has_token { Auth::Set } else { Auth::Missing };
                self.online = online;
                self.loaded = true;
                self.start();
            }
            Intent::TokenSaved { now } => {
                self.time(now);
                self.auth = Auth::Set;
                self.error = None;
                self.start();
            }
            Intent::SignOut => {
                let next_id = self.next_id;
                *self = Session {
                    next_id,
                    languages: std::mem::take(&mut self.languages),
                    loaded: true,
                    online: self.online,
                    ..Session::default()
                };
            }
            Intent::Online { now, online } => {
                self.time(now);
                self.online = online;
                if online {
                    self.read_after = None;
                    self.queue_delta();
                    self.queue_daily();
                }
            }
            Intent::Focus { now } | Intent::SyncNow { now } => {
                self.time(now);
                self.read_after = None;
                self.queue_delta();
                self.queue_daily();
            }
            Intent::Tick { now } => {
                self.time(now);
                if self.reads.is_empty()
                    && self.writes.is_empty()
                    && self.now.saturating_sub(self.last_delta) >= DELTA_EVERY_MS
                {
                    self.queue_delta();
                    self.queue_daily();
                }
            }
            Intent::ReconcileNow { now } => {
                self.time(now);
                self.read_after = None;
                if !self.reads.iter().any(|j| matches!(j, Job::FullPass(_))) {
                    self.reads
                        .push_back(Job::FullPass(FullPass::reconcile(&iso(self.now))));
                }
            }
            Intent::Response {
                now,
                id,
                status,
                headers,
                body,
            } => {
                self.time(now);
                self.answer(
                    id,
                    Ok(Response {
                        status,
                        headers,
                        body,
                    }),
                );
            }
            Intent::NetworkError { now, id } => {
                self.time(now);
                self.answer(id, Err(SyncError::Network));
            }
            Intent::Held { now, id } => {
                self.time(now);
                if self.inflight.is_some_and(|(want, _)| want == id) {
                    self.inflight = None;
                    self.reread();
                }
            }
            Intent::PersistFailed { message, .. } => {
                self.toast(s::persist_failed(&message), Tone::Danger)
            }
            Intent::Confirmed { now, id } => {
                self.time(now);
                match self.pending.remove(&id) {
                    Some(Pending::Run(op)) if self.can_edit() => self.enqueue(op),
                    Some(Pending::Run(_)) => self.toast(s::read_only().into(), Tone::Warn),
                    Some(Pending::Retry(mut b)) => {
                        b.retry(&self.cache, &iso(self.now));
                        self.writes.push_back(Job::Batch(b));
                    }
                    // Unless a sync found it again while the dialog was open.
                    Some(Pending::Recreate)
                        if self.cache.warning() != Some(&Warning::CatalogLost) => {}
                    Some(Pending::Recreate) => {
                        self.writes.push_back(Job::Catalog(CatalogJob::recreate()))
                    }
                    None => {}
                }
            }
            Intent::Dismissed { id } => {
                // 稍後 on a stopped batch drops it: the rest stays undone, nothing retries (§7.5).
                self.pending.remove(&id);
            }
            Intent::Run { now, op } => {
                self.time(now);
                self.run(op);
            }
            Intent::Undo { now, record } => {
                self.time(now);
                self.restore(true, record);
            }
            Intent::Redo { now, record } => {
                self.time(now);
                self.restore(false, record);
            }
            Intent::ShowTree { tag, root } => {
                if let Some(t) = &tag {
                    let mut p = t.parent();
                    while let Some(q) = p {
                        p = q.parent();
                        self.view.open.insert(q);
                    }
                }
                let root = root && tag.is_none();
                self.navigate(Mode::Tree, tag);
                self.view.root = root;
            }
            Intent::ShowPivot { keyword, path } => {
                let closed = match self.view.pivot.take() {
                    Some(at) if at.keyword == keyword => at.closed,
                    _ => BTreeSet::new(),
                };
                self.navigate(Mode::Pivot, None);
                self.view.pivot = Some(PivotAt {
                    keyword,
                    path,
                    closed,
                });
            }
            Intent::TogglePivot { path } => {
                if let Some(at) = &mut self.view.pivot
                    && !at.closed.remove(&path)
                {
                    at.closed.insert(path);
                }
            }
            Intent::ShowInbox => self.navigate(Mode::Inbox, None),
            Intent::ShowHealth => self.navigate(Mode::Health, None),
            Intent::ToggleOpen { tag } => {
                if !self.view.open.remove(&tag) {
                    self.view.open.insert(tag);
                }
            }
            Intent::OpenAll { on } => {
                let pool = &self.cache.pool;
                self.view.open = pool
                    .live_nodes()
                    .filter(|&n| on && pool.has_children(n))
                    .map(|n| pool.path(n))
                    .collect();
            }
            Intent::SetQuery { query } => self.view.query = query,
            Intent::SetKeyword { name, mark } => {
                self.view.query = crate::query::set_keyword(&self.view.query, &name, mark);
            }
            Intent::DropTerm { term } => {
                self.view.query = crate::query::drop_term(&self.view.query, &term);
            }
            Intent::SetText { text, exact } => {
                self.view.text = text;
                self.view.exact = exact;
            }
            Intent::ClearFilters => {
                self.view.query.clear();
                self.view.text.clear();
            }
            Intent::SetSubtree { on } => self.view.subtree = on,
            Intent::SetCollection { id } => self.view.collection = id,
            Intent::Select { ids } => self.view.selection = ids.into_iter().collect(),
            Intent::SetMaxDepth { depth } => self.view.max_depth = depth.max(1),
            Intent::Locale { languages } => self.languages = languages,
        }
    }

    /// After a rename, move or merge, the shown tag and the open tags follow to the new path, and
    /// the new path's ancestors open so it stays in view.
    fn follow(&mut self, from: &TagPath, to: &TagPath) {
        let moved = |p: &TagPath| {
            if p.starts_with(from) {
                p.rebase(from, to)
            } else {
                p.clone()
            }
        };
        self.view.open = self.view.open.iter().map(moved).collect();
        if let Some(t) = self.view.tag.as_ref().map(moved) {
            let mut p = t.parent();
            while let Some(q) = p {
                p = q.parent();
                self.view.open.insert(q);
            }
            self.view.tag = Some(t);
        }
    }

    /// After a keyword is renamed everywhere: the place, the open tags and the picked keyword.
    fn follow_keyword(&mut self, name: &str, to: &str) {
        let v = &mut self.view;
        v.open = v.open.iter().map(|p| p.rename_all(name, to)).collect();
        v.tag = v.tag.as_ref().map(|p| p.rename_all(name, to));
        let key = crate::path::fold(name);
        let marks = crate::query::marks(&v.query);
        if let Some((_, mark)) = marks.into_iter().find(|(k, _)| k == &key) {
            v.query = crate::query::set_keyword(&v.query, name, crate::query::Mark::None);
            v.query = crate::query::set_keyword(&v.query, to, mark);
        }
    }

    fn navigate(&mut self, mode: Mode, tag: Option<TagPath>) {
        self.view.mode = mode;
        self.view.tag = tag;
        self.view.root = false;
        if mode != Mode::Pivot {
            self.view.pivot = None;
        }
        self.view.selection.clear();
    }

    /// On load or a new token: the first pull, or a delta (and a reconcile when due).
    fn start(&mut self) {
        if !self.loaded || self.auth != Auth::Set {
            return;
        }
        let now = iso(self.now);
        if self.cache.sync_state().last_pull.is_none() {
            if !self
                .reads
                .iter()
                .any(|j| matches!(j, Job::FullPass(f) if f.is_first()))
            {
                self.reads
                    .push_back(Job::FullPass(FullPass::first_pull(&now)));
            }
            return;
        }
        self.push_delta(Delta::at_start(&self.cache, &now));
        if self.cache.reconcile_due(&now)
            && !self.reads.iter().any(|j| matches!(j, Job::FullPass(_)))
        {
            self.reads
                .push_back(Job::FullPass(FullPass::reconcile(&now)));
        }
    }

    fn queue_delta(&mut self) {
        self.push_delta(Delta::new(&self.cache, &iso(self.now)));
    }

    fn push_delta(&mut self, delta: Option<Delta>) {
        if !self.loaded
            || self.auth != Auth::Set
            || self.reads.iter().any(|j| matches!(j, Job::Delta(_)))
        {
            return;
        }
        if let Some(d) = delta {
            self.reads.push_back(Job::Delta(d));
            self.last_delta = self.now;
        }
    }

    /// The day's first reconcile for an app left open (D97): only it sees permanent deletes. A
    /// failed one leaves the time of the last, so the next delta brings it again.
    fn queue_daily(&mut self) {
        let now = iso(self.now);
        if self.loaded
            && self.auth == Auth::Set
            && self.cache.sync_state().last_pull.is_some()
            && self.cache.reconcile_day(&now)
            && !self.reads.iter().any(|j| matches!(j, Job::FullPass(_)))
        {
            self.reads
                .push_back(Job::FullPass(FullPass::reconcile(&now)));
        }
    }

    /// Tells of the bookmarks a batch skipped because they were deleted for good elsewhere (D97).
    /// An undo's own record forgets them too, or its redo would be refused.
    fn report_gone(&mut self, b: &mut Batch) {
        let gone = b.take_gone();
        if gone.is_empty() {
            return;
        }
        if let Op::Restore { record, .. } = &b.op {
            for r in self.undos.iter_mut().chain(&mut self.redos) {
                if r.id == record.id {
                    gone.iter().for_each(|id| r.forget(*id));
                }
            }
        }
        self.toast(s::gone(&b.op, gone.len()), Tone::Warn);
    }

    fn enqueue(&mut self, op: Op) {
        let b = Batch::new(op, &self.cache, &iso(self.now));
        self.writes.push_back(Job::Batch(Box::new(b)));
    }

    /// Plans against the cache: refused with a toast, confirmed first, or queued.
    fn run(&mut self, op: Op) {
        if !self.can_edit() {
            return self.toast(s::read_only().into(), Tone::Warn);
        }
        let setting = match op {
            Op::SetLang { lang } => Some(Setting::Lang(lang)),
            Op::SetTheme { theme } => Some(Setting::Theme(theme)),
            _ => None,
        };
        if let Some(st) = setting {
            let mut next = self.settings();
            st.apply(&mut next);
            if next != self.settings() {
                self.shown = Some(next);
                self.enqueue(op);
            }
            return;
        }
        let pool = &self.cache.pool;
        let edit = match plan(pool, &op) {
            // An undo whose state is already back (put back by hand) is done at once.
            Ok(e) if e.is_empty() && matches!(op, Op::Restore { .. }) => {
                let text = s::done(&op, &e);
                let action = self.recorded(&op, None, &text);
                return self.toast_with(text, Tone::Info, action);
            }
            Ok(e) if e.is_empty() => return,
            Ok(e) => e,
            Err(r) => {
                self.drop_record(&op, &r);
                return self.toast(r.message(), Tone::Danger);
            }
        };
        let calls = plan_calls(self.backend.caps(), pool, &op, &edit);
        let est = estimate(&self.backend, &calls);
        let large = est.requests > ESTIMATE_OVER;
        let note = s::calls_note(&op, est.requests, est.catalog, est.seconds, large);
        match &op {
            Op::DeleteTag { tag } => {
                let subtags: Vec<String> = pool
                    .live_nodes()
                    .map(|n| pool.path(n))
                    .filter(|p| p.starts_with(tag) && p != tag)
                    .map(|p| p.format())
                    .collect();
                let mut lines = Vec::new();
                if !subtags.is_empty() {
                    lines.push(s::with_subtags().to_string());
                }
                lines.push(s::delete_tag_counts(edit.tags.len(), edit.to_inbox));
                lines.push(s::bookmarks_kept().into());
                let title = s::delete_tag_title(&tag.format());
                self.confirm(
                    Pending::Run(op),
                    title,
                    subtags,
                    lines,
                    Some(note),
                    s::delete_tag(),
                    s::cancel(),
                    true,
                );
            }
            Op::CleanupEmpty => {
                let empty = crate::ops::empty_tags(pool);
                let entries = pool.entries();
                let described = empty
                    .iter()
                    .filter(|p| entries.get(p).is_some_and(|e| e.description.is_some()))
                    .count();
                let chips = empty.iter().map(|p| p.format()).collect();
                let lines = match described {
                    0 => Vec::new(),
                    n => vec![s::cleanup_described(n)],
                };
                let title = s::cleanup_title(empty.len());
                self.confirm(
                    Pending::Run(op),
                    title,
                    chips,
                    lines,
                    Some(note),
                    s::cleanup(),
                    s::cancel(),
                    true,
                );
            }
            // Listed every time (`op.rename-keyword`): the picked filters do not narrow it.
            Op::RenameKeyword { name, to } => {
                let key = crate::path::fold(name);
                let mut tags: Vec<TagPath> = pool
                    .live_nodes()
                    .filter(|&n| crate::path::fold(pool.segment(n)) == key)
                    .map(|n| pool.path(n))
                    .collect();
                tags.sort();
                let title = s::rename_keyword_title(name, to.trim());
                let lines = vec![s::rename_keyword_counts(tags.len(), edit.tags.len())];
                let chips = tags.iter().map(TagPath::format).collect();
                self.confirm(
                    Pending::Run(op),
                    title,
                    chips,
                    lines,
                    Some(note),
                    s::rename_all(),
                    s::cancel(),
                    false,
                );
            }
            // Confirmed every time (D45); kept with undo in place (D46, owner decision 3a).
            Op::LinkFolder { tag, parent } => {
                let to = crate::ops::link_target(tag, parent.as_ref());
                let chips: Vec<String> = pool
                    .live_nodes()
                    .map(|n| pool.path(n))
                    .filter(|p| p.starts_with(tag))
                    .map(|p| p.rebase(tag, &to).format())
                    .collect();
                let lines = vec![
                    s::link_folder_counts(edit.tags.len(), chips.len()),
                    s::source_kept().into(),
                ];
                let title = s::link_folder_title(&tag.format(), &to.format());
                self.confirm(
                    Pending::Run(op),
                    title,
                    chips,
                    lines,
                    Some(note),
                    s::link(),
                    s::cancel(),
                    false,
                );
            }
            // Several picks (D55): deleting tags or linking folders is confirmed as for one.
            Op::Group { ops }
                if ops
                    .iter()
                    .any(|o| matches!(o, Op::DeleteTag { .. } | Op::LinkFolder { .. })) =>
            {
                let parts = crate::ops::group_parts(ops);
                let delete = parts.iter().any(|o| matches!(o, Op::DeleteTag { .. }));
                let chips: Vec<String> = parts
                    .iter()
                    .flat_map(|o| match o {
                        Op::DeleteTag { tag } => pool
                            .live_nodes()
                            .map(|n| pool.path(n))
                            .filter(|p| p.starts_with(tag))
                            .map(|p| p.format())
                            .collect(),
                        Op::LinkFolder { tag, parent } => {
                            let to = crate::ops::link_target(tag, parent.as_ref());
                            pool.live_nodes()
                                .map(|n| pool.path(n))
                                .filter(|p| p.starts_with(tag))
                                .map(|p| p.rebase(tag, &to).format())
                                .collect()
                        }
                        _ => Vec::new(),
                    })
                    .collect();
                let title = s::batch_title(&op, edit.tags.len());
                let (lines, yes) = if delete {
                    (
                        vec![
                            s::delete_tag_counts(edit.tags.len(), edit.to_inbox),
                            s::bookmarks_kept().into(),
                        ],
                        s::delete_tag(),
                    )
                } else {
                    (
                        vec![
                            s::link_folder_counts(edit.tags.len(), chips.len()),
                            s::source_kept().into(),
                        ],
                        s::link(),
                    )
                };
                self.confirm(
                    Pending::Run(op),
                    title,
                    chips,
                    lines,
                    Some(note),
                    yes,
                    s::cancel(),
                    delete,
                );
            }
            Op::DeleteBookmarks { ids } => {
                let mut lines: Vec<String> = ids
                    .iter()
                    .take(3)
                    .filter_map(|id| pool.get(*id))
                    .map(|b| b.title.clone())
                    .collect();
                lines.push(s::to_trash().into());
                let title = s::delete_bookmarks_title(ids.len());
                let note = large.then_some(note);
                self.confirm(
                    Pending::Run(op),
                    title,
                    Vec::new(),
                    lines,
                    note,
                    s::delete(),
                    s::cancel(),
                    true,
                );
            }
            Op::MoveWithin { ids, root, .. } | Op::RemoveWithin { ids, root }
                if large || {
                    let (n, t) = within_count(pool, ids, root);
                    t > n
                } =>
            {
                let (n, tags) = within_count(pool, ids, root);
                let ixs: BTreeSet<_> = ids.iter().filter_map(|&id| pool.ix_of(id)).collect();
                let inside: BTreeSet<TagPath> = ixs
                    .iter()
                    .flat_map(|&ix| crate::ops::tags_within(pool, ix, root))
                    .collect();
                let chips = inside.iter().map(|p| p.format()).collect();
                let (title, lines, yes, danger) = match &op {
                    Op::MoveWithin { to, .. } => (
                        s::move_within_title(n, tags),
                        vec![s::move_within_line(&to.format())],
                        s::move_(),
                        false,
                    ),
                    _ => (
                        s::remove_within_title(&root.format(), n),
                        vec![
                            s::remove_within_counts(tags, edit.to_inbox),
                            s::bookmarks_kept().into(),
                        ],
                        s::take_out(),
                        true,
                    ),
                };
                self.confirm(
                    Pending::Run(op),
                    title,
                    chips,
                    lines,
                    Some(note),
                    yes,
                    s::cancel(),
                    danger,
                );
            }
            _ if large => {
                let title = s::batch_title(&op, edit.tags.len());
                self.confirm(
                    Pending::Run(op),
                    title,
                    Vec::new(),
                    Vec::new(),
                    Some(note),
                    s::start(),
                    s::cancel(),
                    false,
                );
            }
            _ => self.enqueue(op),
        }
    }

    fn answer(&mut self, id: EffectId, r: Result<Response, SyncError>) {
        let Some((want, lane)) = self.inflight else {
            return;
        };
        if want != id {
            return;
        }
        self.inflight = None;
        let q = match lane {
            Lane::Write => &mut self.writes,
            Lane::Read => &mut self.reads,
        };
        let Some(job) = q.front_mut() else { return };
        let result = r.and_then(|resp| job.receive(&self.backend, &mut self.cache, &resp));
        if let Err(e) = result {
            self.job_error(lane, e);
        }
    }

    /// A job's error: a 429 waits, and a sync goes on later from the same page: the first pull after
    /// any error (D84), the others after one that may pass (D122). Anything else ends the job (a
    /// batch is kept for a retry).
    fn job_error(&mut self, lane: Lane, e: SyncError) {
        if let Some(reset) = e.retry_at() {
            let at = reset.map(|r| r * 1000).unwrap_or(0);
            self.wait_until = Some(at.max(self.now + 1000));
            return;
        }
        if matches!(
            e,
            SyncError::Backend {
                error: crate::backend::BackendError::Unauthorized
            }
        ) {
            self.auth = Auth::Rejected;
        }
        if lane == Lane::Read
            && self.auth != Auth::Rejected
            && (e.passing() || matches!(self.reads.front(), Some(Job::FullPass(f)) if f.is_first()))
        {
            self.error = Some(e.message());
            self.read_after = Some(self.now + READ_RETRY_MS);
            return;
        }
        let job = match lane {
            Lane::Write => self.writes.pop_front(),
            Lane::Read => self.reads.pop_front(),
        };
        match job {
            Some(Job::Batch(b)) if b.calls().is_empty() => {
                if let SyncError::Refused { refusal } = &e {
                    self.drop_record(&b.op, refusal);
                }
                self.toast(e.message(), Tone::Danger)
            }
            Some(Job::Batch(b)) => self.stop(b, &e),
            Some(Job::Catalog(_)) => {
                self.catalog_asked = false;
                self.toast(e.message(), Tone::Danger);
            }
            Some(_) if self.auth == Auth::Rejected => {}
            Some(_) => self.error = Some(e.message()),
            None => {}
        }
    }

    /// A batch stopped at its first failure (page 42): what is done, what is left, retry.
    fn stop(&mut self, mut b: Box<Batch>, e: &SyncError) {
        self.report_gone(&mut b);
        let left = b.bookmarks_left();
        let done = b.bookmarks() - left;
        let reason = e.message();
        let first = match b.remaining().first() {
            Some(Call::Update { id, .. } | Call::Delete { id } | Call::Edit { id, .. }) => self
                .cache
                .pool
                .get(*id)
                .map(|r| r.title.clone())
                .filter(|t| !t.is_empty()),
            // A bulk call over one bookmark names it too (D24).
            Some(
                Call::AppendTag { ids, .. }
                | Call::RenameTag { ids, .. }
                | Call::DeleteTags { ids, .. },
            ) if ids.len() == 1 => self
                .cache
                .pool
                .get(ids[0])
                .map(|r| r.title.clone())
                .filter(|t| !t.is_empty()),
            Some(Call::Create { bookmark: n }) => Some(if n.title.is_empty() {
                n.link.clone()
            } else {
                n.title.clone()
            }),
            _ => None,
        };
        // A network error may have landed with only its response lost (D18).
        let lines = if matches!(e, SyncError::Network) {
            vec![
                first.map_or_else(
                    || s::unsure_reason(&reason),
                    |t| s::unsure_item(&t, &reason),
                ),
                s::unsure_counts(&b.op, done, left),
            ]
        } else {
            vec![
                first.map_or_else(
                    || s::failed_reason(&reason),
                    |t| s::failed_item(&t, &reason),
                ),
                s::failed_counts(&b.op, done, left),
            ]
        };
        let title = s::failed_title(&b.op, done + 1);
        let note = Some(s::calls_about(cost(b.remaining())));
        let retry = s::retry_rest(left);
        self.confirm(
            Pending::Retry(b),
            title,
            Vec::new(),
            lines,
            note,
            &retry,
            s::later(),
            false,
        );
    }

    /// The next write waits: what it read is old by the time it goes out (D113).
    fn reread(&mut self) {
        if let Some(job) = self.writes.front_mut() {
            job.reread();
        }
    }

    /// Sends the next request: writes before background reads (spec §7.4), one at a time.
    fn pump(&mut self) {
        if self.inflight.is_some() {
            return;
        }
        if !self.connected() || self.wait_until.is_some_and(|w| self.now < w) {
            self.reread();
            return;
        }
        self.wait_until = None;
        loop {
            let lane = if !self.writes.is_empty() {
                Lane::Write
            } else if !self.reads.is_empty() {
                Lane::Read
            } else {
                return;
            };
            if lane == Lane::Read {
                if self.read_after.is_some_and(|t| self.now < t) {
                    return;
                }
                self.read_after = None;
                self.error = None;
            }
            let q = match lane {
                Lane::Write => &mut self.writes,
                Lane::Read => &mut self.reads,
            };
            let job = q.front_mut().expect("lane is not empty");
            match job.next(&self.backend, &self.cache) {
                Ok(Some(r)) => {
                    let id = self.id();
                    self.outbox.push(Effect::Request {
                        id,
                        base_url: self.backend.base_url().into(),
                        method: r.method,
                        path: r.path,
                        query: r.query,
                        body: r.body,
                    });
                    self.inflight = Some((id, lane));
                    return;
                }
                Ok(None) => {
                    let mut done = q.pop_front();
                    if let Some(Job::Batch(b)) = &mut done {
                        self.report_gone(b);
                    }
                    if let Some(Job::Batch(b)) = &done
                        && let Some(e) = b.edit().filter(|e| !e.is_empty())
                    {
                        let text = s::done(&b.op, e);
                        let action = self.recorded(&b.op, b.record(), &text);
                        self.toast_with(text, Tone::Info, action);
                        if let Op::RenameKeyword { name, to } = &b.op {
                            self.follow_keyword(name, &crate::path::normalize_segment(to));
                        }
                        for (from, to) in subtree_moves(&b.op) {
                            self.follow(&from, &to);
                        }
                        let parts = match &b.op {
                            Op::Group { ops } => ops.iter().collect(),
                            op => vec![op],
                        };
                        for op in parts {
                            if let Op::DeleteTag { tag } = op
                                && self.view.tag.as_ref().is_some_and(|t| t.starts_with(tag))
                            {
                                self.view.tag = tag.parent();
                                self.view.root = self.view.tag.is_none();
                            }
                        }
                    }
                    if matches!(done, Some(Job::FullPass(_) | Job::Delta(_))) {
                        self.error = None;
                        self.catalog_asked = false;
                    }
                }
                Err(e) => self.job_error(lane, e),
            }
        }
    }

    fn persist(&mut self) {
        let d = self.cache.take_dirty();
        if d == Dirty::default() {
            return;
        }
        let (mut upserts, mut deletes) = (Vec::new(), Vec::new());
        for id in d.bookmarks {
            match self.cache.record(id) {
                Some(r) => upserts.push(r.clone()),
                None => deletes.push(id),
            }
        }
        let id = self.id();
        self.outbox.push(Effect::Persist {
            id,
            upserts,
            deletes,
            collections: d
                .collections
                .then(|| self.cache.collections().cloned().collect()),
            catalog: d.catalog.then(|| self.cache.catalog_store()),
            sync_state: d.sync.then(|| self.cache.sync_state().clone()),
        });
    }

    /// A lost catalog asks once per sync (page 42: "稍後的話，下次同步會再問"), never with a dialog
    /// already open (D90).
    fn ask_catalog(&mut self) {
        let recreating = self.writes.iter().any(|j| matches!(j, Job::Catalog(_)));
        if self.cache.warning() != Some(&Warning::CatalogLost) || recreating {
            return;
        }
        // A sync that ends under an open dialog counts as asked, so 稍後 does not reopen it.
        let open = self
            .pending
            .values()
            .any(|p| matches!(p, Pending::Recreate));
        if std::mem::replace(&mut self.catalog_asked, true) || open {
            return;
        }
        let title = s::catalog_lost_title().to_string();
        let lines = s::catalog_lost_body().to_vec();
        let note = Some(s::calls_count(2));
        self.confirm(
            Pending::Recreate,
            title,
            Vec::new(),
            lines,
            note,
            s::rebuild(),
            s::later(),
            false,
        );
    }

    fn first_pull(&self) -> Option<&FullPass> {
        self.reads.iter().find_map(|j| match j {
            Job::FullPass(f) if f.is_first() => Some(f),
            _ => None,
        })
    }

    fn lines(&self) -> (Option<Line>, Option<Line>) {
        let line = |text: String, tone| Line {
            text,
            tone,
            action: None,
            meter: None,
        };
        let pulling = self.first_pull();
        let status = if self.auth == Auth::Missing {
            Some(line(s::status_not_connected().into(), Tone::Info))
        } else if !self.online {
            Some(line(s::status_offline().into(), Tone::Warn))
        } else if let Some(w) = self.wait_until.filter(|w| *w > self.now) {
            Some(line(
                s::status_rate_limited((w - self.now).div_ceil(1000)),
                Tone::Warn,
            ))
        } else if let Some(e) = &self.error {
            Some(line(e.clone(), Tone::Danger))
        } else if pulling.is_some() {
            Some(line(s::status_first_pull().into(), Tone::Info))
        } else if self.inflight.is_some() {
            // How far a reconcile is, which the phone shows (D123).
            let meter = match self.reads.front() {
                Some(Job::FullPass(f)) if self.writes.is_empty() => f.percent(),
                _ => None,
            };
            Some(Line {
                meter,
                ..line(s::status_syncing().into(), Tone::Info)
            })
        } else {
            None
        };
        let banner = if self.auth == Auth::Rejected {
            Some(Line {
                text: s::banner_token_rejected().into(),
                tone: Tone::Danger,
                action: Some(s::banner_token_action().into()),
                meter: None,
            })
        } else {
            pulling.map(|f| {
                let left = f.total.unwrap_or(0).saturating_sub(f.loaded as u64);
                let seconds = left.div_ceil(crate::backend::PER_PAGE as u64).div_ceil(2);
                Line {
                    meter: f.percent(),
                    ..line(
                        s::banner_first_pull(f.loaded as u64, f.total, seconds),
                        Tone::Info,
                    )
                }
            })
        };
        (status, banner)
    }

    fn batch_view(&self) -> Option<BatchView> {
        let (b, failed) = match self.writes.front() {
            Some(Job::Batch(b)) => (b.as_ref(), false),
            _ => (self.stopped().next()?, true),
        };
        let total = b.bookmarks();
        let done = total - b.bookmarks_left();
        Some(BatchView {
            text: s::progress(&b.op, done, total),
            done,
            total,
            failed,
        })
    }

    /// The cached bookmarks with these ids, in that order (a health finding's bookmarks).
    pub fn bookmarks(&self, ids: &[BookmarkId]) -> Vec<Bookmark> {
        ids.iter()
            .filter_map(|id| self.cache.pool.get(*id).cloned())
            .collect()
    }

    /// Bookmarks whose link matches `link` after `health::normalize_url` (spec §8.5): the add
    /// form shows them before saving. Empty for an empty link.
    pub fn duplicates(&self, link: &str) -> Vec<Bookmark> {
        let link = link.trim();
        if link.is_empty() {
            return Vec::new();
        }
        let key = health::normalize_url(link);
        let pool = &self.cache.pool;
        let mut out: Vec<Bookmark> = pool
            .records()
            .filter(|(ix, b)| pool.alive().contains(*ix) && health::normalize_url(&b.link) == key)
            .map(|(_, b)| b.clone())
            .collect();
        out.sort_by_key(|b| b.id);
        out
    }

    /// Why a typed tag path is refused (spec §8.9), or `None` when it may be sent.
    pub fn tag_refusal(&self, text: &str) -> Option<String> {
        s::set_lang(self.lang());
        crate::ops::path_refusal(&self.cache.pool, text)
    }

    /// Tag-picker completions for `text` (spec §8.3); `places` leaves the plain tags out.
    pub fn complete(
        &self,
        text: &str,
        places: bool,
        limit: usize,
    ) -> Vec<crate::views::Completion> {
        crate::views::complete(&self.cache.pool, text, places, limit)
    }

    /// The backup file of spec §8.7 (`wenmarks-export-YYYYMMDD.json`): every bookmark in the
    /// cache by id (the meta raindrop left out), the collections, and the Tag catalog's JSON. The
    /// token never reaches the core, so it cannot be in the file.
    pub fn export(&self, now: u64) -> String {
        let pool = &self.cache.pool;
        let mut bookmarks: Vec<&Bookmark> = pool
            .records()
            .filter(|(ix, _)| pool.alive().contains(*ix))
            .map(|(_, b)| b)
            .collect();
        bookmarks.sort_by_key(|b| b.id);
        let note = catalog::serialize(&pool.entries(), &self.cache.settings(), pool.queries());
        let catalog: Value = serde_json::from_str(&note).expect("the catalog serializes as JSON");
        let file = serde_json::json!({
            "version": 1,
            "exported": iso(now),
            "bookmarks": bookmarks,
            "collections": self.cache.collections().collect::<Vec<_>>(),
            "catalog": catalog,
        });
        serde_json::to_string_pretty(&file).expect("the export serializes")
    }

    /// The bookmarks at or below a tag; none when it is gone.
    fn subtree(&self, tag: &TagPath) -> RoaringBitmap {
        let pool = &self.cache.pool;
        pool.find(tag)
            .map(|n| pool.sub(n).clone())
            .unwrap_or_default()
    }

    /// How many bookmarks a saved query matches, its place's subtree included. A place that is gone
    /// has none.
    fn saved_count(&self, kept: &catalog::SavedFilter) -> u64 {
        let pool = &self.cache.pool;
        let Ok(mut set) = query(pool, &kept.q) else {
            return 0;
        };
        if let Some(place) = &kept.place {
            set &= self.subtree(place);
        }
        if let Some(found) = crate::text::search(pool, &kept.text, kept.exact) {
            set &= found;
        }
        set.len()
    }

    /// Keywords offered while a text is typed (D134). They count what picking one would leave: the
    /// place, the keywords and the collection, without that text.
    pub fn suggest(&self, text: &str, limit: usize) -> Vec<views::Completion> {
        let pool = &self.cache.pool;
        let v = &self.view;
        let set = query(pool, &v.query).unwrap_or_else(|_| pool.alive().clone());
        let mut within = views::in_collection(pool, &set, v.collection);
        if let (Mode::Tree, Some(t)) = (v.mode, &v.tag) {
            within &= self.subtree(t);
        }
        views::suggest(pool, &within, text, &v.query, limit)
    }

    /// The view state without effects (also what `snapshot()` gives the host on demand).
    pub fn snapshot(&self) -> Snapshot {
        s::set_lang(self.lang());
        let pool = &self.cache.pool;
        let v = &self.view;
        let mut query_error = None;
        let mut asked = match query(pool, &v.query) {
            _ if v.query.trim().is_empty() => None,
            Ok(set) => Some(set),
            Err(e) => {
                query_error = Some(s::query_error(&e));
                None
            }
        };
        if let Some(found) = crate::text::search(pool, &v.text, v.exact) {
            asked = both(asked, Some(&found));
        }
        // Each count leaves out its own kind of filter (D2, D134): `filter` the place, the facet the
        // collection.
        let filter = match v.collection {
            None => asked.clone(),
            Some(_) => Some(views::in_collection(
                pool,
                asked.as_ref().unwrap_or(pool.alive()),
                v.collection,
            )),
        };
        let f = filter.as_ref();
        let (pivot, pivot_list) = match &v.pivot {
            Some(at) if v.mode == Mode::Pivot => {
                let (p, list) = views::pivot(pool, &at.keyword, &at.path, &at.closed, f);
                (Some(p), list)
            }
            _ => (None, Vec::new()),
        };
        let place = match (&pivot, v.mode, &v.tag) {
            (Some(at), ..) => Some(views::pivot_members(pool, &at.name, &at.path)),
            (None, Mode::Tree, Some(t)) => Some(self.subtree(t)),
            _ => None,
        };
        let result = both(filter.clone(), place.as_ref());
        let ixs = match (v.mode, &v.tag) {
            (Mode::Tree, Some(t)) if v.subtree => views::in_subtree(pool, t, f),
            (Mode::Tree, Some(t)) => views::at_tag(pool, t, f),
            (Mode::Tree, None) if v.subtree || !v.root => {
                views::newest_first(pool, f.unwrap_or(pool.alive()))
            }
            (Mode::Tree, None) => Vec::new(),
            (Mode::Pivot, _) => pivot_list,
            (Mode::Inbox, _) => views::inbox(pool, f),
            (Mode::Health, _) => Vec::new(),
        };
        // The `wenmarks` catalog collection holds only the Tag catalog's meta raindrop, never a
        // bookmark; it never shows in the facet or the add form's collection list (BACKLOG D9).
        let catalog_collection = self.cache.catalog_collection();
        let collections: Vec<Collection> = self
            .cache
            .collections()
            .filter(|c| Some(c.id) != catalog_collection)
            .cloned()
            .collect();
        let health = (v.mode == Mode::Health).then(|| {
            let h = health::health(pool, v.max_depth);
            HealthView {
                numbers: h.numbers,
                findings: h
                    .findings
                    .into_iter()
                    .map(|finding| FindingRow {
                        check: s::check(finding.check, v.max_depth),
                        action: s::offer(&finding.offer),
                        note: s::finding_note(&finding),
                        finding,
                    })
                    .collect(),
            }
        });
        let (status, banner) = self.lines();
        Snapshot {
            effects: Vec::new(),
            auth: self.auth,
            online: self.online,
            can_edit: self.can_edit(),
            status,
            banner,
            batch: self.batch_view(),
            warning: self.cache.warning().cloned(),
            view: v.clone(),
            query_error,
            chips: crate::query::chips(&v.query),
            root_count: f.unwrap_or(pool.alive()).len(),
            matches: result.as_ref().unwrap_or(pool.alive()).len(),
            tree: views::tree(pool, f, v.tag.as_ref(), |p| v.open.contains(p)),
            pivot,
            keywords: views::keywords(pool, result.as_ref(), &v.query),
            folders: if v.mode == Mode::Tree && !v.subtree && (v.tag.is_some() || v.root) {
                views::children(pool, v.tag.as_ref(), f)
            } else {
                Vec::new()
            },
            under: match (v.mode, &v.tag) {
                (Mode::Tree, Some(t)) if v.subtree => {
                    ixs.iter().map(|&ix| views::under(pool, ix, t)).collect()
                }
                _ => Vec::new(),
            },
            list: ixs
                .into_iter()
                .filter_map(|ix| pool.record(ix).cloned())
                .collect(),
            total: pool.alive().len(),
            inbox_count: pool.untagged().len(),
            collections: views::collections(
                pool,
                &collections,
                both(asked, place.as_ref()).as_ref(),
            ),
            health,
            catalog_used: catalog::note_len(&catalog::serialize(
                &pool.entries(),
                &self.cache.settings(),
                pool.queries(),
            )),
            saved: pool
                .queries()
                .iter()
                .map(|(name, kept)| SavedQuery {
                    name: name.clone(),
                    query: kept.clone(),
                    count: self.saved_count(kept),
                    missing: match self.cache.sync_state().last_pull {
                        Some(_) => {
                            let gone = kept.place.iter().filter(|p| pool.find(p).is_none());
                            let mut all: Vec<String> = gone.map(TagPath::format).collect();
                            all.extend(crate::query::missing(pool, &kept.q));
                            all
                        }
                        None => Vec::new(),
                    },
                })
                .collect(),
            catalog_limit: CATALOG_LIMIT,
            sync: SyncState {
                superseded: BTreeMap::new(),
                ..self.cache.sync_state().clone()
            },
            reconcile_calls: crate::sync::FullPass::calls(
                (pool.len() + pool.metas().count()) as u64,
            ),
            settings: self.settings(),
            lang: self.lang(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::{CATALOG_COLLECTION, CATALOG_LINK, TagEntry};
    use crate::fake::Server;
    use crate::pool::tests::p;

    /// 2026-12-17T00:00:00Z, the fake server's clock zero.
    const T0: u64 = 20_804 * 86_400 * 1000;

    /// A headless host: runs every effect against the fake server and keeps the stores.
    struct Host {
        s: Session,
        srv: Server,
        bookmarks: BTreeMap<BookmarkId, Bookmark>,
        collections: Vec<Collection>,
        catalog: CatalogStore,
        sync: SyncState,
        confirms: Vec<Effect>,
        toasts: Vec<String>,
        wire: Vec<Value>,
        last: Snapshot,
        /// Requests (by `srv.log` index) that land but whose response is lost.
        lose_at: BTreeSet<usize>,
    }

    impl Host {
        fn new(srv: Server) -> Self {
            Host {
                s: Session::new(),
                srv,
                bookmarks: BTreeMap::new(),
                collections: Vec::new(),
                catalog: CatalogStore::default(),
                sync: SyncState::default(),
                confirms: Vec::new(),
                toasts: Vec::new(),
                wire: Vec::new(),
                last: Snapshot::default(),
                lose_at: BTreeSet::new(),
            }
        }

        fn now(&self) -> u64 {
            T0 + self.srv.clock as u64 * 1000
        }

        fn load(&mut self) -> &Snapshot {
            let intent = Intent::Load {
                now: self.now(),
                has_token: true,
                online: true,
                bookmarks: self.bookmarks.values().cloned().collect(),
                collections: self.collections.clone(),
                catalog: self.catalog.clone(),
                sync: self.sync.clone(),
            };
            self.send(intent)
        }

        /// Dispatches, then answers requests until none is left.
        fn send(&mut self, intent: Intent) -> &Snapshot {
            let mut queue = VecDeque::from([intent]);
            while let Some(i) = queue.pop_front() {
                self.wire.push(serde_json::to_value(&i).unwrap());
                let snap = self.s.dispatch(i);
                self.wire.push(serde_json::to_value(&snap).unwrap());
                for e in &snap.effects {
                    match e.clone() {
                        Effect::Request {
                            id,
                            method,
                            path,
                            query,
                            body,
                            ..
                        } => {
                            let n = self.srv.log.len();
                            let r = self.srv.handle(&crate::backend::Request {
                                method,
                                path,
                                query,
                                body,
                            });
                            let now = self.now();
                            if self.lose_at.remove(&n) {
                                queue.push_back(Intent::NetworkError { now, id });
                                continue;
                            }
                            queue.push_back(Intent::Response {
                                now,
                                id,
                                status: r.status,
                                headers: r.headers,
                                body: r.body,
                            });
                        }
                        Effect::Persist {
                            upserts,
                            deletes,
                            collections,
                            catalog,
                            sync_state,
                            ..
                        } => {
                            for b in upserts {
                                self.bookmarks.insert(b.id, b);
                            }
                            for id in deletes {
                                self.bookmarks.remove(&id);
                            }
                            if let Some(c) = collections {
                                self.collections = c;
                            }
                            if let Some(c) = catalog {
                                self.catalog = c;
                            }
                            if let Some(s) = sync_state {
                                self.sync = s;
                            }
                        }
                        Effect::Toast { text, .. } => self.toasts.push(text),
                        c @ Effect::Confirm { .. } => self.confirms.push(c),
                    }
                }
                self.last = snap;
            }
            &self.last
        }

        fn run(&mut self, op: Op) -> &Snapshot {
            let now = self.now();
            self.send(Intent::Run { now, op })
        }

        /// Confirms the last dialog.
        fn yes(&mut self) -> &Snapshot {
            let Some(Effect::Confirm { id, .. }) = self.confirms.pop() else {
                panic!("no dialog")
            };
            let now = self.now();
            self.send(Intent::Confirmed { now, id })
        }

        fn server_tags(&self, id: BookmarkId) -> Vec<String> {
            self.srv.tags(id)
        }
    }

    fn seeded() -> Server {
        let mut srv = Server::new();
        for i in 0..30 {
            let tags: &[&str] = match i % 3 {
                0 => &["/dev/rust"],
                1 => &["/read", "/dev/web"],
                _ => &[],
            };
            srv.add(tags, -1);
        }
        let col = srv.add_collection(CATALOG_COLLECTION);
        let meta = srv.add(&[], col);
        srv.edit(meta, |it| {
            it.link = CATALOG_LINK.into();
            it.note = catalog::serialize(
                &BTreeMap::from([(p("/life/travel"), TagEntry::default())]),
                &Default::default(),
                &Default::default(),
            );
        });
        srv.tick(60);
        srv
    }

    fn row<'a>(snap: &'a Snapshot, path: &str) -> Option<&'a TreeRow> {
        snap.tree.iter().find(|r| r.path == path)
    }

    /// Every item on the server as a set of tags plus its own fields (the catalog's note too).
    fn world(h: &Host) -> BTreeMap<BookmarkId, (BTreeSet<String>, String, String, String)> {
        h.srv
            .items
            .iter()
            .map(|(id, it)| {
                let tags = it.tags.iter().cloned().collect();
                (
                    *id,
                    (tags, it.title.clone(), it.link.clone(), it.note.clone()),
                )
            })
            .collect()
    }

    fn tagged(h: &Host, tag: &str) -> Vec<BookmarkId> {
        h.srv
            .items
            .iter()
            .filter(|(_, it)| it.tags.iter().any(|t| t == tag))
            .map(|(id, _)| *id)
            .collect()
    }

    /// Runs `op`, `Undo` or `Redo`, confirming a dialog it opens.
    fn step(h: &mut Host, intent: Intent) {
        h.srv.tick(10);
        let n = h.confirms.len();
        h.send(intent);
        if h.confirms.len() > n {
            h.yes();
        }
    }

    fn undo(h: &mut Host) {
        let now = h.now();
        step(h, Intent::Undo { now, record: None });
    }

    fn redo(h: &mut Host) {
        let now = h.now();
        step(h, Intent::Redo { now, record: None });
    }

    #[test]
    fn undo_and_redo_restore_every_undoable_op() {
        let probe = {
            let mut h = Host::new(seeded());
            h.load();
            h
        };
        let rust = tagged(&probe, "/dev/rust");
        let web = tagged(&probe, "/dev/web");
        let ops = vec![
            Op::AddTag {
                ids: vec![rust[0], web[0]],
                tag: p("/new/x"),
            },
            Op::RemoveTag {
                ids: vec![web[0]],
                tag: p("/read"),
            },
            Op::MoveTag {
                ids: vec![web[0], web[1]],
                from: Some(p("/dev/web")),
                to: p("/dev/rust"),
            },
            Op::MoveWithin {
                ids: vec![web[0]],
                root: p("/dev"),
                to: p("/life/travel"),
            },
            Op::RemoveWithin {
                ids: vec![web[0]],
                root: p("/dev"),
            },
            Op::CreateTag {
                tag: p("/new/empty"),
                description: Some("d".into()),
            },
            Op::Describe {
                tag: p("/life/travel"),
                description: Some("trips".into()),
            },
            Op::Rename {
                tag: p("/dev"),
                name: "code".into(),
            },
            Op::Reparent {
                tag: p("/dev/web"),
                parent: Some(p("/life")),
            },
            Op::LinkFolder {
                tag: p("/dev"),
                parent: Some(p("/life")),
            },
            Op::Merge {
                from: p("/dev/web"),
                into: p("/dev/rust"),
            },
            Op::DeleteTag { tag: p("/dev") },
            Op::EditBookmark {
                id: rust[0],
                title: Some("New title".into()),
                link: Some("https://example.com/new".into()),
                note: Some("n".into()),
            },
        ];
        for op in ops {
            let mut h = Host::new(seeded());
            h.load();
            let before = world(&h);
            let now = h.now();
            step(
                &mut h,
                Intent::Run {
                    now,
                    op: op.clone(),
                },
            );
            let after = world(&h);
            assert_ne!(before, after, "{op:?} changed nothing");
            undo(&mut h);
            assert_eq!(world(&h), before, "undo of {op:?}");
            assert!(h.toasts.last().unwrap().starts_with("已復原："), "{op:?}");
            redo(&mut h);
            assert_eq!(world(&h), after, "redo of {op:?}");
            assert!(h.toasts.last().unwrap().starts_with("已重做："), "{op:?}");
            undo(&mut h);
            assert_eq!(world(&h), before, "second undo of {op:?}");
        }
    }

    /// Root and no place are two states (D146): only the second lists every bookmark under 只列這層.
    #[test]
    fn no_place_lists_every_bookmark() {
        let mut srv = Server::new();
        srv.add(&["/dev/rust", "repo"], -1);
        srv.add(&["repo"], -1);
        srv.add(&[], -1);
        let mut h = Host::new(srv);
        let snap = h.load().clone();
        assert!(!snap.view.root && snap.view.tag.is_none() && !snap.view.subtree);
        assert_eq!((snap.list.len(), snap.folders.len()), (3, 0));
        let show = |tag: Option<&str>, root| Intent::ShowTree {
            tag: tag.map(p),
            root,
        };
        let snap = h.send(show(None, true)).clone();
        assert!(snap.view.root);
        assert_eq!((snap.list.len(), snap.folders.len()), (0, 1));
        assert_eq!(h.send(Intent::SetSubtree { on: true }).list.len(), 3);
        h.send(Intent::SetSubtree { on: false });
        // Clearing the place keeps the filters.
        h.send(show(Some("/dev/rust"), false));
        h.send(Intent::SetQuery {
            query: "repo".into(),
        });
        let snap = h.send(show(None, false)).clone();
        assert_eq!((snap.list.len(), snap.view.query.as_str()), (2, "repo"));
        let paths: Vec<&str> = snap.tree.iter().map(|r| r.path.as_str()).collect();
        assert_eq!(
            paths,
            ["/dev", "/dev/rust"],
            "a plain tag is never in the tree"
        );
        // The place whose tag is deleted goes to root, as before.
        h.send(show(Some("/dev"), false));
        h.run(Op::DeleteTag { tag: p("/dev") });
        h.yes();
        assert!(h.last.view.root && h.last.view.tag.is_none());
        // `a/b` without the `/` is refused, with the form that works.
        let snap = h.send(Intent::SetQuery {
            query: "dev/rust".into(),
        });
        assert_eq!(
            snap.query_error.as_deref(),
            Some("「dev/rust」要寫成 /dev/rust，才是 Tag tree 裡的位置。")
        );
    }

    /// `op.rename-keyword`: every tag of that name, whatever the filter; one dialog, one undo step.
    #[test]
    fn a_keyword_is_renamed_everywhere() {
        let mut srv = Server::new();
        let a = srv.add(&["/dev/rust/wasm", "x"], -1);
        let b = srv.add(&["Rust"], -1);
        let c = srv.add(&["/lang/rust"], -1);
        let mut h = Host::new(srv);
        h.load();
        let before = world(&h);
        h.send(Intent::ShowTree {
            tag: Some(p("/dev/rust")),
            root: false,
        });
        h.send(Intent::SetQuery {
            query: "x rust|wasm".into(),
        });
        h.run(Op::RenameKeyword {
            name: "rust".into(),
            to: " Rs ".into(),
        });
        let Some(Effect::Confirm {
            title,
            tags,
            lines,
            danger,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!("no dialog")
        };
        assert_eq!(title, "把所有「rust」重新命名為「Rs」？");
        assert_eq!(tags, ["Rust", "/dev/rust", "/lang/rust"]);
        assert_eq!(lines, ["上面 3 個 tag，連同它們的子 tag，共 3 個書籤。"]);
        assert!(!danger);
        h.yes();
        assert_eq!(h.server_tags(a), ["/dev/Rs/wasm", "x"]);
        assert_eq!(
            (h.server_tags(b), h.server_tags(c)),
            (vec!["Rs".to_string()], vec!["/lang/Rs".to_string()])
        );
        assert_eq!(h.last.view.tag, Some(p("/dev/Rs")), "the place follows");
        assert_eq!(
            h.last.view.query, "x wasm|Rs",
            "the picked keyword stays picked"
        );
        let after = world(&h);
        undo(&mut h);
        assert_eq!(world(&h), before);
        redo(&mut h);
        assert_eq!(world(&h), after);
        for (to, why) in [("", "空的"), ("-x", "開頭"), ("(unplaced)", "保留")] {
            h.run(Op::RenameKeyword {
                name: "Rs".into(),
                to: to.into(),
            });
            assert!(
                h.toasts.last().unwrap().contains(why),
                "{:?}",
                h.toasts.last()
            );
        }
    }

    fn group(ops: Vec<Op>) -> Op {
        Op::Group { ops }
    }

    #[test]
    fn a_group_is_one_batch_and_one_undo_step() {
        let probe = {
            let mut h = Host::new(seeded());
            h.load();
            h
        };
        let rust = tagged(&probe, "/dev/rust");
        let reparent = |t: &str, to: Option<&str>| Op::Reparent {
            tag: p(t),
            parent: to.map(p),
        };
        let cases = vec![
            // Several folders.
            (
                group(vec![
                    reparent("/dev/rust", Some("/life")),
                    reparent("/dev/web", Some("/life")),
                ]),
                "2 個子 tag 已移到「/life」",
            ),
            // Folders and bookmarks.
            (
                group(vec![
                    reparent("/dev/web", Some("/life/travel")),
                    Op::MoveTag {
                        ids: vec![rust[0], rust[1]],
                        from: Some(p("/dev/rust")),
                        to: p("/life/travel"),
                    },
                ]),
                "1 個子 tag、2 個書籤已移到「/life/travel」",
            ),
            (
                group(vec![
                    Op::LinkFolder {
                        tag: p("/dev/web"),
                        parent: Some(p("/life")),
                    },
                    Op::AddTag {
                        ids: vec![rust[0]],
                        tag: p("/life"),
                    },
                ]),
                "1 個子 tag、1 個書籤已連結到「/life」",
            ),
            (
                group(vec![
                    Op::DeleteTag { tag: p("/read") },
                    Op::DeleteTag {
                        tag: p("/dev/rust"),
                    },
                ]),
                "已刪除 2 個 tag",
            ),
        ];
        for (op, text) in cases {
            let mut h = Host::new(seeded());
            h.load();
            let before = world(&h);
            let now = h.now();
            step(
                &mut h,
                Intent::Run {
                    now,
                    op: op.clone(),
                },
            );
            let after = world(&h);
            assert_ne!(before, after, "{op:?} changed nothing");
            assert!(
                h.toasts.last().unwrap().starts_with(text),
                "{:?}",
                h.toasts.last()
            );
            assert_eq!(h.s.undos.len(), 1);
            undo(&mut h);
            assert_eq!(world(&h), before, "undo of {op:?}");
            redo(&mut h);
            assert_eq!(world(&h), after, "redo of {op:?}");
        }
    }

    #[test]
    fn a_group_of_folder_moves_renames_in_bulk_both_ways() {
        let mut h = Host::new(seeded());
        h.load();
        let before = world(&h);
        // The catalog keeps the emptied dev; besides it only bulk renames are written.
        let meta = h
            .srv
            .items
            .iter()
            .find(|(_, it)| it.link == CATALOG_LINK)
            .map(|(id, _)| format!("/raindrop/{id}"))
            .unwrap();
        let writes = |h: &Host, n: usize| -> Vec<String> {
            h.srv.log[n..]
                .iter()
                .filter(|r| r.method != Method::Get)
                .map(|r| r.path.clone())
                .filter(|w| (w.starts_with("/raindrop/") && *w != meta) || w.starts_with("/tags"))
                .collect()
        };
        let now = h.now();
        let op = group(vec![
            Op::Reparent {
                tag: p("/dev/rust"),
                parent: Some(p("/life")),
            },
            Op::Reparent {
                tag: p("/dev/web"),
                parent: Some(p("/life")),
            },
        ]);
        let n = h.srv.log.len();
        step(&mut h, Intent::Run { now, op });
        assert!(!tagged(&h, "/life/rust").is_empty() && !tagged(&h, "/life/web").is_empty());
        assert_eq!(writes(&h, n), ["/tags/0", "/tags/0"]);
        let n = h.srv.log.len();
        undo(&mut h);
        assert_eq!(world(&h), before);
        assert_eq!(writes(&h, n), ["/tags/0", "/tags/0"]);
    }

    #[test]
    fn a_group_drops_folders_inside_picked_ones_and_refuses_whole() {
        let mut h = Host::new(seeded());
        h.load();
        let now = h.now();
        // dev/web moves with dev.
        let op = group(vec![
            Op::Reparent {
                tag: p("/dev"),
                parent: Some(p("/life")),
            },
            Op::Reparent {
                tag: p("/dev/web"),
                parent: Some(p("/life")),
            },
        ]);
        step(&mut h, Intent::Run { now, op });
        assert!(!tagged(&h, "/life/dev/web").is_empty());
        assert!(tagged(&h, "/life/web").is_empty());
        assert!(
            h.toasts
                .last()
                .unwrap()
                .starts_with("1 個子 tag 已移到「/life」")
        );
        // A target inside a picked folder refuses the whole group: nothing is written.
        let seen = world(&h);
        let now = h.now();
        let op = group(vec![
            Op::Reparent {
                tag: p("/read"),
                parent: Some(p("/life/dev/rust")),
            },
            Op::Reparent {
                tag: p("/life/dev"),
                parent: Some(p("/life/dev/rust")),
            },
        ]);
        step(&mut h, Intent::Run { now, op });
        assert_eq!(world(&h), seen);
        assert_eq!(h.s.undos.len(), 1);
    }

    #[test]
    fn cleanup_is_confirmed_and_undone_with_descriptions() {
        let mut h = Host::new(seeded());
        h.load();
        for (tag, description) in [("/zz/one", Some("d".to_string())), ("/zz/two", None)] {
            h.run(Op::CreateTag {
                tag: p(tag),
                description,
            });
        }
        let empty = crate::ops::empty_tags(&h.s.cache.pool);
        let entries = h.s.cache.pool.entries();
        h.run(Op::CleanupEmpty);
        let Some(Effect::Confirm {
            title,
            tags,
            lines,
            danger,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!("no dialog")
        };
        assert_eq!(title, format!("清除 {} 個空 tag？", empty.len()));
        assert_eq!(tags.len(), empty.len());
        assert_eq!(lines, ["其中 1 個有描述，描述會一起刪除。"]);
        assert!(danger);
        h.yes();
        assert!(crate::ops::empty_tags(&h.s.cache.pool).is_empty());
        undo(&mut h);
        assert_eq!(h.s.cache.pool.entries(), entries);
    }

    #[test]
    fn saved_queries_are_stored_counted_and_undone() {
        let mut h = Host::new(seeded());
        h.load();
        let save = |name: &str, query: &str| Op::SaveQuery {
            name: name.into(),
            query: query.into(),
        };
        let listed = |h: &Host| {
            let saved = h.s.snapshot().saved;
            saved
                .into_iter()
                .map(|q| (q.name, q.query.q, q.count))
                .collect::<Vec<_>>()
        };
        let rust = tagged(&h, "/dev/rust").len() as u64;
        h.run(save(" r ", "/dev/rust"));
        assert_eq!(listed(&h), [("r".into(), "/dev/rust".into(), rust)]);
        assert_eq!(h.toasts.last().unwrap(), "已儲存查詢「r」");
        // Counts ignore the view's own query.
        h.s.dispatch(Intent::SetQuery {
            query: "nothing-matches".into(),
        });
        assert_eq!(listed(&h)[0].2, rust);

        h.run(save("r", "read"));
        h.run(Op::RenameQuery {
            from: "r".into(),
            to: "s".into(),
        });
        h.run(save("t", "dev"));
        h.run(Op::DeleteQuery { name: "t".into() });
        assert_eq!(listed(&h).len(), 1);
        assert!(h.s.export(T0).contains("\"queries\""));
        assert_eq!(h.catalog.queries, [("s".into(), "read".into())].into());

        undo(&mut h); // delete
        assert_eq!(listed(&h).len(), 2);
        undo(&mut h); // save t
        undo(&mut h); // rename
        undo(&mut h); // overwrite
        assert_eq!(listed(&h), [("r".into(), "/dev/rust".into(), rust)]);
        undo(&mut h);
        assert!(listed(&h).is_empty());

        for (op, message) in [
            (save("  ", "/dev"), "請輸入名稱。"),
            (save("x", "  "), "這個查詢是空的或無法讀取，沒有儲存。"),
            (save("x", "\"dev"), "這個查詢是空的或無法讀取，沒有儲存。"),
            (
                Op::DeleteQuery { name: "x".into() },
                "找不到已存查詢「x」。",
            ),
        ] {
            h.run(op);
            assert_eq!(h.toasts.last().unwrap(), message);
        }
        h.run(save("big", &"a ".repeat(6000)));
        assert!(h.toasts.last().unwrap().starts_with("tag 目錄放不下"));
        assert!(listed(&h).is_empty());

        // A cache persisted before saved queries existed still loads.
        let old: CatalogStore = serde_json::from_str(r#"{"meta":null,"entries":{}}"#).unwrap();
        assert!(old.queries.is_empty());
    }

    #[test]
    fn a_saved_query_keeps_place_and_text() {
        let mut h = Host::new(seeded());
        h.load();
        let kept = |q: &str, place: Option<&str>, text: &str, exact: bool| catalog::SavedFilter {
            q: q.into(),
            place: place.map(p),
            text: text.into(),
            exact,
        };
        let save = |name: &str, query| Op::SaveQuery {
            name: name.into(),
            query,
        };
        let saved = |h: &Host| h.s.snapshot().saved[0].clone();
        let full = kept("-life", Some("/dev"), "example", true);
        h.run(save("q", kept(" -life ", Some("/dev"), " example ", true)));
        assert_eq!(saved(&h).query, full, "trimmed");
        assert_eq!(h.catalog.queries, BTreeMap::new());
        assert_eq!(h.catalog.filters, [("q".into(), full.clone())].into());

        // The count is what opening it lists with the whole subtree, whatever is shown now.
        let count = saved(&h).count;
        for intent in [
            Intent::ShowTree {
                tag: Some(p("/dev")),
                root: false,
            },
            Intent::SetSubtree { on: true },
            Intent::SetQuery {
                query: "-life".into(),
            },
            Intent::SetText {
                text: "example".into(),
                exact: true,
            },
        ] {
            h.s.dispatch(intent);
        }
        assert!(count > 0);
        assert_eq!(h.s.snapshot().list.len() as u64, count);

        // 精確 is of the text; keywords alone stay a string.
        h.run(save("q", kept("rust", None, " ", true)));
        assert_eq!(saved(&h).query, "rust".into());
        assert_eq!(h.catalog.queries, [("q".into(), "rust".into())].into());
        undo(&mut h);
        assert_eq!(saved(&h).query, full);
        redo(&mut h);
        assert_eq!(saved(&h).query, "rust".into());
        undo(&mut h);
        h.run(save("empty", kept(" ", Some("/dev"), " ", false)));
        assert_eq!(h.s.snapshot().saved.len(), 1, "a place alone is no query");

        // A place that is gone is named, and never shows more.
        h.run(Op::Rename {
            tag: p("/dev"),
            name: "code".into(),
        });
        assert_eq!(
            (saved(&h).count, saved(&h).missing),
            (0, vec!["/dev".to_string()])
        );
        for on in [false, true] {
            h.s.dispatch(Intent::SetSubtree { on });
            h.s.dispatch(Intent::ShowTree {
                tag: Some(p("/dev")),
                root: false,
            });
            let snap = h.s.snapshot();
            assert_eq!(
                (snap.list.len(), snap.folders.len(), snap.matches),
                (0, 0, 0)
            );
        }

        // A reload reads both stores.
        let catalog: CatalogStore =
            serde_json::from_str(&serde_json::to_string(&h.catalog).unwrap()).unwrap();
        let mut s = Session::new();
        s.dispatch(Intent::Load {
            now: h.now(),
            has_token: true,
            online: true,
            bookmarks: h.bookmarks.values().cloned().collect(),
            collections: h.collections.clone(),
            catalog,
            sync: h.sync.clone(),
        });
        assert_eq!(s.snapshot().saved[0].query, full);
    }

    #[test]
    fn a_saved_query_names_its_missing_tags_until_undo() {
        let mut h = Host::new(seeded());
        h.load();
        h.run(Op::SaveQuery {
            name: "q".into(),
            query: "dev -rust /life/travel".into(),
        });
        let missing = |h: &Host| h.s.snapshot().saved[0].missing.clone();
        assert!(missing(&h).is_empty());
        h.run(Op::Rename {
            tag: p("/dev/rust"),
            name: "crab".into(),
        });
        assert_eq!(missing(&h), ["rust"]);
        assert_eq!(h.s.snapshot().saved[0].query.q, "dev -rust /life/travel");
        let load = |sync: SyncState| Intent::Load {
            now: h.now(),
            has_token: true,
            online: true,
            bookmarks: h.bookmarks.values().cloned().collect(),
            collections: h.collections.clone(),
            catalog: h.catalog.clone(),
            sync,
        };
        // Until the first pull ends, a tag may only not be here yet.
        for (sync, want) in [(h.sync.clone(), &["rust"][..]), (SyncState::default(), &[])] {
            let mut s = Session::new();
            s.dispatch(load(sync));
            assert_eq!(s.snapshot().saved[0].missing, want);
        }
        undo(&mut h);
        assert!(missing(&h).is_empty());
    }

    #[test]
    fn undo_of_a_rename_renames_back_in_bulk() {
        let mut h = Host::new(seeded());
        h.load();
        let before = world(&h);
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: Op::Rename {
                    tag: p("/dev"),
                    name: "code".into(),
                },
            },
        );
        let n = h.srv.log.len();
        undo(&mut h);
        assert_eq!(world(&h), before);
        let writes: Vec<_> = h.srv.log[n..]
            .iter()
            .filter(|r| r.method != Method::Get)
            .map(|r| r.path.as_str())
            .collect();
        assert!(
            writes
                .iter()
                .all(|w| *w == "/tags/0" || !w.starts_with("/raindrop/")),
            "{writes:?}"
        );
        assert_eq!(writes.iter().filter(|w| **w == "/tags/0").count(), 2);
    }

    /// D97: an app left open reconciles once per UTC day, however it hears of the time.
    #[test]
    fn an_open_app_reconciles_once_a_day() {
        let pages = |h: &Host, n: usize| {
            h.srv.log[n..]
                .iter()
                .filter(|r| r.path == "/raindrops/0" && !r.query.iter().any(|(k, _)| k == "search"))
                .count()
        };
        let intents: [fn(u64) -> Intent; 3] = [
            |now| Intent::Focus { now },
            |now| Intent::Tick { now },
            |now| Intent::Online { now, online: true },
        ];
        for intent in intents {
            let mut h = Host::new(seeded());
            h.load();
            let id = tagged(&h, "/dev/rust")[0];
            h.srv.items.remove(&id);
            h.srv.tick(600);
            let (now, n) = (h.now(), h.srv.log.len());
            h.send(intent(now));
            assert!(h.srv.log.len() > n, "a delta");
            assert_eq!(pages(&h, n), 0, "the same day");
            assert!(h.s.cache.pool.get(id).is_some());
            h.srv.tick(86_400);
            let (now, n) = (h.now(), h.srv.log.len());
            h.send(intent(now));
            assert_eq!(pages(&h, n), 1, "a new day");
            assert!(h.s.cache.pool.get(id).is_none());
            h.srv.tick(600);
            let (now, n) = (h.now(), h.srv.log.len());
            h.send(intent(now));
            assert_eq!(pages(&h, n), 0, "once");
        }
    }

    /// D97: a bookmark deleted for good elsewhere is skipped, and the rest of the batch is done.
    #[test]
    fn a_batch_skips_a_bookmark_deleted_for_good() {
        let mut h = Host::new(seeded());
        h.load();
        let web = tagged(&h, "/dev/web");
        h.srv.items.remove(&web[1]);
        h.run(Op::DeleteBookmarks {
            ids: web[..3].to_vec(),
        });
        h.yes();
        assert!(h.confirms.is_empty(), "nothing stopped");
        assert_eq!(h.srv.items[&web[0]].collection, -99);
        assert_eq!(h.srv.items[&web[2]].collection, -99);
        assert!(web[..3].iter().all(|id| h.s.cache.pool.get(*id).is_none()));
        assert_eq!(h.toasts[0], "1 個書籤已在別處永久刪除，已略過。");
        assert!(h.toasts[1].contains("2 個書籤"), "{:?}", h.toasts);

        // An edit says it was not saved, and leaves nothing to undo.
        h.toasts.clear();
        h.srv.items.remove(&web[3]);
        h.run(Op::EditBookmark {
            id: web[3],
            title: Some("typed".into()),
            link: None,
            note: None,
        });
        assert_eq!(h.toasts, ["這個書籤已在別處永久刪除，修改沒有儲存。"]);
        assert!(h.confirms.is_empty() && h.s.undos.is_empty());
        assert!(h.s.cache.pool.get(web[3]).is_none());
    }

    /// D97: the skipped bookmark leaves the undo record, so the others can be undone and redone;
    /// one that goes between the change and its undo is skipped by the undo.
    #[test]
    fn a_batch_with_a_skipped_bookmark_can_be_undone() {
        let mut h = Host::new(seeded());
        h.load();
        let web = tagged(&h, "/dev/web")[..4].to_vec();
        // Different tags on each, so each is its own `Update`.
        for (i, id) in web.iter().enumerate() {
            h.srv
                .edit(*id, |it| it.tags = vec!["/dev/web".into(), format!("k{i}")]);
        }
        let now = h.now();
        h.send(Intent::SyncNow { now });
        h.srv.items.remove(&web[1]);
        h.toasts.clear();
        let op = Op::MoveTag {
            ids: web.clone(),
            from: Some(p("/dev/web")),
            to: p("/dev/net"),
        };
        let now = h.now();
        step(&mut h, Intent::Run { now, op });
        let skipped = "1 個書籤已在別處永久刪除，已略過。";
        assert_eq!(h.toasts[0], skipped, "{:?}", h.toasts);
        assert!(
            h.toasts[1].starts_with("3 個書籤移到「/dev/net」"),
            "{:?}",
            h.toasts
        );
        assert_eq!(tagged(&h, "/dev/net"), [web[0], web[2], web[3]]);
        undo(&mut h);
        assert!(tagged(&h, "/dev/net").is_empty(), "{:?}", h.toasts);
        redo(&mut h);
        assert_eq!(tagged(&h, "/dev/net").len(), 3);

        h.srv.items.remove(&web[2]);
        h.toasts.clear();
        undo(&mut h);
        assert_eq!(h.toasts[0], skipped, "{:?}", h.toasts);
        assert!(tagged(&h, "/dev/net").is_empty());
        redo(&mut h);
        assert_eq!(tagged(&h, "/dev/net"), [web[0], web[3]], "{:?}", h.toasts);
    }

    #[test]
    fn undo_is_refused_when_changed_elsewhere_and_drops_the_record() {
        let mut h = Host::new(seeded());
        h.load();
        let rust = tagged(&h, "/dev/rust");
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: Op::AddTag {
                    ids: vec![rust[0]],
                    tag: p("/new/x"),
                },
            },
        );
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: Op::AddTag {
                    ids: vec![rust[1]],
                    tag: p("/new/y"),
                },
            },
        );
        // Another device changes the second bookmark: its undo is refused, nothing is written.
        h.srv.edit(rust[1], |it| it.tags.push("other".into()));
        let title = h.srv.items[&rust[1]].title.clone();
        let seen = world(&h);
        undo(&mut h);
        assert_eq!(world(&h), seen);
        assert_eq!(
            h.toasts.last().unwrap(),
            &format!("無法復原：1 項之後在別處改過（{title}）。")
        );
        // Put back by hand: the undo is done at once, without a write, and offers redo.
        h.srv.edit(rust[0], |it| it.tags.retain(|t| t != "/new/x"));
        let now = h.now();
        h.send(Intent::SyncNow { now });
        let n = h.srv.log.len();
        undo(&mut h);
        assert!(h.srv.log[n..].iter().all(|r| r.method == Method::Get));
        assert!(h.toasts.last().unwrap().starts_with("已復原："));
        assert_eq!(h.s.redos.len(), 1);
        redo(&mut h);
        assert!(h.server_tags(rust[0]).contains(&"/new/x".to_string()));
        undo(&mut h);
        // The refused record is gone: the next undo reaches the first change.
        undo(&mut h);
        assert_eq!(h.server_tags(rust[0]), ["/dev/rust"]);
        assert!(h.server_tags(rust[1]).contains(&"/new/y".to_string()));
    }

    #[test]
    fn undo_stack_rules() {
        let mut h = Host::new(seeded());
        h.load();
        let rust = tagged(&h, "/dev/rust");
        undo(&mut h);
        assert_eq!(h.toasts.last().unwrap(), "沒有可以復原的變更");
        let add = |tag: &str, id| Op::AddTag {
            ids: vec![id],
            tag: p(tag),
        };
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: add("a", rust[0]),
            },
        );
        let first = h.s.undos.last().unwrap().id;
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: add("b", rust[0]),
            },
        );
        // A toast's button for a change that is no longer the latest refuses.
        let now = h.now();
        step(
            &mut h,
            Intent::Undo {
                now,
                record: Some(first),
            },
        );
        assert_eq!(h.toasts.last().unwrap(), "只能復原最近一次的變更");
        assert_eq!(h.s.undos.len(), 2);
        // A new change clears redo.
        undo(&mut h);
        assert_eq!(h.s.redos.len(), 1);
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: add("c", rust[0]),
            },
        );
        redo(&mut h);
        assert_eq!(h.toasts.last().unwrap(), "沒有可以重做的變更");
        // Deleting bookmarks and settings get no record.
        let now = h.now();
        step(
            &mut h,
            Intent::Run {
                now,
                op: Op::DeleteBookmarks { ids: vec![rust[1]] },
            },
        );
        assert_eq!(h.s.undos.len(), 2);
        // The stack keeps UNDO_DEPTH steps.
        for i in 0..UNDO_DEPTH + 3 {
            let now = h.now();
            step(
                &mut h,
                Intent::Run {
                    now,
                    op: add(&format!("t{i}"), rust[2]),
                },
            );
        }
        assert_eq!(h.s.undos.len(), UNDO_DEPTH);
    }

    #[test]
    fn a_finish_toast_carries_the_undo_button() {
        let mut h = Host::new(seeded());
        h.load();
        let rust = tagged(&h, "/dev/rust");
        let now = h.now();
        let snap = h.s.dispatch(Intent::Run {
            now,
            op: Op::AddTag {
                ids: vec![rust[0]],
                tag: p("/x"),
            },
        });
        assert!(
            snap.effects
                .iter()
                .all(|e| !matches!(e, Effect::Toast { .. }))
        );
        // Answer the requests by hand to see the finish toast's action.
        let mut effects = snap.effects;
        let mut action = None;
        while let Some(e) = effects.pop() {
            match e {
                Effect::Request {
                    id,
                    method,
                    path,
                    query,
                    body,
                    ..
                } => {
                    let r = h.srv.handle(&crate::backend::Request {
                        method,
                        path,
                        query,
                        body,
                    });
                    let now = h.now();
                    effects.extend(
                        h.s.dispatch(Intent::Response {
                            now,
                            id,
                            status: r.status,
                            headers: r.headers,
                            body: r.body,
                        })
                        .effects,
                    );
                }
                Effect::Toast { action: a, .. } => action = a,
                _ => {}
            }
        }
        let a = action.expect("a 復原 button");
        assert!(a.undo && a.label == "復原" && a.record == h.s.undos[0].id);
    }

    #[test]
    fn language_and_theme_settings() {
        use crate::catalog::{Settings, Theme};
        let mut h = Host::new(seeded());
        h.send(Intent::Locale {
            languages: vec!["fr-FR".into(), "en-US".into()],
        });
        let snap = h.load().clone();
        assert_eq!((snap.lang, snap.settings), (Lang::En, Settings::default()));
        let meta = *h
            .srv
            .items
            .iter()
            .find(|(_, it)| it.link == CATALOG_LINK)
            .unwrap()
            .0;
        // A key this client does not know survives the write.
        h.srv.edit(meta, |it| {
            it.note = it
                .note
                .replace(r#"{"version":1,"#, r#"{"version":1,"later":true,"#);
        });

        let snap = h
            .run(Op::SetLang {
                lang: Some(Lang::Ja),
            })
            .clone();
        assert_eq!((snap.lang, snap.settings.lang), (Lang::Ja, Some(Lang::Ja)));
        assert_eq!(
            h.toasts.last().unwrap(),
            "設定を Raindrop アカウントに保存しました"
        );
        let note = &h.srv.items[&meta].note;
        assert!(note.contains(r#""settings":{"lang":"ja"}"#), "{note}");
        assert!(
            note.contains(r#""later":true"#) && note.contains("/life/travel"),
            "{note}"
        );
        assert_eq!(h.catalog.settings.lang, Some(Lang::Ja), "persisted");
        // The same choice again writes nothing.
        let calls = h.srv.log.len();
        h.run(Op::SetLang {
            lang: Some(Lang::Ja),
        });
        assert_eq!(h.srv.log.len(), calls);

        // Another device sets the theme: picked up on the next delta.
        h.srv.edit(meta, |it| {
            it.note = it
                .note
                .replace(r#""lang":"ja""#, r#""lang":"ja","theme":"dark""#);
        });
        let now = h.now();
        let snap = h.send(Intent::SyncNow { now }).clone();
        assert_eq!(snap.settings.theme, Some(Theme::Dark));

        // 跟瀏覽器 again: the browser's language.
        let snap = h.run(Op::SetLang { lang: None }).clone();
        assert_eq!((snap.lang, snap.settings.lang), (Lang::En, None));
        assert!(
            h.srv.items[&meta]
                .note
                .contains(r#""settings":{"theme":"dark"}"#)
        );

        // Offline: refused with a toast, nothing changes.
        let now = h.now();
        h.send(Intent::Online { now, online: false });
        let snap = h
            .run(Op::SetTheme {
                theme: Some(Theme::Light),
            })
            .clone();
        assert_eq!(snap.settings.theme, Some(Theme::Dark));
        assert_eq!(
            h.toasts.last().unwrap(),
            "Can't edit now: offline, not connected, the token was rejected, or the first sync has not finished."
        );
        assert_eq!(snap.status.unwrap().text, "Offline · read-only");

        // Sign-out keeps the browser's languages.
        let snap = h.send(Intent::SignOut).clone();
        assert_eq!((snap.lang, snap.settings), (Lang::En, Settings::default()));
    }

    #[test]
    fn a_dropped_settings_write_shows_the_account_value_again() {
        let mut h = Host::new(seeded());
        h.load();
        let n = h.srv.log.len();
        // The batch's delta fails: the batch ends and the account's language shows again.
        h.srv.fail_at.insert(n, 500);
        let snap = h
            .run(Op::SetLang {
                lang: Some(Lang::En),
            })
            .clone();
        assert!(snap.batch.is_none());
        assert_eq!(h.toasts.last().unwrap(), "Raindrop returned 500: injected");
        assert_eq!((snap.lang, snap.settings.lang), (Lang::ZhHant, None));
    }

    #[test]
    fn export_holds_the_cache_without_the_meta_raindrop() {
        let mut h = Host::new(seeded());
        let total = h.load().total;
        let j: Value = serde_json::from_str(&h.s.export(T0)).unwrap();
        assert_eq!(j["version"], 1);
        assert_eq!(j["exported"], "2026-12-17T00:00:00.000Z");
        let bookmarks = j["bookmarks"].as_array().unwrap();
        assert_eq!(
            (bookmarks.len(), total),
            (30, 30),
            "the counts the views show"
        );
        assert!(bookmarks.iter().all(|b| b["link"] != CATALOG_LINK));
        let ids: Vec<_> = bookmarks
            .iter()
            .map(|b| b["_id"].as_i64().unwrap())
            .collect();
        assert!(ids.windows(2).all(|w| w[0] < w[1]), "sorted by id");
        assert_eq!(j["collections"].as_array().unwrap().len(), 1);
        assert_eq!(j["catalog"]["version"], 1);
        assert!(j["catalog"]["tags"].get("/life/travel").is_some());
    }

    #[test]
    fn create_bookmark_posts_once_and_enters_the_pool() {
        let mut h = Host::new(seeded());
        let total = h.load().total;
        h.srv.tick(10);
        let before = h.srv.log.len();
        h.run(Op::CreateBookmark {
            link: " https://example.org/new ".into(),
            title: String::new(),
            tags: vec![p("/dev/rust"), p("/Dev/Rust"), p("/read/later")],
            collection: -1,
        });
        let posts: Vec<_> = h.srv.log[before..]
            .iter()
            .filter(|r| r.method == Method::Post)
            .collect();
        assert_eq!(posts.len(), 1, "one POST /raindrop");
        let (&id, it) = h.srv.items.iter().max_by_key(|(id, _)| **id).unwrap();
        assert_eq!(it.link, "https://example.org/new");
        assert_eq!(
            it.tags,
            ["/dev/rust", "/read/later"],
            "case-folded duplicates dropped"
        );
        assert_eq!(it.collection, -1);
        assert_eq!(h.last.total, total + 1);
        assert!(h.s.cache().pool.get(id).is_some());
        assert_eq!(
            h.toasts.last().unwrap(),
            "已新增「https://example.org/new」"
        );

        // Normalization (spec §8.5): scheme, host case and a trailing slash fold; queries do not.
        assert_eq!(h.s.duplicates("http://EXAMPLE.org/new/").len(), 1);
        assert!(h.s.duplicates("https://example.org/new?x=1").is_empty());
        assert!(h.s.duplicates("  ").is_empty());

        // An untagged add lands in the Inbox; a link that is not http(s) is refused.
        h.run(Op::CreateBookmark {
            link: "https://example.org/inbox".into(),
            title: "收件".into(),
            tags: Vec::new(),
            collection: -1,
        });
        assert_eq!(h.toasts.last().unwrap(), "已新增「收件」，在收件匣");
        let n = h.srv.log.len();
        h.run(Op::CreateBookmark {
            link: "/ftp://x".into(),
            title: String::new(),
            tags: Vec::new(),
            collection: -1,
        });
        assert!(h.srv.log[n..].iter().all(|r| r.method == Method::Get));
        assert_eq!(
            h.toasts.last().unwrap(),
            "網址要以 http:// 或 https:// 開頭。"
        );
    }

    #[test]
    fn edit_bookmark_sets_fields_with_one_put() {
        let mut h = Host::new(seeded());
        h.load();
        let id = h.s.cache().pool.records().next().unwrap().1.id;
        let tags = h.server_tags(id);
        h.srv.tick(10);
        let before = h.srv.log.len();
        let edit = |link: &str| Op::EditBookmark {
            id,
            title: Some(" 新標題 ".into()),
            link: Some(link.into()),
            note: Some("一行備註".into()),
        };
        h.run(edit("https://example.org/new"));
        let puts: Vec<_> = h.srv.log[before..]
            .iter()
            .filter(|r| r.method == Method::Put)
            .collect();
        assert_eq!(puts.len(), 1, "one PUT /raindrop/{{id}}");
        let it = &h.srv.items[&id];
        assert_eq!(
            (it.title.as_str(), it.link.as_str(), it.note.as_str()),
            ("新標題", "https://example.org/new", "一行備註")
        );
        assert_eq!(it.tags, tags, "tags untouched");
        assert_eq!(h.s.cache().pool.get(id).unwrap().title, "新標題");
        assert_eq!(h.toasts.last().unwrap(), "已儲存「新標題」");

        // The same values again change nothing; a link that is not http(s) is refused.
        let n = h.srv.log.len();
        h.run(edit("https://example.org/new"));
        assert!(h.srv.log[n..].iter().all(|r| r.method == Method::Get));
        h.run(edit("javascript:alert(1)"));
        assert_eq!(
            h.toasts.last().unwrap(),
            "網址要以 http:// 或 https:// 開頭。"
        );
        assert_eq!(h.srv.items[&id].link, "https://example.org/new");
    }

    /// D82: a title-only edit leaves a note written elsewhere alone.
    #[test]
    fn edit_bookmark_keeps_fields_changed_elsewhere() {
        let mut h = Host::new(seeded());
        h.load();
        let id = h.s.cache().pool.records().next().unwrap().1.id;
        h.srv.tick(10);
        h.srv.edit(id, |it| it.note = "from the phone".into());
        h.srv.tick(10);
        let before = h.srv.log.len();
        h.run(Op::EditBookmark {
            id,
            title: Some("T".into()),
            link: None,
            note: None,
        });
        let put = h.srv.log[before..]
            .iter()
            .find(|r| r.method == Method::Put)
            .unwrap();
        assert_eq!(put.body, Some(serde_json::json!({ "title": "T" })));
        assert_eq!(h.srv.items[&id].note, "from the phone");
        assert_eq!(h.s.cache().pool.get(id).unwrap().note, "from the phone");
        assert_eq!(h.toasts.last().unwrap(), "已儲存「T」");
    }

    #[test]
    fn script_first_pull_triage_rename_delete() {
        let mut h = Host::new(seeded());
        // First pull.
        let snap = h.load().clone();
        assert_eq!(snap.total, 30);
        assert_eq!(snap.inbox_count, 10);
        assert!(
            snap.can_edit && snap.status.is_none() && snap.banner.is_none(),
            "{snap:?}"
        );
        assert_eq!(
            row(&snap, "/life").unwrap().count,
            0,
            "empty tag from the catalog"
        );
        assert_eq!(h.bookmarks.len(), 31, "persisted, with the meta raindrop");
        assert!(h.sync.last_pull.is_some());
        assert_eq!(snap.sync, h.sync, "settings show the stored sync times");
        assert_eq!(snap.reconcile_calls, 3, "collections twice, one page of 31");

        // Inbox triage: select every Inbox bookmark, tag them.
        let snap = h.send(Intent::ShowInbox).clone();
        let ids: Vec<BookmarkId> = snap.list.iter().map(|b| b.id).collect();
        assert_eq!(ids.len(), 10);
        h.send(Intent::Select { ids: ids.clone() });
        h.srv.tick(10);
        let snap = h
            .run(Op::AddTag {
                ids: ids.clone(),
                tag: p("/read/later"),
            })
            .clone();
        assert_eq!(snap.inbox_count, 0);
        assert!(snap.list.is_empty());
        assert!(ids.iter().all(|id| h.server_tags(*id) == ["/read/later"]));
        assert!(h.bookmarks[&ids[0]].tags == ["/read/later"], "persisted");

        // Rename `read` to `reading`: one `/tags` call per string under it. The view shows
        // `read/later` and follows it.
        h.send(Intent::ShowTree {
            tag: Some(p("/read/later")),
            root: false,
        });
        h.srv.tick(10);
        let before = h.srv.log.len();
        let snap = h
            .run(Op::Rename {
                tag: p("/read"),
                name: "reading".into(),
            })
            .clone();
        let renames = h.srv.log[before..]
            .iter()
            .filter(|r| r.path == "/tags/0")
            .count();
        assert_eq!(renames, 2, "read and /read/later");
        assert!(row(&snap, "/reading").is_some() && row(&snap, "/read").is_none());
        assert!(h.server_tags(ids[0]) == ["/reading/later"]);
        assert_eq!(snap.view.tag, Some(p("/reading/later")));
        assert!(snap.view.open.contains(&p("/reading")));
        assert_eq!(snap.list.len(), 10);

        // Delete tag `reading`: confirmed first, with counts and the Inbox landings.
        h.srv.tick(10);
        let snap = h.run(Op::DeleteTag { tag: p("/reading") }).clone();
        assert!(snap.batch.is_none(), "nothing runs before the confirmation");
        let Some(Effect::Confirm {
            title,
            tags,
            lines,
            note,
            danger,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!("no dialog")
        };
        assert_eq!(title, "刪除 tag /reading？");
        assert_eq!(tags, ["/reading/later"]);
        assert!(danger);
        assert_eq!(
            lines[1],
            "20 個書籤會移除這些 tag；其中 10 個沒有其他 tag，會回到收件匣。"
        );
        assert_eq!(
            note.as_deref(),
            Some("Raindrop 呼叫 1 次"),
            "no catalog entry changes: one DELETE /tags/0"
        );
        let snap = h.yes().clone();
        assert_eq!(snap.inbox_count, 10);
        assert!(row(&snap, "/reading").is_none());
        assert_eq!(
            snap.view.tag, None,
            "the shown tag was deleted: the view goes up"
        );
        assert!(ids.iter().all(|id| h.server_tags(*id).is_empty()));
        // Each finished batch says what it did (page 21), nothing else.
        assert_eq!(
            h.toasts,
            [
                "10 個書籤加上「/read/later」，已離開收件匣",
                "「/read」已重新命名為「reading」",
                "已刪除 tag「/reading」，10 個回到收件匣",
            ]
        );

        // Reload from the stores the host persisted: the same view, then a delta.
        let tree = snap.tree.clone();
        h.s = Session::new();
        h.srv.tick(10);
        let snap = h.load().clone();
        assert_eq!(snap.tree, tree);
        assert_eq!(snap.total, 30);
        h.s.cache().pool.verify().unwrap();
    }

    /// Another device trashes a bookmark between a delete's read and its DELETE, which waits: for a
    /// connection, in the host, or after a 429 (D113). A second DELETE would remove it for good.
    #[test]
    fn a_delete_that_waits_reads_again() {
        for wait in ["offline", "held", "429"] {
            let mut h = Host::new(seeded());
            h.load();
            let ask = |h: &mut Host, i: Intent| {
                let snap = h.s.dispatch(i);
                snap.effects.into_iter().find_map(|e| match e {
                    Effect::Request {
                        id,
                        method,
                        path,
                        query,
                        body,
                        ..
                    } => Some((
                        id,
                        crate::backend::Request {
                            method,
                            path,
                            query,
                            body,
                        },
                    )),
                    _ => None,
                })
            };
            let now = h.now();
            let op = Op::DeleteBookmarks { ids: vec![1001] };
            let mut next = ask(&mut h, Intent::Run { now, op });
            if next.is_none() {
                let id = h.s.pending.keys().next().copied().unwrap();
                next = ask(&mut h, Intent::Confirmed { now, id });
            }
            let mut waited = false;
            while let Some((id, req)) = next {
                let read = req.method == Method::Get && req.path == "/raindrop/1001";
                let write = req.method == Method::Delete;
                let limited = write && !waited && wait == "429";
                if limited {
                    h.srv.fail_at.insert(h.srv.log.len(), 429);
                }
                let trash = |h: &mut Host| h.srv.edit(1001, |it| it.collection = -99);
                if write && !waited && wait == "held" {
                    waited = true;
                    trash(&mut h);
                    let now = h.now();
                    next = ask(&mut h, Intent::Held { now, id });
                    continue;
                }
                let r = h.srv.handle(&req);
                let now = h.now();
                let answer = Intent::Response {
                    now,
                    id,
                    status: r.status,
                    headers: r.headers,
                    body: r.body,
                };
                if read && !waited && wait == "offline" {
                    waited = true;
                    assert!(ask(&mut h, Intent::Online { now, online: false }).is_none());
                    assert!(ask(&mut h, answer).is_none());
                    trash(&mut h);
                    next = ask(&mut h, Intent::Online { now, online: true });
                } else if limited {
                    waited = true;
                    assert!(ask(&mut h, answer).is_none());
                    trash(&mut h);
                    h.srv.tick(1_797_495_289 - (now / 1000) as i64 + 1);
                    let now = h.now();
                    next = ask(&mut h, Intent::Tick { now });
                } else {
                    next = ask(&mut h, answer);
                }
            }
            assert!(waited, "{wait}");
            assert_eq!(h.srv.items[&1001].collection, -99, "{wait}");
        }
    }

    #[test]
    fn refusals_rate_limits_failures_and_offline() {
        let mut h = Host::new(seeded());
        h.load();
        // A refusal is a toast; nothing is sent.
        let before = h.srv.log.len();
        h.run(Op::Rename {
            tag: p("/nope"),
            name: "x".into(),
        });
        assert_eq!(h.toasts.pop().as_deref(), Some("找不到 tag /nope。"));
        assert_eq!(h.srv.log.len(), before);

        // A 429 waits for the reset; a Tick after it resumes.
        let at = h.srv.log.len();
        h.srv.fail_at.insert(at, 429);
        let snap = h
            .run(Op::AddTag {
                ids: vec![1001],
                tag: p("/x"),
            })
            .clone();
        assert!(
            snap.status
                .as_ref()
                .unwrap()
                .text
                .starts_with("Raindrop 限流 · "),
            "{snap:?}"
        );
        assert!(snap.batch.is_some());
        let wait = (1_797_495_289_000 - h.now()) / 1000 + 1;
        h.srv.tick(wait as i64);
        let now = h.now();
        let snap = h.send(Intent::Tick { now }).clone();
        assert!(snap.status.is_none() && snap.batch.is_none());
        assert!(h.server_tags(1001).contains(&"/x".to_string()));

        // A failure mid-batch: a dialog with what is done and what is left, then retry.
        let ids: Vec<BookmarkId> = (1001..=1004).collect();
        let at = h.srv.log.len();
        h.srv.fail_at.insert(at + 2 + 5, 500); // delta (2), two updates (read, write), then the third write fails
        let snap = h
            .run(Op::MoveTag {
                ids: ids.clone(),
                from: None,
                to: p("/q"),
            })
            .clone();
        assert!(snap.batch.as_ref().unwrap().failed);
        let Some(Effect::Confirm {
            title,
            lines,
            confirm,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!()
        };
        assert_eq!(title, "移動停在第 3 個");
        assert_eq!(lines[1], "前 2 個已經加上 /q，剩下 2 個沒動。");
        assert_eq!(confirm, "重試剩下 2 個");
        let snap = h.yes().clone();
        assert!(snap.batch.is_none());
        assert!(
            ids.iter()
                .all(|id| h.server_tags(*id).contains(&"/q".to_string()))
        );

        // 稍後 on a stopped batch drops it and its red progress (D20).
        let at = h.srv.log.len();
        h.srv.fail_at.insert(at + 2, 500); // delta (2), then the first update fails
        let snap = h
            .run(Op::AddTag {
                ids: vec![1001, 1002],
                tag: p("/later"),
            })
            .clone();
        assert!(snap.batch.as_ref().unwrap().failed);
        // One bulk call over two bookmarks: the counts are bookmarks, not calls (D24).
        assert_eq!(snap.batch.as_ref().unwrap().total, 2);
        let Some(Effect::Confirm { id, lines, .. }) = h.confirms.pop() else {
            panic!("no dialog")
        };
        assert_eq!(lines[0], "沒有寫入：Raindrop 回 500：injected");
        assert_eq!(lines[1], "前 0 個已經加上 /later，剩下 2 個沒動。");
        let snap = h.send(Intent::Dismissed { id }).clone();
        assert!(snap.batch.is_none(), "{snap:?}");
        assert!(!h.server_tags(1002).contains(&"/later".to_string()));

        // A bulk call over one bookmark names it (D24).
        let at = h.srv.log.len();
        h.srv.fail_at.insert(at + 2, 500);
        h.run(Op::AddTag {
            ids: vec![1002],
            tag: p("/later"),
        });
        let Some(Effect::Confirm { id, lines, .. }) = h.confirms.pop() else {
            panic!("no dialog")
        };
        let name = h.s.cache().pool.get(1002).unwrap().title.clone();
        assert_eq!(
            lines[0],
            format!("「{name}」沒有寫入：Raindrop 回 500：injected")
        );
        h.send(Intent::Dismissed { id });

        // A lost response: the write landed, so the dialog does not claim it did not (D18);
        // the retry finds it in place.
        let at = h.srv.log.len();
        h.lose_at.insert(at + 2);
        h.run(Op::AddTag {
            ids: vec![1003],
            tag: p("/lost"),
        });
        assert!(h.server_tags(1003).contains(&"/lost".to_string()));
        let Some(Effect::Confirm { lines, .. }) = h.confirms.last().cloned() else {
            panic!("no dialog")
        };
        let name = h.s.cache().pool.get(1003).unwrap().title.clone();
        assert_eq!(
            lines,
            [
                format!("「{name}」不確定有沒有寫入：連不上 api.raindrop.io。"),
                "前 0 個已經加上 /lost，剩下 1 個還沒確認。".to_string(),
            ]
        );
        let snap = h.yes().clone();
        assert!(snap.batch.is_none(), "{snap:?}");
        assert!(h.server_tags(1003).contains(&"/lost".to_string()));

        // Offline: read-only.
        let now = h.now();
        let snap = h.send(Intent::Online { now, online: false }).clone();
        assert!(!snap.can_edit);
        assert_eq!(snap.status.unwrap().text, "離線 · 唯讀");
        h.run(Op::AddTag {
            ids: vec![1001],
            tag: p("/y"),
        });
        assert_eq!(h.toasts.pop().as_deref(), Some(s::read_only()));

        // A 401: the token banner; editing stops until a new token.
        let now = h.now();
        h.send(Intent::Online { now, online: true });
        let at = h.srv.log.len();
        h.srv.fail_at.insert(at, 401);
        let now = h.now() + DELTA_EVERY_MS;
        let snap = h.send(Intent::Tick { now }).clone();
        assert_eq!(snap.auth, Auth::Rejected);
        assert_eq!(snap.banner.unwrap().text, s::banner_token_rejected());
        assert!(!snap.can_edit);
        let snap = h.send(Intent::TokenSaved { now }).clone();
        assert!(snap.can_edit && snap.banner.is_none());
    }

    fn many(n: usize) -> Server {
        let mut srv = Server::new();
        for _ in 0..n {
            srv.add(&["/a"], -1);
        }
        srv
    }

    /// D84: a first pull that lost its connection goes on by itself, and nothing is written until
    /// it ends.
    #[test]
    fn first_pull_goes_on_after_an_error() {
        let mut h = Host::new(many(120));
        h.lose_at.insert(3); // the second page
        let snap = h.load().clone();
        assert_eq!(h.srv.log.len(), 4);
        assert!(!snap.can_edit && snap.banner.is_some());
        assert_eq!(snap.status.unwrap().tone, Tone::Danger);
        h.run(Op::DeleteTag { tag: p("/a") });
        assert_eq!(h.toasts.pop().as_deref(), Some(s::read_only()));
        assert_eq!(h.srv.log.len(), 4, "nothing sent");

        h.srv.tick(5);
        let now = h.now();
        h.send(Intent::Tick { now });
        assert_eq!(h.srv.log.len(), 4, "not at every tick");
        // A server error on the retry waits again.
        h.srv.fail_at.insert(4, 500);
        h.srv.tick(30);
        let now = h.now();
        let snap = h.send(Intent::Tick { now }).clone();
        assert_eq!(h.srv.log.len(), 5);
        assert!(!snap.can_edit && snap.status.is_some());
        // Focus goes on at once, from the page it stopped at.
        let snap = h.send(Intent::Focus { now }).clone();
        assert_eq!(h.srv.log.len(), 7, "the second and third page only");
        assert!(snap.can_edit && snap.status.is_none() && snap.banner.is_none());
        assert_eq!(snap.total, 120);
        assert!(h.sync.last_pull.is_some());
    }

    /// D122: a delta or a reconcile that lost its connection goes on from the same page, and no old
    /// error stays while it runs.
    #[test]
    fn later_syncs_go_on_after_an_error() {
        let mut h = Host::new(many(1_100));
        h.srv.tick(2 * 3600);
        h.load();
        h.srv.tick(86_400);
        let ids: Vec<BookmarkId> = h.srv.items.keys().copied().collect();
        for id in &ids[..120] {
            h.srv.edit(*id, |it| it.tags = vec!["/b".into()]);
        }
        let pages = |h: &Host, from: usize| -> Vec<String> {
            h.srv.log[from..]
                .iter()
                .map(|r| {
                    let page = r.query.iter().find(|(k, _)| k == "page");
                    format!("{} {}", r.path, page.map_or("", |(_, v)| v))
                })
                .collect()
        };
        // The day's delta, then its reconcile: each loses its second page.
        let at = h.srv.log.len();
        h.lose_at.insert(at + 1);
        let now = h.now();
        let snap = h.send(Intent::Focus { now }).clone();
        assert_eq!(h.srv.log.len(), at + 2);
        assert_eq!(snap.status.unwrap().tone, Tone::Danger);
        assert!(snap.can_edit, "only the first pull blocks a change");
        h.srv.tick(5);
        let now = h.now();
        h.send(Intent::Tick { now });
        assert_eq!(h.srv.log.len(), at + 2, "not at every tick");
        h.lose_at.insert(at + 2 + 3 + 2 + 1);
        h.srv.tick(30);
        let now = h.now();
        let snap = h.send(Intent::Tick { now }).clone();
        assert_eq!(
            pages(&h, at)[1..],
            [
                "/raindrops/0 1",
                "/raindrops/0 1",
                "/raindrops/0 2",
                "/raindrops/-99 0",
                "/collections ",
                "/collections/childrens ",
                "/raindrops/0 0",
                "/raindrops/0 1",
            ]
        );
        assert!(snap.status.is_some());
        assert_eq!(h.s.cache().pool.get(ids[0]).unwrap().tags, ["/b"]);
        // 完整比對 by hand goes on at once.
        let from = h.srv.log.len();
        let now = h.now();
        let snap = h.send(Intent::ReconcileNow { now }).clone();
        assert_eq!(pages(&h, from)[0], "/raindrops/0 1");
        assert_eq!(h.srv.log.len(), from + 22, "pages 1 to 22, no second pass");
        assert!(snap.status.is_none());
        assert_eq!(
            h.sync.last_reconcile.as_deref().map(|t| &t[..10]),
            Some(&iso(now)[..10])
        );

        // While the next try runs, the line says so.
        h.lose_at.insert(h.srv.log.len());
        let now = h.now();
        h.send(Intent::SyncNow { now });
        assert!(h.s.error.is_some());
        let snap = h.s.dispatch(Intent::Focus { now });
        assert_eq!(snap.status.unwrap().text, s::status_syncing());

        // An answer that will not change ends the delta.
        let mut h = Host::new(many(1_100));
        h.load();
        h.srv.fail_at.insert(h.srv.log.len(), 400);
        let now = h.now();
        let snap = h.send(Intent::SyncNow { now }).clone();
        assert!(h.s.reads.is_empty() && snap.status.is_some());
    }

    /// D88: each stopped batch belongs to its own dialog.
    #[test]
    fn two_stopped_batches_stay_apart() {
        let mut h = Host::new(many(3));
        h.load();
        let mut stop = |id: BookmarkId, tag: &str| {
            let at = h.srv.log.len();
            h.srv.fail_at.insert(at + 2, 500);
            h.run(Op::AddTag {
                ids: vec![id],
                tag: p(tag),
            });
        };
        stop(1001, "one");
        stop(1002, "two");
        stop(1003, "three");
        let ids: Vec<EffectId> = h
            .confirms
            .iter()
            .map(|c| match c {
                Effect::Confirm { id, .. } => *id,
                _ => unreachable!(),
            })
            .collect();
        assert_eq!(ids.len(), 3);
        let now = h.now();
        h.send(Intent::Confirmed { now, id: ids[0] });
        assert_eq!(h.server_tags(1001), ["/a", "one"]);
        assert_eq!(h.server_tags(1002), ["/a"]);
        let snap = h.send(Intent::Dismissed { id: ids[1] }).clone();
        assert!(snap.batch.unwrap().failed, "the third is still stopped");
        let snap = h.send(Intent::Confirmed { now, id: ids[2] }).clone();
        assert!(snap.batch.is_none());
        assert_eq!(h.server_tags(1002), ["/a"], "dropped");
        assert_eq!(h.server_tags(1003), ["/a", "three"]);
    }

    /// D90: one lost-catalog dialog at a time, and one rebuild.
    #[test]
    fn a_lost_catalog_asks_once_at_a_time() {
        let mut h = Host::new(seeded());
        h.load();
        let meta = h.catalog.meta.unwrap();
        h.srv.edit(meta, |it| it.collection = -99);
        for _ in 0..3 {
            let now = h.now();
            h.send(Intent::SyncNow { now });
        }
        assert_eq!(h.confirms.len(), 1);
        // 稍後: the next sync asks again.
        let Some(Effect::Confirm { id, .. }) = h.confirms.pop() else {
            panic!()
        };
        h.send(Intent::Dismissed { id });
        assert_eq!(h.confirms.len(), 0);
        let now = h.now();
        h.send(Intent::SyncNow { now });
        assert_eq!(h.confirms.len(), 1);
        // Back from the trash while the dialog is open: 重建 builds no second catalog.
        h.srv.edit(meta, |it| it.collection = -1);
        let now = h.now();
        h.send(Intent::SyncNow { now });
        let n = h.srv.items.len();
        h.yes();
        assert_eq!(h.srv.items.len(), n);
        // Lost again: one rebuild creates one.
        h.srv.edit(meta, |it| it.collection = -99);
        let now = h.now();
        h.send(Intent::SyncNow { now });
        h.yes();
        assert_eq!(h.srv.items.len(), n + 1);
        assert!(h.confirms.is_empty());
    }

    #[test]
    fn large_batch_and_lost_catalog() {
        let mut h = Host::new(seeded());
        h.load();
        let all: Vec<BookmarkId> = h.s.cache().pool.records().map(|(_, b)| b.id).collect();
        let snap = h
            .run(Op::AddTag {
                ids: all.clone(),
                tag: p("/big"),
            })
            .clone();
        assert!(
            snap.batch.is_none() && h.confirms.is_empty(),
            "one bulk append"
        );
        assert!(
            all.iter()
                .all(|id| h.server_tags(*id).contains(&"/big".to_string()))
        );
        // Per-bookmark removal from 29 of 30: over 20 requests, shown first.
        h.run(Op::RemoveTag {
            ids: all[1..].to_vec(),
            tag: p("/big"),
        });
        let Some(Effect::Confirm {
            title,
            note,
            confirm,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!()
        };
        assert_eq!(title, "移除 tag 29 個書籤？");
        assert_eq!(note.as_deref(), Some("Raindrop 呼叫 58 次，約 30 秒"));
        assert_eq!(confirm, "開始");
        h.yes();
        assert!(!h.server_tags(all[1]).contains(&"/big".to_string()));

        // The catalog trashed elsewhere: one dialog per sync; rebuilt on confirmation.
        let meta = h.catalog.meta.unwrap();
        h.srv.edit(meta, |it| it.collection = -99);
        let now = h.now();
        let snap = h.send(Intent::SyncNow { now }).clone();
        assert_eq!(snap.warning, Some(Warning::CatalogLost));
        let Some(Effect::Confirm { title, confirm, .. }) = h.confirms.last().cloned() else {
            panic!()
        };
        assert_eq!(
            (title.as_str(), confirm.as_str()),
            ("tag 目錄不見了", "重建")
        );
        let snap = h.yes().clone();
        assert_eq!(snap.warning, None);
        assert!(row(&snap, "/life/travel").is_none() && row(&snap, "/life").is_some());
        assert_ne!(h.catalog.meta, Some(meta));
    }

    /// The keyword list shares the query, and subtree mode lists and edits the whole subtree
    /// (spec §8.1, §8.2; design pages 26, 35).
    #[test]
    fn keywords_and_subtree_mode() {
        use crate::query::Mark;
        let mut srv = Server::new();
        let direct = srv.add(&["/dev/rust"], -1);
        let two = srv.add(&["/dev/rust/async", "/dev/rust/wasm", "/read/later"], -1);
        let one = srv.add(&["/dev/rust/async"], -1);
        srv.add(&["/dev/web"], -1);
        let mut h = Host::new(srv);
        h.load();

        h.send(Intent::SetSubtree { on: true });
        h.send(Intent::SetKeyword {
            name: "rust".into(),
            mark: Mark::Include,
        });
        let snap = h
            .send(Intent::SetKeyword {
                name: "async".into(),
                mark: Mark::Exclude,
            })
            .clone();
        assert_eq!(snap.view.query, "rust -async");
        assert_eq!(snap.list.len(), 1);
        let async_row = snap.keywords.iter().find(|r| r.name == "async").unwrap();
        assert_eq!(
            (async_row.mark, async_row.level),
            (Mark::Exclude, crate::views::KeywordLevel::Exclude)
        );
        let snap = h
            .send(Intent::SetKeyword {
                name: "async".into(),
                mark: Mark::None,
            })
            .clone();
        assert_eq!(snap.view.query, "rust");
        h.send(Intent::SetQuery {
            query: String::new(),
        });
        h.send(Intent::SetSubtree { on: false });

        // Default: direct members only; subtree mode: the subtree once, with relative paths.
        let snap = h
            .send(Intent::ShowTree {
                tag: Some(p("/dev/rust")),
                root: false,
            })
            .clone();
        assert_eq!(snap.list.iter().map(|b| b.id).collect::<Vec<_>>(), [direct]);
        assert!(snap.under.is_empty());
        let folders = |s: &Snapshot| {
            s.folders
                .iter()
                .map(|r| (r.path.clone(), r.count))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            folders(&snap),
            [
                ("/dev/rust/async".to_string(), 2),
                ("/dev/rust/wasm".to_string(), 1)
            ],
            "只列這層 lists the child tags first (D42)"
        );
        let snap = h.send(Intent::SetSubtree { on: true }).clone();
        assert!(snap.folders.is_empty(), "含子 tag lists no folders");
        let listed: Vec<(BookmarkId, Vec<String>)> = snap
            .list
            .iter()
            .map(|b| b.id)
            .zip(snap.under.clone())
            .collect();
        assert_eq!(
            listed,
            [
                (one, vec!["async".to_string()]),
                (two, vec!["async".to_string(), "wasm".to_string()]),
                (direct, vec![]),
            ]
        );

        // Two tags inside the subtree: the move asks first, names both, keeps the rest.
        h.run(Op::MoveWithin {
            ids: vec![two],
            root: p("/dev/rust"),
            to: p("/read/book"),
        });
        let Some(Effect::Confirm {
            title,
            tags,
            lines,
            confirm,
            danger,
            ..
        }) = h.confirms.last().cloned()
        else {
            panic!("no dialog")
        };
        assert_eq!(title, "移動這個書籤的 2 個 tag？");
        assert_eq!(tags, ["/dev/rust/async", "/dev/rust/wasm"]);
        assert_eq!(lines, ["都換成 /read/book；其他 tag 保留。"]);
        assert_eq!((confirm.as_str(), danger), ("移動", false));
        h.yes();
        assert_eq!(h.server_tags(two), ["/read/book", "/read/later"]);

        // One tag each: no dialog; the remove runs and the emptied bookmark goes to the Inbox.
        let before = h.confirms.len();
        let snap = h
            .run(Op::RemoveWithin {
                ids: vec![one, direct],
                root: p("/dev/rust"),
            })
            .clone();
        assert_eq!(h.confirms.len(), before);
        assert!(h.server_tags(one).is_empty() && h.server_tags(direct).is_empty());
        assert_eq!(snap.inbox_count, 2);
        assert!(
            h.s.cache().pool.find(&p("/dev/rust/wasm")).is_some(),
            "emptied tags stay"
        );
    }

    #[test]
    fn views_and_health() {
        let mut h = Host::new(seeded());
        h.load();
        let snap = h
            .send(Intent::SetQuery {
                query: "rust".into(),
            })
            .clone();
        assert_eq!(
            (snap.list.len(), snap.matches),
            (10, 10),
            "no place lists all"
        );
        assert_eq!(
            snap.tree
                .iter()
                .map(|r| r.path.as_str())
                .collect::<Vec<_>>(),
            ["/dev"]
        );
        let snap = h
            .send(Intent::SetQuery {
                query: "\"open".into(),
            })
            .clone();
        assert_eq!(snap.query_error.as_deref(), Some("引號沒有關上。"));
        h.send(Intent::SetQuery {
            query: String::new(),
        });
        let snap = h
            .send(Intent::ShowTree {
                tag: Some(p("/dev/rust")),
                root: false,
            })
            .clone();
        assert_eq!(snap.list.len(), 10);
        assert!(row(&snap, "/dev/rust").is_some(), "ancestors open");
        let snap = h
            .send(Intent::ShowTree {
                tag: None,
                root: true,
            })
            .clone();
        assert_eq!(snap.keywords[0].count, 20);
        let snap = h.send(Intent::ShowHealth).clone();
        let hv = snap.health.unwrap();
        assert!(
            hv.findings
                .iter()
                .any(|f| f.check == "空 tag" && f.action == "刪除 tag…")
        );
        assert_eq!(hv.numbers.bookmarks, 30);
        let snap = h.send(Intent::SetCollection { id: Some(-1) }).clone();
        assert_eq!(snap.collections[0].count, 30);
        // Another collection selected: the list narrows, the facet still counts under the
        // query alone (D2).
        let snap = h.send(Intent::SetCollection { id: Some(7) }).clone();
        assert!(snap.list.is_empty());
        assert_eq!(snap.collections[0].count, 30);
        let snap = h
            .send(Intent::SetQuery {
                query: "/dev/rust".into(),
            })
            .clone();
        assert_eq!(snap.collections[0].count, 10);
        h.send(Intent::SetQuery { query: "".into() });
        h.send(Intent::SetCollection { id: None });
        assert!(snap.catalog_used > 0 && snap.catalog_limit == CATALOG_LIMIT);
    }

    /// One intent opens or folds every branch, also those a filter leaves out (D144).
    #[test]
    fn open_all_opens_and_folds_every_branch() {
        let mut srv = Server::new();
        srv.add(&["/dev/rust/wasm"], -1);
        srv.add(&["/life/food"], -1);
        srv.add(&["/read"], -1);
        let mut h = Host::new(srv);
        h.load();
        let paths = |s: &Snapshot| s.tree.iter().map(|r| r.path.clone()).collect::<Vec<_>>();
        let all = [
            "/dev",
            "/dev/rust",
            "/dev/rust/wasm",
            "/life",
            "/life/food",
            "/read",
        ];
        h.send(Intent::ShowTree {
            tag: None,
            root: true,
        });
        h.send(Intent::SetQuery {
            query: "food".into(),
        });
        let snap = h.send(Intent::OpenAll { on: true }).clone();
        assert_eq!(paths(&snap), ["/life", "/life/food"]);
        let snap = h.send(Intent::ClearFilters).clone();
        assert_eq!(paths(&snap), all);
        assert_eq!(
            snap.view.open,
            [p("/dev"), p("/dev/rust"), p("/life")].into()
        );
        // Folding leaves nothing open further down, and the shown place stays.
        h.send(Intent::ShowTree {
            tag: Some(p("/dev/rust/wasm")),
            root: false,
        });
        let snap = h.send(Intent::OpenAll { on: false }).clone();
        assert_eq!(paths(&snap), ["/dev", "/life", "/read"]);
        assert!(snap.view.open.is_empty());
        assert_eq!(snap.view.tag, Some(p("/dev/rust/wasm")));
    }

    /// The one view (D134): place, keywords, text and collection stack on one list, and each count
    /// leaves out only its own kind of filter.
    #[test]
    fn filters_stack_in_one_view() {
        use crate::query::Mark;
        let mut srv = Server::new();
        let work = srv.add_collection("Work");
        let a = srv.add(&["/dev/rust"], -1);
        let b = srv.add(&["/dev/rust/wasm", "/read"], -1);
        let c = srv.add(&["/dev/web"], work);
        let d = srv.add(&[], -1);
        let e = srv.add(&["/life"], work);
        for (id, title) in [
            (a, "Rust 設計"),
            (b, "設計 wasm"),
            (c, "網頁"),
            (d, "設計"),
            (e, "旅行"),
        ] {
            srv.edit(id, |it| it.title = title.into());
        }
        let mut h = Host::new(srv);
        let ids = |s: &Snapshot| -> BTreeSet<BookmarkId> { s.list.iter().map(|b| b.id).collect() };
        let tree = |s: &Snapshot| -> Vec<String> {
            s.tree
                .iter()
                .map(|r| format!("{} {}", r.path, r.count))
                .collect()
        };
        let folders = |s: &Snapshot| -> Vec<String> {
            s.folders
                .iter()
                .map(|r| format!("{} {}", r.path, r.count))
                .collect()
        };
        let keyword = |s: &Snapshot, k: &str| s.keywords.iter().find(|r| r.key == k).unwrap().count;
        let collection =
            |s: &Snapshot, id| s.collections.iter().find(|r| r.id == id).unwrap().count;
        h.load();

        // Root: 只列這層 lists the top-level tags and no bookmark, 含子 tag every bookmark.
        let snap = h
            .send(Intent::ShowTree {
                tag: None,
                root: true,
            })
            .clone();
        assert!(snap.list.is_empty());
        assert_eq!(folders(&snap), ["/dev 3", "/life 1", "/read 1"]);
        assert_eq!((snap.root_count, snap.matches), (5, 5));
        assert_eq!(keyword(&snap, "wasm"), 1);
        let snap = h.send(Intent::SetSubtree { on: true }).clone();
        assert_eq!(ids(&snap), [a, b, c, d, e].into());
        assert!(snap.folders.is_empty() && snap.under.is_empty());
        h.send(Intent::SetSubtree { on: false });

        // Text: the tree and the keywords count within it; the switch does not move.
        let snap = h
            .send(Intent::SetText {
                text: "設計".into(),
                exact: false,
            })
            .clone();
        assert!(snap.list.is_empty() && !snap.view.subtree);
        assert_eq!(folders(&snap), ["/dev 2", "/read 1"]);
        assert_eq!((snap.root_count, snap.matches), (3, 3));

        // A place on top: its keywords count within it, the tree does not.
        let snap = h
            .send(Intent::ShowTree {
                tag: Some(p("/dev/rust")),
                root: false,
            })
            .clone();
        assert_eq!(ids(&snap), [a].into());
        assert_eq!((snap.root_count, snap.matches), (3, 2));
        assert_eq!(tree(&snap), ["/dev 2", "/dev/rust 2", "/read 1"]);
        assert_eq!((keyword(&snap, "wasm"), keyword(&snap, "web")), (1, 0));

        // A keyword on top.
        let snap = h
            .send(Intent::SetKeyword {
                name: "wasm".into(),
                mark: Mark::Any,
            })
            .clone();
        assert_eq!(snap.view.query, "wasm|");
        assert_eq!(snap.view.tag, Some(p("/dev/rust")), "the place stays");
        assert!(snap.list.is_empty());
        assert_eq!(folders(&snap), ["/dev/rust/wasm 1"]);
        assert_eq!((snap.root_count, snap.matches), (1, 1));
        assert_eq!(
            snap.chips
                .iter()
                .map(|c| (c.name.as_str(), c.mark))
                .collect::<Vec<_>>(),
            [("wasm", Mark::Any)]
        );

        // Collections count within place, keywords and text, not their own choice.
        h.send(Intent::ClearFilters);
        let snap = h.send(Intent::SetCollection { id: Some(work) }).clone();
        assert_eq!(
            (snap.view.query.as_str(), snap.view.text.as_str()),
            ("", "")
        );
        assert_eq!(
            snap.view.tag,
            Some(p("/dev/rust")),
            "clearing keeps the place"
        );
        assert_eq!((collection(&snap, work), collection(&snap, -1)), (0, 2));
        assert_eq!(
            tree(&snap),
            ["/dev 1", "/dev/rust 0", "/dev/web 1", "/life 1"],
            "the place stays with 0"
        );
        assert_eq!((snap.root_count, snap.matches), (2, 0));
        h.send(Intent::SetCollection { id: None });

        // The Inbox is filtered by both; its keywords count over the one view.
        h.send(Intent::SetText {
            text: "設計".into(),
            exact: true,
        });
        let snap = h.send(Intent::ShowInbox).clone();
        assert_eq!(ids(&snap), [d].into());
        assert_eq!(keyword(&snap, "wasm"), 1);
        let snap = h
            .send(Intent::SetText {
                text: "zzz".into(),
                exact: true,
            })
            .clone();
        assert!(snap.list.is_empty() && snap.view.exact);

        // Suggestions count without the text being typed.
        let hits = h.s.suggest("w", 8);
        assert_eq!(
            hits.iter()
                .map(|c| (c.path.as_str(), c.count))
                .collect::<Vec<_>>(),
            [("wasm", 1), ("web", 1)]
        );

        // An older term leaves by its own text.
        h.send(Intent::SetQuery {
            query: "/dev/rust */rust/wasm rust".into(),
        });
        let snap = h
            .send(Intent::DropTerm {
                term: "*/rust/wasm".into(),
            })
            .clone();
        assert_eq!(snap.view.query, "/dev/rust rust");

        // Pivot: keywords count within the shown row.
        h.send(Intent::ClearFilters);
        let snap = h
            .send(Intent::ShowPivot {
                keyword: "rust".into(),
                path: vec!["wasm".into()],
            })
            .clone();
        assert_eq!((keyword(&snap, "read"), keyword(&snap, "web")), (1, 0));
    }

    /// Every key of a JSON value, recursively.
    fn keys(v: &Value, out: &mut BTreeSet<String>) {
        match v {
            Value::Object(m) => {
                for (k, x) in m {
                    out.insert(k.to_lowercase());
                    keys(x, out);
                }
            }
            Value::Array(a) => a.iter().for_each(|x| keys(x, out)),
            _ => {}
        }
    }

    #[test]
    fn no_token_anywhere() {
        let mut h = Host::new(seeded());
        h.load();
        h.run(Op::AddTag {
            ids: vec![1001],
            tag: p("/x"),
        });
        h.run(Op::DeleteTag { tag: p("/dev") });
        h.yes();
        let mut k = BTreeSet::new();
        for v in &h.wire {
            keys(v, &mut k);
            let text = v.to_string().to_lowercase();
            assert!(!text.contains("authorization") && !text.contains("bearer"));
        }
        let tokenish: Vec<&String> = k
            .iter()
            .filter(|k| k.contains("token") || k.contains("secret") || k.contains("auth_"))
            .collect();
        assert_eq!(
            tokenish,
            ["has_token"],
            "only the flag that a token is stored"
        );
        assert!(k.contains("effects") && k.contains("intent"));
    }

    #[test]
    fn serde_round_trips() {
        let op = Op::Merge {
            from: p("/a"),
            into: p("/b/c"),
        };
        let intents = vec![
            Intent::Load {
                now: 1,
                has_token: true,
                online: true,
                bookmarks: vec![crate::pool::tests::bm(1, &["/a/b"])],
                collections: vec![Collection {
                    id: 5,
                    title: "C".into(),
                    parent: Some(2),
                }],
                catalog: CatalogStore {
                    meta: Some(9),
                    entries: BTreeMap::from([(p("/e"), TagEntry::default())]),
                    settings: Default::default(),
                    queries: Default::default(),
                    filters: Default::default(),
                },
                sync: SyncState {
                    last_pull: Some("2026-12-17T00:00:00.000Z".into()),
                    ..Default::default()
                },
            },
            Intent::TokenSaved { now: 1 },
            Intent::SignOut,
            Intent::Online {
                now: 1,
                online: false,
            },
            Intent::Focus { now: 1 },
            Intent::Tick { now: 1 },
            Intent::Response {
                now: 1,
                id: 2,
                status: 200,
                headers: BTreeMap::from([("/a".into(), "/b".into())]),
                body: "{}".into(),
            },
            Intent::NetworkError { now: 1, id: 2 },
            Intent::PersistFailed {
                id: 3,
                message: "m".into(),
            },
            Intent::Confirmed { now: 1, id: 4 },
            Intent::Dismissed { id: 4 },
            Intent::Run {
                now: 1,
                op: op.clone(),
            },
            Intent::SyncNow { now: 1 },
            Intent::ReconcileNow { now: 1 },
            Intent::ShowTree {
                tag: Some(p("/a/I\\/O")),
                root: false,
            },
            Intent::ShowInbox,
            Intent::ShowHealth,
            Intent::ToggleOpen { tag: p("/a") },
            Intent::OpenAll { on: true },
            Intent::SetQuery {
                query: "a -b".into(),
            },
            Intent::SetText {
                text: "設計 -x".into(),
                exact: true,
            },
            Intent::DropTerm {
                term: "/a/b".into(),
            },
            Intent::ClearFilters,
            Intent::SetCollection { id: Some(-1) },
            Intent::Select { ids: vec![1, 2] },
            Intent::SetMaxDepth { depth: 3 },
        ];
        for i in intents {
            let j = serde_json::to_string(&i).unwrap();
            assert_eq!(serde_json::from_str::<Intent>(&j).unwrap(), i, "{j}");
        }
        let effects = vec![
            Effect::Request {
                id: 1,
                base_url: "u".into(),
                method: Method::Put,
                path: "/tags/0".into(),
                query: vec![("/a".into(), "/b".into())],
                body: Some(serde_json::json!({ "tags": ["/x"] })),
            },
            Effect::Persist {
                id: 2,
                upserts: vec![crate::pool::tests::bm(1, &[])],
                deletes: vec![3],
                collections: Some(vec![]),
                catalog: Some(CatalogStore::default()),
                sync_state: Some(SyncState::default()),
            },
            Effect::Toast {
                id: 3,
                text: "t".into(),
                tone: Tone::Danger,
                action: None,
            },
            Effect::Confirm {
                id: 4,
                title: "t".into(),
                tags: vec!["/a".into()],
                lines: vec!["l".into()],
                note: None,
                confirm: "c".into(),
                cancel: "x".into(),
                danger: true,
                unasked: false,
            },
        ];
        for e in effects {
            let j = serde_json::to_string(&e).unwrap();
            assert_eq!(serde_json::from_str::<Effect>(&j).unwrap(), e, "{j}");
        }
        let mut h = Host::new(seeded());
        h.load();
        h.send(Intent::ShowHealth);
        let snap = h.s.snapshot();
        let j = serde_json::to_string(&snap).unwrap();
        assert_eq!(serde_json::from_str::<Snapshot>(&j).unwrap(), snap);
    }
}
