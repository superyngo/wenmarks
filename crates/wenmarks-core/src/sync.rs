//! Sync and write batches (spec §7). Each job is a state machine: [`Job::next`] gives the next
//! request, [`Job::receive`] takes its response. Nothing here performs I/O or reads a clock; the
//! time a job starts is passed in as an ISO string.
//!
//! - [`FullPass`]: the first pull (collections, then every page, then the Tag catalog) and the
//!   reconcile (the same listing; anything not listed is asked for by id, spec §7.3).
//! - [`Delta`]: changes since the day of the last delta over `0` and the trash `-99`.
//! - [`Batch`]: a write. It starts with a delta, plans against the result, runs the calls in
//!   order, applies only what the server confirms, and stops at the first failure.
//! - [`CatalogJob::recreate`]: rebuilds a lost Tag catalog, only on the owner's confirmation.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::backend::{
    Backend, BackendError, Bucket, Call, NewBookmark, PER_PAGE, Page, Request, Response, plan_calls,
};
use crate::catalog::{
    self, CATALOG_COLLECTION, CATALOG_LIMIT, CATALOG_LINK, CATALOG_TITLE, CatalogError, Queries,
    SavedFilter, Setting, Settings, TagEntry,
};
use crate::health::normalize_url;
use crate::ops::{Edit, Op, Record, Refusal, plan};
use crate::path::TagPath;
use crate::pool::Pool;
use crate::record::{Bookmark, BookmarkId, Collection, CollectionId};

/// Accounts this small reconcile on every start (spec §7.3): at most 20 listing requests.
pub const SMALL_ACCOUNT: usize = 1_000;
/// A batch over this many requests shows its count and time first (spec §7.6).
pub const ESTIMATE_OVER: usize = 20;

/// The `sync` store (spec §6). Times are ISO strings from the host.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncState {
    pub last_pull: Option<String>,
    pub last_delta: Option<String>,
    pub last_reconcile: Option<String>,
    /// Listed copies to ignore, because the app or the server changed the bookmark since.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty", with = "as_list")]
    pub superseded: BTreeMap<BookmarkId, Superseded>,
}

/// A bulk call returns no new `lastUpdate` and a removed bookmark leaves no record, so a listing
/// that lags would bring the old copy back, also after a reload (D108, D111).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Superseded {
    /// A listed copy whose `last_update` is not newer than this is an old one.
    pub before: String,
    /// The last delta when it was noted: it is dropped 1 to 2 days later.
    pub at: String,
}

/// A map with number keys as a list of pairs: a JS object has string keys only.
mod as_list {
    use super::{BTreeMap, BookmarkId, Deserialize, Superseded};

    type Map = BTreeMap<BookmarkId, Superseded>;

    pub fn serialize<S: serde::Serializer>(m: &Map, s: S) -> Result<S::Ok, S::Error> {
        s.collect_seq(m)
    }

    pub fn deserialize<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Map, D::Error> {
        Ok(Vec::deserialize(d)?.into_iter().collect())
    }
}

/// The `catalog` store (spec §6): the meta raindrop's id and the parsed catalog.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogStore {
    pub meta: Option<BookmarkId>,
    pub entries: BTreeMap<TagPath, TagEntry>,
    /// The account's settings (spec §8.10).
    #[serde(default)]
    pub settings: Settings,
    /// Saved queries of keywords alone, by name.
    #[serde(default)]
    pub queries: BTreeMap<String, String>,
    /// The other saved queries. They stay out of `queries`, as a client from before them (a
    /// rollback, an old tab) could not start on an object there.
    #[serde(default)]
    pub filters: Queries,
}

/// A problem with the Tag catalog the owner sees.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "warning", rename_all = "snake_case")]
pub enum Warning {
    /// The meta raindrop is in the trash or gone; recreated only on confirmation (spec §4.1).
    CatalogLost,
    /// Its `note` cannot be read; the cached catalog stays in use.
    CatalogUnreadable { detail: String },
}

/// Why a job stopped.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SyncError {
    Backend {
        error: BackendError,
    },
    Refused {
        refusal: Refusal,
    },
    /// The request never got an answer (the host's fetch failed).
    Network,
    CatalogLost,
    CatalogUnreadable {
        detail: String,
    },
}

impl SyncError {
    pub fn message(&self) -> String {
        crate::strings::sync_error(self)
    }

    /// No answer or a server error: the same request may work later (D122).
    pub fn passing(&self) -> bool {
        match self {
            SyncError::Network => true,
            SyncError::Backend {
                error: BackendError::Status { status, .. },
            } => *status >= 500,
            _ => false,
        }
    }

    /// A 429: wait and send the same request again; not a failure (spec §7.4).
    pub fn retry_at(&self) -> Option<Option<u64>> {
        match self {
            SyncError::Backend {
                error: BackendError::RateLimited { reset },
            } => Some(*reset),
            _ => None,
        }
    }
}

impl From<BackendError> for SyncError {
    fn from(error: BackendError) -> Self {
        SyncError::Backend { error }
    }
}

impl From<Refusal> for SyncError {
    fn from(refusal: Refusal) -> Self {
        SyncError::Refused { refusal }
    }
}

fn detail(e: CatalogError) -> String {
    match e {
        CatalogError::Malformed(m) => m,
        CatalogError::Version(v) => format!("version {v}"),
    }
}

fn unreadable(e: CatalogError) -> SyncError {
    SyncError::CatalogUnreadable { detail: detail(e) }
}

/// What changed since the last [`Cache::take_dirty`], for the host to persist.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Dirty {
    /// Bookmarks upserted or removed: persist the current record, or delete it when absent.
    pub bookmarks: BTreeSet<BookmarkId>,
    pub collections: bool,
    pub catalog: bool,
    pub sync: bool,
}

/// Everything synced: the pool (with meta raindrops kept aside), collections, the catalog's
/// meta id, the sync times, and a catalog warning.
#[derive(Clone, Debug, Default)]
pub struct Cache {
    pub pool: Pool,
    collections: BTreeMap<CollectionId, Collection>,
    meta: Option<BookmarkId>,
    settings: Settings,
    sync: SyncState,
    warning: Option<Warning>,
    dirty: Dirty,
}

impl Cache {
    /// Builds the cache from the stores the host read (spec §6).
    pub fn load(
        records: impl IntoIterator<Item = Bookmark>,
        collections: impl IntoIterator<Item = Collection>,
        catalog: CatalogStore,
        sync: SyncState,
    ) -> Self {
        let mut pool = Pool::load(records, catalog.entries);
        let plain = catalog.queries.iter();
        let mut queries: Queries = plain.map(|(n, q)| (n.clone(), q.as_str().into())).collect();
        queries.extend(catalog.filters);
        pool.set_queries(queries);
        Cache {
            pool,
            collections: collections.into_iter().map(|c| (c.id, c)).collect(),
            meta: catalog.meta,
            settings: catalog.settings,
            sync,
            warning: None,
            dirty: Dirty::default(),
        }
    }

    pub fn collections(&self) -> impl Iterator<Item = &Collection> {
        self.collections.values()
    }

    pub fn sync_state(&self) -> &SyncState {
        &self.sync
    }

    pub fn warning(&self) -> Option<&Warning> {
        self.warning.as_ref()
    }

    pub fn catalog_store(&self) -> CatalogStore {
        let (plain, filters): (Queries, Queries) =
            (self.pool.queries().clone().into_iter()).partition(|(_, f)| f.is_plain());
        CatalogStore {
            meta: self.meta,
            entries: self.pool.entries(),
            settings: self.settings,
            queries: plain.into_iter().map(|(n, f)| (n, f.q)).collect(),
            filters,
        }
    }

    /// The account's settings as last synced.
    pub fn settings(&self) -> Settings {
        self.settings
    }

    /// The record to persist for a dirty id: a bookmark or a meta raindrop.
    pub fn record(&self, id: BookmarkId) -> Option<&Bookmark> {
        self.pool
            .get(id)
            .or_else(|| self.pool.metas().find(|m| m.id == id))
    }

    pub fn take_dirty(&mut self) -> Dirty {
        std::mem::take(&mut self.dirty)
    }

    /// Whether the start-up reconcile is due: never run, a day has passed, or a small account.
    pub fn reconcile_due(&self, now: &str) -> bool {
        match &self.sync.last_reconcile {
            None => true,
            Some(_) => self.pool.len() <= SMALL_ACCOUNT || self.reconcile_day(now),
        }
    }

    /// Whether the last reconcile was on another UTC day: the rule for an app left open (D97).
    pub fn reconcile_day(&self, now: &str) -> bool {
        self.sync
            .last_reconcile
            .as_ref()
            .is_none_or(|t| day(t) != day(now))
    }

    /// Whether a listed record is older than what the cache knows: a listing can lag behind a
    /// write (D91).
    fn stale(&self, rec: &Bookmark) -> bool {
        self.record(rec.id)
            .is_some_and(|cur| rec.last_update < cur.last_update)
            || self
                .sync
                .superseded
                .get(&rec.id)
                .is_some_and(|s| rec.last_update <= s.before)
    }

    /// Notes that copies of the bookmark up to `before` are old.
    fn supersede(&mut self, id: BookmarkId, before: String) {
        let at = self.sync.last_delta.clone().unwrap_or_default();
        self.touch_sync(|s| {
            s.superseded.insert(id, Superseded { before, at });
        });
    }

    fn upsert(&mut self, rec: Bookmark) {
        if self.sync.superseded.contains_key(&rec.id) {
            self.touch_sync(|s| {
                s.superseded.remove(&rec.id);
            });
        }
        if self.record(rec.id) != Some(&rec) {
            self.dirty.bookmarks.insert(rec.id);
            self.pool.upsert(rec);
        }
    }

    /// Takes in the newest bookmarks from a listing without a search, which shows a create at once,
    /// where a delta can miss it for minutes (D110).
    fn add_newest(&mut self, page: Page) {
        for rec in page.items {
            if !self.stale(&rec) {
                self.upsert(rec);
            }
        }
    }

    /// Removes a bookmark the server has in the trash as `rec`.
    fn trashed(&mut self, rec: &Bookmark) {
        self.remove(rec.id);
        self.supersede(rec.id, rec.last_update.clone());
    }

    fn remove(&mut self, id: BookmarkId) {
        if let Some(before) = self.record(id).map(|r| r.last_update.clone()) {
            self.supersede(id, before);
        }
        if self.pool.remove(id).is_some() {
            self.dirty.bookmarks.insert(id);
        }
    }

    fn set_collections(&mut self, v: Vec<Collection>) {
        let v: BTreeMap<_, _> = v.into_iter().map(|c| (c.id, c)).collect();
        if v != self.collections {
            self.collections = v;
            self.dirty.collections = true;
        }
    }

    fn known_collection(&self, c: CollectionId) -> bool {
        c <= 0 || self.collections.contains_key(&c)
    }

    /// The collection the meta raindrop lives in: the `wenmarks` collection with the lowest id.
    pub(crate) fn catalog_collection(&self) -> Option<CollectionId> {
        self.collections
            .values()
            .find(|c| c.title == CATALOG_COLLECTION)
            .map(|c| c.id)
    }

    /// The meta raindrop: the known one, else one in the `wenmarks` collection.
    fn meta_record(&self) -> Option<&Bookmark> {
        let col = self.catalog_collection();
        let metas = || self.pool.metas();
        self.meta
            .and_then(|id| metas().find(|m| m.id == id))
            .or_else(|| {
                metas()
                    .filter(|m| Some(m.collection) == col)
                    .min_by_key(|m| m.id)
            })
    }

    fn set_entries(&mut self, new: BTreeMap<TagPath, TagEntry>) {
        let old = self.pool.entries();
        if old == new {
            return;
        }
        for p in old.keys().filter(|p| !new.contains_key(*p)) {
            self.pool.set_entry(p, None);
        }
        for (p, e) in new {
            self.pool.set_entry(&p, Some(e));
        }
        self.dirty.catalog = true;
    }

    /// Takes the answer to a read of one record by its id.
    fn reread(
        &mut self,
        id: BookmarkId,
        answer: Result<Bookmark, BackendError>,
    ) -> Result<(), SyncError> {
        match answer {
            Ok(rec) if rec.collection != -99 => self.upsert(rec),
            Ok(rec) => self.trashed(&rec),
            Err(BackendError::Status { status: 404, .. }) => self.remove(id),
            Err(e @ (BackendError::RateLimited { .. } | BackendError::Unauthorized)) => {
                return Err(e.into());
            }
            // Not a clear "gone": kept.
            Err(_) => {}
        }
        Ok(())
    }

    /// Reads the catalog from the meta raindrop as last synced.
    fn refresh_catalog(&mut self) {
        match self.meta_record().map(|m| (m.id, catalog::parse(&m.note))) {
            Some((id, Ok(c))) => {
                self.set_entries(c.entries);
                if self.pool.set_queries(c.queries) {
                    self.dirty.catalog = true;
                }
                if self.settings != c.settings {
                    self.settings = c.settings;
                    self.dirty.catalog = true;
                }
                if self.meta != Some(id) {
                    self.meta = Some(id);
                    self.dirty.catalog = true;
                }
                self.warning = None;
            }
            Some((_, Err(e))) => {
                self.warning = Some(Warning::CatalogUnreadable { detail: detail(e) });
            }
            None if self.meta.is_some() => self.warning = Some(Warning::CatalogLost),
            None => {}
        }
    }

    fn touch_sync(&mut self, f: impl FnOnce(&mut SyncState)) {
        f(&mut self.sync);
        self.dirty.sync = true;
    }
}

// ------------------------------------------------------------------ dates

/// `YYYY-MM-DD` of an ISO time.
fn day(iso: &str) -> &str {
    iso.get(..10).unwrap_or(iso)
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub(crate) fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// ISO time (`2026-12-17T08:00:00.000Z`) of epoch milliseconds, as the host's clock gives them.
pub fn iso(ms: u64) -> String {
    let secs = (ms / 1000) as i64;
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    let s = secs.rem_euclid(86_400);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z",
        s / 3600,
        s / 60 % 60,
        s % 60,
        ms % 1000
    )
}

/// The day before `YYYY-MM-DD`: `lastUpdate:>` that day lists the whole day again (spec §7.2).
pub fn day_before(date: &str) -> String {
    let n =
        |r: std::ops::Range<usize>| date.get(r).and_then(|s| s.parse::<i64>().ok()).unwrap_or(1);
    let (y, m, d) = civil_from_days(days_from_civil(n(0..4), n(5..7), n(8..10)) - 1);
    format!("{y:04}-{m:02}-{d:02}")
}

/// The ISO time one hour before `t`.
fn hour_before(t: &str) -> String {
    let n = |r: std::ops::Range<usize>| t.get(r).and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
    let days = days_from_civil(n(0..4), n(5..7), n(8..10));
    let secs = days * 86_400 + (n(11..13) - 1) * 3600 + n(14..16) * 60 + n(17..19);
    iso(secs.max(0) as u64 * 1000)
}

// ------------------------------------------------------------------ jobs

/// The first pull, or the reconcile: collections, then every page. A cached bookmark no page listed
/// is asked for by id and dropped only when it is gone: a delete between two pages moves the later
/// ones up, so the listing can skip a live one (D85).
#[derive(Clone, Debug)]
pub struct FullPass {
    first: bool,
    started: String,
    step: usize,
    page: u32,
    roots: Vec<Collection>,
    seen: BTreeSet<BookmarkId>,
    /// Cached ids no page listed, still to ask for.
    unlisted: Vec<BookmarkId>,
    /// Bookmarks listed so far, and the total the server reports.
    pub loaded: usize,
    pub total: Option<u64>,
}

impl FullPass {
    pub fn first_pull(now: &str) -> Self {
        Self::new(true, now)
    }

    pub fn reconcile(now: &str) -> Self {
        Self::new(false, now)
    }

    /// Requests a full pass takes over `bookmarks` (two for collections, then the pages).
    pub fn calls(bookmarks: u64) -> u64 {
        2 + bookmarks / PER_PAGE as u64 + 1
    }

    /// How much is listed, in percent, once the server reported a total.
    pub fn percent(&self) -> Option<u8> {
        self.total
            .filter(|t| *t > 0)
            .map(|t| (self.loaded as u64 * 100 / t).min(100) as u8)
    }

    /// The first pull rather than a reconcile.
    pub fn is_first(&self) -> bool {
        self.first
    }

    fn new(first: bool, now: &str) -> Self {
        FullPass {
            first,
            started: now.into(),
            step: 0,
            page: 0,
            roots: Vec::new(),
            seen: BTreeSet::new(),
            unlisted: Vec::new(),
            loaded: 0,
            total: None,
        }
    }

    fn next(&self, b: &Backend) -> Option<Request> {
        let [roots, children] = b.collections();
        match self.step {
            0 => Some(roots),
            1 => Some(children),
            2 => Some(b.list_ids(self.page)),
            3 => self.unlisted.last().map(|id| b.get(*id)),
            _ => None,
        }
    }

    fn receive(&mut self, b: &Backend, cache: &mut Cache, r: &Response) -> Result<(), SyncError> {
        match self.step {
            0 => {
                self.roots = b.parse_collections(r)?;
                self.step = 1;
            }
            1 => {
                let mut all = std::mem::take(&mut self.roots);
                all.extend(b.parse_collections(r)?);
                cache.set_collections(all);
                self.step = 2;
            }
            2 => {
                let page = b.parse_page(r)?;
                self.total = page.count.or(self.total);
                self.loaded += page.items.len();
                let last = page.items.len() < PER_PAGE as usize;
                for rec in page.items {
                    self.seen.insert(rec.id);
                    if !cache.stale(&rec) {
                        cache.upsert(rec);
                    }
                }
                if !last {
                    self.page += 1;
                    return Ok(());
                }
                self.unlisted = cache
                    .pool
                    .records()
                    .map(|(_, b)| b.id)
                    .chain(cache.pool.metas().map(|m| m.id))
                    .filter(|id| !self.seen.contains(id))
                    .collect();
                self.step = 3;
                if self.unlisted.is_empty() {
                    self.finish(cache);
                }
            }
            _ => {
                let Some(&id) = self.unlisted.last() else {
                    return Ok(());
                };
                cache.reread(id, b.parse_item(r))?;
                self.unlisted.pop();
                if self.unlisted.is_empty() {
                    self.finish(cache);
                }
            }
        }
        Ok(())
    }

    fn finish(&mut self, cache: &mut Cache) {
        let (now, first) = (self.started.clone(), self.first);
        cache.touch_sync(|s| {
            if first {
                s.last_pull = Some(now.clone());
                s.last_delta = Some(now.clone());
            }
            s.last_reconcile = Some(now);
        });
        cache.refresh_catalog();
        self.step = 4;
    }
}

/// Changes since the last delta, over `0` then the trash `-99` (spec §7.2, §7.3). The search only
/// knows days, so after an import one day can hold the whole account: the listing has the latest
/// change first, and stops an hour before the last delta, as the search can lag (D122).
/// A bookmark in a collection the cache does not know refreshes the collections at the end.
#[derive(Clone, Debug)]
pub struct Delta {
    /// The meta raindrop, read by its id before the listings.
    meta: Option<BookmarkId>,
    started: String,
    since: String,
    /// Changes before this time were in the last delta.
    until: String,
    step: usize,
    page: u32,
    unknown_collection: bool,
    roots: Vec<Collection>,
}

impl Delta {
    /// `None` before the first pull.
    pub fn new(cache: &Cache, now: &str) -> Option<Self> {
        let last = cache.sync.last_delta.as_deref()?;
        Some(Delta {
            meta: None,
            started: now.into(),
            since: day_before(day(last)),
            until: hour_before(last),
            step: 0,
            page: 0,
            unknown_collection: false,
            roots: Vec::new(),
        })
    }

    /// The delta of a start: the cache may have missed the last session's writes, and a listing can
    /// lag behind them, so the catalog is read by id first (D120).
    pub fn at_start(cache: &Cache, now: &str) -> Option<Self> {
        Some(Delta {
            meta: cache.meta,
            ..Self::new(cache, now)?
        })
    }

    /// The `YYYY-MM-DD` the delta lists after.
    pub fn since(&self) -> &str {
        &self.since
    }

    fn next(&self, b: &Backend) -> Option<Request> {
        if let Some(id) = self.meta {
            return Some(b.get(id));
        }
        let [roots, children] = b.collections();
        match self.step {
            0 => Some(b.list_changed_since(0, &self.since, self.page)),
            1 => Some(b.list_changed_since(-99, &self.since, self.page)),
            2 => Some(roots),
            3 => Some(children),
            _ => None,
        }
    }

    fn done(&self) -> bool {
        self.step > 3
    }

    fn receive(&mut self, b: &Backend, cache: &mut Cache, r: &Response) -> Result<(), SyncError> {
        if let Some(id) = self.meta {
            cache.reread(id, b.parse_item(r))?;
            self.meta = None;
            return Ok(());
        }
        match self.step {
            0 | 1 => {
                let page = b.parse_page(r)?;
                // Only a page that is in order says that the later ones are older.
                let last = page.items.len() < PER_PAGE as usize
                    || page
                        .items
                        .last()
                        .is_some_and(|r| r.last_update < self.until)
                        && page
                            .items
                            .is_sorted_by(|a, b| a.last_update >= b.last_update);
                for rec in page.items {
                    if cache.stale(&rec) {
                        continue;
                    }
                    if self.step == 0 {
                        self.unknown_collection |= !cache.known_collection(rec.collection);
                        cache.upsert(rec);
                    } else if cache.record(rec.id).is_some() {
                        cache.trashed(&rec);
                    }
                }
                if !last {
                    self.page += 1;
                    return Ok(());
                }
                self.page = 0;
                self.step += 1;
                if self.step == 2 && !self.unknown_collection {
                    self.finish(cache);
                }
            }
            2 => {
                self.roots = b.parse_collections(r)?;
                self.step = 3;
            }
            _ => {
                let mut all = std::mem::take(&mut self.roots);
                all.extend(b.parse_collections(r)?);
                cache.set_collections(all);
                self.finish(cache);
            }
        }
        Ok(())
    }

    fn finish(&mut self, cache: &mut Cache) {
        let now = self.started.clone();
        cache.touch_sync(|s| {
            let yesterday = day_before(day(&now));
            s.superseded.retain(|_, x| day(&x.at) >= &*yesterday);
            s.last_delta = Some(now);
        });
        cache.refresh_catalog();
        self.step = 4;
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum CatStep {
    Start,
    /// Before anything is created: is there one the cache does not know (D110)?
    FindCollection,
    FindMeta,
    Read(BookmarkId),
    Write(BookmarkId, String),
    CreateCollection,
    CreateMeta,
}

/// A Tag catalog write: read-modify-write of the meta raindrop (2 requests, spec §4.1); the first
/// write, or a confirmed recreation, creates the `wenmarks` collection and the meta raindrop, unless
/// Raindrop already has them (D110).
#[derive(Clone, Debug)]
pub struct CatalogJob {
    changes: BTreeMap<TagPath, Option<TagEntry>>,
    setting: Option<Setting>,
    queries: BTreeMap<String, Option<SavedFilter>>,
    recreate: bool,
    step: CatStep,
    done: bool,
}

/// The stored `note` with this job's changes, keeping every other key (spec §4.1).
fn merged(
    base: &str,
    changes: &BTreeMap<TagPath, Option<TagEntry>>,
    setting: Option<Setting>,
    queries: &BTreeMap<String, Option<SavedFilter>>,
) -> Result<String, SyncError> {
    let note = catalog::merge(base, changes, setting, queries).map_err(unreadable)?;
    let len = catalog::note_len(&note);
    if len > CATALOG_LIMIT {
        return Err(Refusal::CatalogFull { len }.into());
    }
    Ok(note)
}

impl CatalogJob {
    fn change(
        changes: BTreeMap<TagPath, Option<TagEntry>>,
        setting: Option<Setting>,
        queries: BTreeMap<String, Option<SavedFilter>>,
    ) -> Self {
        CatalogJob {
            changes,
            setting,
            queries,
            recreate: false,
            step: CatStep::Start,
            done: false,
        }
    }

    /// Rebuilds a lost catalog from the cached copy. Run only after the owner confirms.
    pub fn recreate() -> Self {
        CatalogJob {
            changes: BTreeMap::new(),
            setting: None,
            queries: BTreeMap::new(),
            recreate: true,
            step: CatStep::Start,
            done: false,
        }
    }

    fn next(&mut self, b: &Backend, cache: &Cache) -> Result<Option<Request>, SyncError> {
        if self.done {
            return Ok(None);
        }
        if self.step == CatStep::Start {
            self.step = match (cache.meta_record(), cache.catalog_collection()) {
                _ if cache.warning == Some(Warning::CatalogLost) && !self.recreate => {
                    return Err(SyncError::CatalogLost);
                }
                (Some(m), _) if !self.recreate => CatStep::Read(m.id),
                _ => CatStep::FindCollection,
            };
        }
        Ok(Some(match &self.step {
            CatStep::Start => unreachable!(),
            CatStep::FindCollection => {
                let [roots, _] = b.collections();
                roots
            }
            CatStep::FindMeta => b.list_page(0),
            CatStep::Read(id) => b.catalog_read(*id),
            CatStep::Write(id, note) => b.catalog_write(*id, note),
            CatStep::CreateCollection => b.create_collection(CATALOG_COLLECTION),
            CatStep::CreateMeta => b.create(&NewBookmark {
                link: CATALOG_LINK.into(),
                title: CATALOG_TITLE.into(),
                note: merged(
                    &catalog::serialize(
                        &cache.pool.entries(),
                        &cache.settings,
                        cache.pool.queries(),
                    ),
                    &self.changes,
                    self.setting,
                    &self.queries,
                )?,
                collection: cache.catalog_collection().expect("created first"),
                ..NewBookmark::default()
            }),
        }))
    }

    /// The meta raindrop is in the trash or gone: goes on with the one another device made since,
    /// if the cache has it (D104).
    fn lost(&mut self, cache: &mut Cache, id: BookmarkId) -> Result<(), SyncError> {
        cache.remove(id);
        cache.refresh_catalog();
        if cache.warning == Some(Warning::CatalogLost) {
            return Err(SyncError::CatalogLost);
        }
        self.step = CatStep::Start;
        Ok(())
    }

    fn receive(&mut self, b: &Backend, cache: &mut Cache, r: &Response) -> Result<(), SyncError> {
        match self.step.clone() {
            CatStep::Start => unreachable!("next() runs first"),
            CatStep::Read(id) | CatStep::Write(id, _)
                if matches!(
                    b.parse_item(r),
                    Err(BackendError::Status { status: 404, .. })
                ) =>
            {
                return self.lost(cache, id);
            }
            CatStep::Read(id) => {
                let meta = b.parse_item(r)?;
                if meta.collection == -99 || meta.link != CATALOG_LINK {
                    return self.lost(cache, id);
                }
                let note = merged(&meta.note, &self.changes, self.setting, &self.queries)?;
                self.step = CatStep::Write(id, note);
            }
            CatStep::FindCollection => {
                let mut all = b.parse_collections(r)?;
                all.extend(
                    cache
                        .collections
                        .values()
                        .filter(|c| c.parent.is_some())
                        .cloned(),
                );
                cache.set_collections(all);
                self.step = CatStep::FindMeta;
            }
            CatStep::FindMeta => {
                cache.add_newest(b.parse_page(r)?);
                cache.refresh_catalog();
                self.step = match (cache.meta_record(), cache.catalog_collection()) {
                    (Some(_), _) if self.recreate => {
                        self.done = true;
                        return Ok(());
                    }
                    (Some(m), _) => CatStep::Read(m.id),
                    (_, Some(_)) => CatStep::CreateMeta,
                    (_, None) => CatStep::CreateCollection,
                };
            }
            CatStep::CreateCollection => {
                let c = b.parse_collection(r)?;
                let mut all: Vec<Collection> = cache.collections.values().cloned().collect();
                all.push(c);
                cache.set_collections(all);
                self.step = CatStep::CreateMeta;
            }
            CatStep::Write(..) | CatStep::CreateMeta => {
                let meta = b.parse_item(r)?;
                cache.meta = Some(meta.id);
                cache.dirty.catalog = true;
                cache.upsert(meta);
                cache.refresh_catalog();
                self.done = true;
            }
        }
        Ok(())
    }
}

/// A batch's count and time, shown first when over [`ESTIMATE_OVER`] requests (spec §7.6).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Estimate {
    pub requests: usize,
    /// Catalog requests among them.
    pub catalog: usize,
    /// Seconds at the rate limit (120 a minute; `/tags` 60), rounded up to 5.
    pub seconds: u64,
}

pub fn estimate(b: &Backend, calls: &[Call]) -> Estimate {
    let mut half_seconds = 0;
    for c in calls {
        half_seconds += match b.request(c) {
            Some(Ok(r)) if r.bucket() == Bucket::Tags => 2,
            _ => c.cost() as u64,
        };
    }
    let seconds = half_seconds.div_ceil(2).div_ceil(5) * 5;
    let catalog = calls.iter().filter(|c| matches!(c, Call::Catalog)).count() * 2;
    Estimate {
        requests: crate::backend::cost(calls),
        catalog,
        seconds,
    }
}

/// `tags`, planned from `base`, for a bookmark whose tags are now `cur`: only what the plan adds
/// and removes is carried onto them.
fn carry(base: &[String], tags: &[String], cur: &[String]) -> Vec<String> {
    let set = |v: &[String]| v.iter().cloned().collect::<BTreeSet<_>>();
    if set(cur) == set(base) {
        return tags.to_vec();
    }
    let mut v: Vec<String> = cur
        .iter()
        .filter(|t| tags.contains(t) || !base.contains(t))
        .cloned()
        .collect();
    for t in tags {
        if !base.contains(t) && !v.contains(t) {
            v.push(t.clone());
        }
    }
    v
}

/// A write batch (spec §7.5).
#[derive(Clone, Debug)]
pub struct Batch {
    pub op: Op,
    delta: Option<Delta>,
    planned: Option<(Edit, Vec<Call>)>,
    next: usize,
    catalog: Option<CatalogJob>,
    failed: Option<SyncError>,
    /// Tags each `Update` was planned to find, after the batch's bulk calls: only the difference
    /// is sent (D14, D112).
    bases: BTreeMap<BookmarkId, Vec<String>>,
    /// Bookmarks with a `Create` call's link when planned: a retry skips a create that landed.
    known: BTreeSet<BookmarkId>,
    /// A retry rechecks the calls left against the cache after its delta.
    recheck: bool,
    /// A retry with a create left lists the newest bookmarks before that recheck (D110).
    newest: bool,
    /// What an undo writes back, kept when planned (D46).
    record: Option<Record>,
    /// Bookmarks the server no longer has: their calls left the batch (D97).
    gone: BTreeSet<BookmarkId>,
    /// The current call as it may go out, once its bookmark was read by id: a DELETE of one outside
    /// the trash (D107), an `Update` with the tags to send (D112).
    ready: Option<Call>,
}

impl Batch {
    pub fn new(op: Op, cache: &Cache, now: &str) -> Self {
        Batch {
            op,
            delta: Delta::new(cache, now),
            planned: None,
            next: 0,
            catalog: None,
            failed: None,
            bases: BTreeMap::new(),
            known: BTreeSet::new(),
            recheck: false,
            newest: false,
            record: None,
            gone: BTreeSet::new(),
            ready: None,
        }
    }

    /// The bookmarks skipped since the last call, as the server no longer has them.
    pub fn take_gone(&mut self) -> BTreeSet<BookmarkId> {
        std::mem::take(&mut self.gone)
    }

    /// Takes a bookmark deleted for good elsewhere out of the cache, the calls left, the edit and
    /// the undo record, so the counts, the toast and an undo speak of the others only.
    fn skip(&mut self, cache: &mut Cache, id: BookmarkId) {
        cache.remove(id);
        self.gone.insert(id);
        if let Some(r) = &mut self.record {
            r.forget(id);
        }
        let Some((edit, calls)) = &mut self.planned else {
            return;
        };
        if let Some(i) = edit.tags.iter().position(|(t, _)| *t == id) {
            let (_, after) = edit.tags.remove(i);
            match (
                self.bases.get(&id).is_some_and(|b| b.is_empty()),
                after.is_empty(),
            ) {
                (true, false) => edit.from_inbox = edit.from_inbox.saturating_sub(1),
                (false, true) => edit.to_inbox = edit.to_inbox.saturating_sub(1),
                _ => {}
            }
        }
        edit.deleted.retain(|d| *d != id);
        edit.fields.take_if(|f| f.id == id);
        let left = calls.split_off(self.next.min(calls.len()));
        calls.extend(left.into_iter().filter(|c| c.single() != Some(id)));
    }

    /// The undo record, once planned; `None` for what cannot be undone.
    pub fn record(&self) -> Option<&Record> {
        self.record.as_ref()
    }

    /// The calls, once planned after the delta.
    pub fn calls(&self) -> &[Call] {
        self.planned
            .as_ref()
            .map(|(_, c)| c.as_slice())
            .unwrap_or(&[])
    }

    pub fn edit(&self) -> Option<&Edit> {
        self.planned.as_ref().map(|(e, _)| e)
    }

    /// Calls the server confirmed.
    pub fn done(&self) -> usize {
        self.next
    }

    /// Calls not yet confirmed: what is left after a failure.
    pub fn remaining(&self) -> &[Call] {
        &self.calls()[self.next.min(self.calls().len())..]
    }

    /// Bookmarks the batch touches, for the counts a person reads (page 42, D24): a bulk call
    /// counts each of its ids, a bookmark in several calls counts once, and a batch of catalog
    /// writes only counts its calls.
    pub fn bookmarks(&self) -> usize {
        self.bookmarks_from(0)
    }

    /// Bookmarks with a call not yet confirmed: what a failure leaves.
    pub fn bookmarks_left(&self) -> usize {
        self.bookmarks_from(self.next)
    }

    fn bookmarks_from(&self, from: usize) -> usize {
        let touched = |calls: &[Call]| {
            let mut ids = BTreeSet::new();
            let mut creates = 0;
            for c in calls {
                match c {
                    Call::AppendTag { ids: v, .. }
                    | Call::RenameTag { ids: v, .. }
                    | Call::DeleteTags { ids: v, .. } => ids.extend(v.iter().copied()),
                    Call::Update { id, .. } | Call::Delete { id } | Call::Edit { id, .. } => {
                        ids.insert(*id);
                    }
                    Call::Create { .. } => creates += 1,
                    Call::Catalog => {}
                }
            }
            ids.len() + creates
        };
        let calls = self.calls();
        let rest = &calls[from.min(calls.len())..];
        if touched(calls) == 0 {
            rest.len()
        } else {
            touched(rest)
        }
    }

    pub fn failed(&self) -> Option<&SyncError> {
        self.failed.as_ref()
    }

    /// Clears a failure. A delta runs first, since the failed call may have reached the server
    /// with only its response lost and other batches may have run since; then each call left is
    /// rechecked against the cache ([`Batch::recheck`]).
    pub fn retry(&mut self, cache: &Cache, now: &str) {
        self.failed = None;
        self.catalog = None;
        self.delta = Delta::new(cache, now);
        self.recheck = true;
        self.newest = self
            .remaining()
            .iter()
            .any(|c| matches!(c, Call::Create { .. }));
        self.ready = None;
    }

    /// Forgets what was read for the write that goes next, as time has passed since (D113).
    fn reread(&mut self) {
        self.ready = None;
        if let Some(job) = &mut self.catalog {
            job.step = CatStep::Start;
        }
    }

    /// The calls left after a retry's delta: a delete whose bookmark left the pool (already in the
    /// trash), a create whose link gained a bookmark,
    /// and an edit already in place are dropped. An update reads its bookmark by id anyway.
    fn recheck(&mut self, cache: &Cache) {
        let Some((_, calls)) = self.planned.as_mut() else {
            return;
        };
        let pool = &cache.pool;
        let left = calls.split_off(self.next.min(calls.len()));
        for call in left {
            let keep = match call {
                Call::Delete { id } => pool.get(id).map(|_| Call::Delete { id }),
                Call::Create { bookmark } => {
                    let key = normalize_url(&bookmark.link);
                    let landed = pool.records().any(|(ix, b)| {
                        pool.alive().contains(ix)
                            && !self.known.contains(&b.id)
                            && normalize_url(&b.link) == key
                    });
                    (!landed).then_some(Call::Create { bookmark })
                }
                Call::Update { id, tags } => pool.get(id).map(|_| Call::Update { id, tags }),
                Call::Edit {
                    id,
                    title,
                    link,
                    note,
                } => pool.get(id).and_then(|cur| {
                    let set =
                        |new: &Option<String>, cur: &String| new.as_ref().is_none_or(|n| n == cur);
                    let done =
                        set(&title, &cur.title) && set(&link, &cur.link) && set(&note, &cur.note);
                    (!done).then_some(Call::Edit {
                        id,
                        title,
                        link,
                        note,
                    })
                }),
                other => Some(other),
            };
            calls.extend(keep);
        }
    }

    /// The call for a bookmark just read by id: an `Update` changes its tags as they are now, and
    /// the undo record follows, so an undo keeps what another device set.
    fn fit(&mut self, call: &Call, cur: &[String]) -> Call {
        let Call::Update { id, tags } = call else {
            return call.clone();
        };
        let base = self.bases.get(id).map_or(&[][..], Vec::as_slice);
        let want = carry(base, tags, cur);
        if let Some(r) = &mut self.record
            && let Some((_, before, after)) = r.tags.iter_mut().find(|(t, ..)| t == id)
        {
            // Back from `want`, not from `cur`: a request with a lost response may have landed.
            *before = carry(tags, before, &want);
            *after = want.clone();
        }
        Call::Update {
            id: *id,
            tags: want,
        }
    }

    fn fail<T>(&mut self, e: SyncError) -> Result<T, SyncError> {
        if e.retry_at().is_none() {
            self.failed = Some(e.clone());
        }
        Err(e)
    }

    fn next(&mut self, b: &Backend, cache: &Cache) -> Result<Option<Request>, SyncError> {
        if let Some(e) = &self.failed {
            return Err(e.clone());
        }
        if let Some(d) = self.delta.as_ref().filter(|d| !d.done()) {
            return Ok(d.next(b));
        }
        if self.newest {
            return Ok(Some(b.list_page(0)));
        }
        if self.planned.is_none() {
            let edit = match plan(&cache.pool, &self.op) {
                Ok(e) => e,
                Err(r) => return self.fail(r.into()),
            };
            let calls = plan_calls(b.caps(), &cache.pool, &self.op, &edit);
            self.record = Record::capture(&cache.pool, &self.op, &edit);
            for c in &calls {
                match c {
                    Call::Update { id, .. } => {
                        let tags = cache.pool.get(*id).map(|r| r.tags.clone());
                        let base = calls
                            .iter()
                            .filter(|c| c.bulk_ids().contains(id))
                            .fold(tags.unwrap_or_default(), |t, c| c.effect(&t));
                        self.bases.insert(*id, base);
                    }
                    Call::Create { bookmark } => {
                        let key = normalize_url(&bookmark.link);
                        self.known.extend(
                            cache
                                .pool
                                .records()
                                .filter(|(ix, r)| {
                                    cache.pool.alive().contains(*ix)
                                        && normalize_url(&r.link) == key
                                })
                                .map(|(_, r)| r.id),
                        );
                    }
                    _ => {}
                }
            }
            self.planned = Some((edit, calls));
        }
        if self.recheck {
            self.recheck = false;
            self.recheck(cache);
        }
        let Some(call) = self.calls().get(self.next).cloned() else {
            return Ok(None);
        };
        if let Call::Catalog = call {
            let changes = self.edit().map(|e| e.entries.clone()).unwrap_or_default();
            let setting = self.edit().and_then(|e| e.setting);
            let queries = self.edit().map(|e| e.queries.clone()).unwrap_or_default();
            let job = self
                .catalog
                .get_or_insert_with(|| CatalogJob::change(changes, setting, queries));
            return match job.next(b, cache) {
                Ok(r) => Ok(r),
                Err(e) => self.fail(e),
            };
        }
        // The delta may be minutes behind, a DELETE of a bookmark in the trash removes it for good,
        // and an `Update` replaces every tag: the bookmark is read by id first (D107, D112).
        if let Call::Delete { id } | Call::Update { id, .. } = call
            && self.ready.is_none()
        {
            return Ok(Some(b.get(id)));
        }
        match b.request(self.ready.as_ref().unwrap_or(&call)) {
            Some(Ok(r)) => Ok(Some(r)),
            _ => unreachable!("plan_calls only plans supported calls"),
        }
    }

    fn receive(&mut self, b: &Backend, cache: &mut Cache, r: &Response) -> Result<(), SyncError> {
        if let Some(d) = self.delta.as_mut().filter(|d| !d.done()) {
            return d.receive(b, cache, r).or_else(|e| self.fail(e));
        }
        if self.newest {
            return match b.parse_page(r) {
                Ok(page) => {
                    cache.add_newest(page);
                    self.newest = false;
                    Ok(())
                }
                Err(e) => self.fail(e.into()),
            };
        }
        let call = self.calls()[self.next].clone();
        let result = match &call {
            Call::Catalog => {
                let job = self.catalog.as_mut().expect("next() made the catalog job");
                job.receive(b, cache, r).map(|()| job.done)
            }
            Call::Delete { id } | Call::Update { id, .. } if self.ready.is_none() => {
                match b.parse_item(r) {
                    Ok(rec) if rec.collection == -99 => {
                        cache.trashed(&rec);
                        if matches!(call, Call::Update { .. }) {
                            self.skip(cache, *id);
                            return Ok(());
                        }
                        Ok(true)
                    }
                    Ok(rec) => {
                        let ready = self.fit(&call, &rec.tags);
                        let placed =
                            matches!(&ready, Call::Update { tags, .. } if *tags == rec.tags);
                        cache.upsert(rec);
                        self.ready = Some(ready);
                        Ok(placed)
                    }
                    Err(e) => Err(e.into()),
                }
            }
            Call::Update { .. } | Call::Edit { .. } | Call::Create { .. } => b
                .parse_item(r)
                .map(|rec| cache.upsert(rec))
                .map(|()| true)
                .map_err(Into::into),
            Call::Delete { id } => b
                .parse_ok(r)
                .map(|_| cache.remove(*id))
                .map(|()| true)
                .map_err(Into::into),
            Call::AppendTag { ids, .. }
            | Call::RenameTag { ids, .. }
            | Call::DeleteTags { ids, .. } => b.parse_ok(r).map_err(Into::into).map(|_| {
                for id in ids {
                    if let Some(mut rec) = cache.pool.get(*id).cloned() {
                        rec.tags = call.effect(&rec.tags);
                        let before = rec.last_update.clone();
                        cache.upsert(rec);
                        cache.supersede(*id, before);
                    }
                }
                true
            }),
        };
        match result {
            Ok(true) => {
                self.next += 1;
                self.catalog = None;
                self.ready = None;
                Ok(())
            }
            Ok(false) => Ok(()),
            Err(SyncError::Backend {
                error: BackendError::Status { status: 404, .. },
            }) if call.single().is_some() => {
                self.skip(cache, call.single().expect("checked"));
                Ok(())
            }
            Err(e) => self.fail(e),
        }
    }
}

/// A job the host runs one request at a time.
#[derive(Clone, Debug)]
pub enum Job {
    FullPass(FullPass),
    Delta(Delta),
    Batch(Box<Batch>),
    Catalog(CatalogJob),
}

impl Job {
    /// The next request, or `None` when the job is finished. Asking again before
    /// [`Job::receive`] gives the same request.
    pub fn next(&mut self, b: &Backend, cache: &Cache) -> Result<Option<Request>, SyncError> {
        match self {
            Job::FullPass(j) => Ok(j.next(b)),
            Job::Delta(j) => Ok(j.next(b)),
            Job::Batch(j) => j.next(b, cache),
            Job::Catalog(j) => j.next(b, cache),
        }
    }

    /// Applies a response. On a 429 ([`SyncError::retry_at`]) the job does not advance; call
    /// [`Job::reread`] before it goes on.
    pub fn receive(
        &mut self,
        b: &Backend,
        cache: &mut Cache,
        r: &Response,
    ) -> Result<(), SyncError> {
        match self {
            Job::FullPass(j) => j.receive(b, cache, r),
            Job::Delta(j) => j.receive(b, cache, r),
            Job::Batch(j) => j.receive(b, cache, r),
            Job::Catalog(j) => j.receive(b, cache, r),
        }
    }

    /// The next request did not go out at once: a write reads its bookmark or the Tag catalog again
    /// first, since another device may have changed it meanwhile (D113).
    pub fn reread(&mut self) {
        match self {
            Job::Batch(j) => j.reread(),
            Job::Catalog(j) => j.step = CatStep::Start,
            Job::FullPass(_) | Job::Delta(_) => {}
        }
    }

    /// Writes go before background reads (spec §7.4).
    pub fn is_write(&self) -> bool {
        matches!(self, Job::Batch(_) | Job::Catalog(_))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fake::Server;
    use crate::pool::tests::p;

    const B: Backend = Backend::Raindrop;
    const DAY: i64 = 86_400;

    #[test]
    fn full_pass_calls() {
        assert_eq!(FullPass::calls(2146), 45, "the design's settings example");
        assert_eq!(FullPass::calls(0), 3);
        assert_eq!(
            FullPass::calls(50),
            4,
            "a full last page needs one more, empty"
        );
    }

    /// Runs a job to the end against the fake server; 429s are retried. Returns requests sent.
    fn run(job: &mut Job, cache: &mut Cache, srv: &mut Server) -> Result<usize, SyncError> {
        run_then(job, cache, srv, usize::MAX, |_| {})
    }

    /// `run`, with `then` on the server after the answer to its `at`th request.
    fn run_then(
        job: &mut Job,
        cache: &mut Cache,
        srv: &mut Server,
        at: usize,
        then: impl Fn(&mut Server),
    ) -> Result<usize, SyncError> {
        let mut n = 0;
        loop {
            let Some(req) = job.next(&B, cache)? else {
                return Ok(n);
            };
            assert_eq!(job.next(&B, cache)?, Some(req.clone()), "next() is stable");
            let resp = srv.handle(&req);
            n += 1;
            assert!(n < 5_000);
            if n == at {
                then(srv);
            }
            if let Err(e) = job.receive(&B, cache, &resp) {
                if e.retry_at().is_none() {
                    return Err(e);
                }
                job.reread();
            }
        }
    }

    /// The pool holds exactly the server's bookmarks outside the trash, with the same tags.
    fn same(cache: &Cache, srv: &Server) {
        let want: BTreeMap<BookmarkId, BTreeSet<String>> = srv
            .items
            .iter()
            .filter(|(_, it)| it.collection != -99 && it.link != CATALOG_LINK)
            .map(|(id, it)| (*id, it.tags.iter().cloned().collect()))
            .collect();
        let got: BTreeMap<BookmarkId, BTreeSet<String>> = cache
            .pool
            .records()
            .map(|(_, b)| (b.id, b.tags.iter().cloned().collect()))
            .collect();
        assert_eq!(got, want);
        cache.pool.verify().unwrap();
    }

    fn note(entries: &[(&str, Option<&str>)]) -> String {
        catalog::serialize(
            &entries
                .iter()
                .map(|(t, d)| {
                    (
                        p(t),
                        TagEntry {
                            description: d.map(str::to_string),
                        },
                    )
                })
                .collect(),
            &Default::default(),
            &Default::default(),
        )
    }

    /// A server with `n` bookmarks and a catalog holding `life/travel`, pulled 3 days later.
    fn pulled(n: usize) -> (Server, Cache, BookmarkId) {
        let mut srv = Server::new();
        for i in 0..n {
            srv.add(&[["/dev/rust", "/dev/web", "/read"][i % 3]], -1);
        }
        let col = srv.add_collection(CATALOG_COLLECTION);
        let meta = srv.add(&[], col);
        srv.edit(meta, |it| {
            it.link = CATALOG_LINK.into();
            it.note = note(&[("/life/travel", None)]);
        });
        srv.tick(3 * DAY);
        let mut cache = Cache::default();
        let mut job = Job::FullPass(FullPass::first_pull(&srv.now()));
        run(&mut job, &mut cache, &mut srv).unwrap();
        (srv, cache, meta)
    }

    fn batch(op: Op, cache: &mut Cache, srv: &mut Server) -> (Result<usize, SyncError>, Batch) {
        let mut job = Job::Batch(Box::new(Batch::new(op, cache, &srv.now())));
        let r = run(&mut job, cache, srv);
        let Job::Batch(b) = job else { unreachable!() };
        (r, *b)
    }

    #[test]
    fn dates() {
        assert_eq!(day_before("2026-12-17"), "2026-12-16");
        assert_eq!(day_before("2027-01-01"), "2026-12-31");
        assert_eq!(day_before("2028-03-01"), "2028-02-29");
        assert_eq!(day("2026-12-17T08:00:00.000Z"), "2026-12-17");
    }

    #[test]
    fn first_pull() {
        let (srv, mut cache, meta) = pulled(120);
        // Collections (2), then 121 records over 3 pages; the catalog comes from its record.
        assert_eq!(srv.log.len(), 5);
        assert_eq!(
            cache.pool.len(),
            120,
            "the meta raindrop stays out of the pool"
        );
        same(&cache, &srv);
        assert!(
            cache.pool.find(&p("/life/travel")).is_some(),
            "empty tag from the catalog"
        );
        assert_eq!(cache.catalog_store().meta, Some(meta));
        let s = cache.sync_state().clone();
        assert_eq!(s.last_pull.as_deref(), Some(srv.now().as_str()));
        assert_eq!(
            (s.last_delta, s.last_reconcile),
            (s.last_pull.clone(), s.last_pull)
        );
        let d = cache.take_dirty();
        assert_eq!(
            (d.bookmarks.len(), d.collections, d.catalog, d.sync),
            (121, true, true, true)
        );
        assert_eq!(cache.take_dirty(), Dirty::default());
        assert!(
            cache.record(meta).is_some(),
            "the meta record is persisted too"
        );
    }

    #[test]
    fn delta_and_reconcile() {
        let (mut srv, mut cache, meta) = pulled(60);
        let ids: Vec<BookmarkId> = srv.items.keys().copied().collect();
        srv.tick(DAY);
        srv.edit(ids[0], |it| it.tags = vec!["moved".into()]);
        srv.edit(ids[1], |it| it.collection = -99);
        srv.edit(meta, |it| {
            it.note = note(&[("/life/travel", None), ("/x/empty", None)])
        });
        let mut job = Job::Delta(Delta::new(&cache, &srv.now()).unwrap());
        let Job::Delta(d) = &job else { unreachable!() };
        assert_eq!(
            d.since(),
            "2026-12-19",
            "the last delta's day is read again"
        );
        let before = srv.log.len();
        run(&mut job, &mut cache, &mut srv).unwrap();
        assert_eq!(srv.log.len() - before, 2, "one page over 0, one over -99");
        same(&cache, &srv);
        assert!(
            cache.pool.find(&p("/x/empty")).is_some(),
            "another device's catalog change"
        );

        // A collection the cache does not know: the delta refreshes collections.
        let c = srv.add_collection("new");
        srv.add(&["/n"], c);
        let mut job = Job::Delta(Delta::new(&cache, &srv.now()).unwrap());
        let before = srv.log.len();
        run(&mut job, &mut cache, &mut srv).unwrap();
        assert_eq!(srv.log.len() - before, 4);
        assert!(cache.collections().any(|x| x.id == c));

        // Deleted for good: only the reconcile finds it.
        srv.items.remove(&ids[2]);
        run(
            &mut Job::Delta(Delta::new(&cache, &srv.now()).unwrap()),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        assert!(cache.pool.get(ids[2]).is_some());
        run(
            &mut Job::FullPass(FullPass::reconcile(&srv.now())),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        same(&cache, &srv);
        assert!(cache.reconcile_due("2026-12-22T00:00:00Z") && cache.pool.len() <= SMALL_ACCOUNT);
    }

    /// D122: after an import the search lists the whole account, but a delta reads only the changes.
    #[test]
    fn a_delta_after_an_import_is_short() {
        let mut srv = Server::new();
        srv.tick(DAY / 2);
        for _ in 0..500 {
            srv.add(&["/a"], -1);
        }
        let ids: Vec<BookmarkId> = srv.items.keys().copied().collect();
        for id in &ids[..120] {
            srv.edit(*id, |it| it.collection = -99);
        }
        srv.tick(2 * 3600);
        let mut cache = Cache::default();
        let mut pull = Job::FullPass(FullPass::first_pull(&srv.now()));
        run(&mut pull, &mut cache, &mut srv).unwrap();
        for id in &ids[200..260] {
            srv.edit(*id, |it| it.tags = vec!["/b".into()]);
        }
        srv.edit(ids[300], |it| it.collection = -99);
        let mut job = Job::Delta(Delta::new(&cache, &srv.now()).unwrap());
        assert_eq!(run(&mut job, &mut cache, &mut srv), Ok(2 + 1));
        same(&cache, &srv);

        // An hour is read again, since the search can be behind.
        srv.tick(3 * 3600);
        srv.edit(ids[400], |it| it.tags = vec!["late".into()]);
        srv.tick(50 * 60);
        cache.touch_sync(|s| s.last_delta = Some(srv.now()));
        let mut job = Job::Delta(Delta::new(&cache, &srv.now()).unwrap());
        run(&mut job, &mut cache, &mut srv).unwrap();
        same(&cache, &srv);

        // A listing in another order is read to its end.
        srv.edit(ids[210], |it| it.tags = vec!["c".into()]);
        let mut job = Job::Delta(Delta::new(&cache, &srv.now()).unwrap());
        let mut sent = 0;
        while let Some(mut req) = job.next(&B, &cache).unwrap() {
            req.query.retain(|(k, _)| k != "sort");
            sent += 1;
            job.receive(&B, &mut cache, &srv.handle(&req)).unwrap();
        }
        assert!(sent > 8, "{sent}");
        same(&cache, &srv);
        assert_eq!(
            hour_before("2027-01-01T00:30:05.000Z"),
            "2026-12-31T23:30:05.000Z"
        );
    }

    /// D120: the listing leaves out a change the catalog already has.
    #[test]
    fn the_delta_of_a_start_reads_the_catalog_by_id() {
        let (mut srv, mut cache, meta) = pulled(3);
        srv.tick(DAY);
        srv.edit(meta, |it| it.note = note(&[("/x/empty", None)]));
        let mut job = Job::Delta(Delta::at_start(&cache, &srv.now()).unwrap());
        let mut paths = Vec::new();
        while let Some(req) = job.next(&B, &cache).unwrap() {
            let mut resp = srv.handle(&req);
            if !paths.is_empty() {
                resp.body = r#"{"result":true,"items":[],"count":0}"#.into();
            }
            paths.push(req.path.clone());
            job.receive(&B, &mut cache, &resp).unwrap();
        }
        assert_eq!(
            paths,
            [
                format!("/raindrop/{meta}"),
                "/raindrops/0".into(),
                "/raindrops/-99".into()
            ]
        );
        assert!(cache.pool.find(&p("/x/empty")).is_some());
        assert!(cache.pool.find(&p("/life/travel")).is_none());
    }

    /// D85: a delete between two pages shifts the listing, so one live bookmark is never listed.
    #[test]
    fn reconcile_keeps_a_bookmark_the_listing_skipped() {
        let (mut srv, mut cache, _) = pulled(1_200);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        srv.items.remove(&ids[5]);
        let mut job = Job::FullPass(FullPass::reconcile(&srv.now()));
        let mut sent = 0;
        while let Some(req) = job.next(&B, &cache).unwrap() {
            // Collections (2) and two pages in: the newest bookmark, already listed, is trashed.
            if sent == 4 {
                srv.edit(ids[0], |it| it.collection = -99);
            }
            let resp = srv.handle(&req);
            sent += 1;
            job.receive(&B, &mut cache, &resp).unwrap();
        }
        assert_eq!(sent, 2 + 24 + 2, "one more request per unlisted id");
        assert!(cache.pool.get(ids[5]).is_none(), "deleted for good");
        run(
            &mut Job::Delta(Delta::new(&cache, &srv.now()).unwrap()),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        same(&cache, &srv);
    }

    /// D85: an answer that is not a clear "gone" keeps the bookmark.
    #[test]
    fn reconcile_keeps_a_bookmark_it_cannot_ask_for() {
        let (mut srv, mut cache, _) = pulled(3);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        srv.items.remove(&ids[0]);
        srv.items.remove(&ids[1]);
        let at = srv.log.len();
        srv.fail_at.insert(at + 3, 500);
        run(
            &mut Job::FullPass(FullPass::reconcile(&srv.now())),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        assert!(cache.pool.get(ids[1]).is_some(), "500: not known, kept");
        assert!(cache.pool.get(ids[0]).is_none(), "404: gone");
    }

    /// D91: a listing older than the cache never overwrites it.
    #[test]
    fn delta_ignores_older_records() {
        let (mut srv, mut cache, _) = pulled(3);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        srv.edit(ids[0], |it| it.tags = vec!["/one".into()]);
        srv.edit(ids[1], |it| it.tags = vec!["/dev/web".into()]);
        srv.edit(ids[2], |it| it.collection = -99);
        let list = |srv: &mut Server, c| srv.handle(&B.list_changed_since(c, "2026-12-01", 0));
        let (old, trash) = (list(&mut srv, 0), list(&mut srv, -99));
        srv.edit(ids[2], |it| it.collection = -1);
        let delta = |cache: &mut Cache, a: &Response, b: &Response| {
            let mut job = Job::Delta(Delta::new(cache, "2026-12-20T00:00:00.000Z").unwrap());
            for r in [a, b] {
                job.next(&B, cache).unwrap().unwrap();
                job.receive(&B, cache, r).unwrap();
            }
        };
        let fresh = list(&mut srv, 0);
        let none = list(&mut srv, -98);
        delta(&mut cache, &fresh, &none);
        same(&cache, &srv);

        // Our own update, then a bulk rename, which leaves the cached `lastUpdate` as it was.
        batch(
            Op::MoveTag {
                ids: vec![ids[0]],
                from: Some(p("/one")),
                to: p("/two"),
            },
            &mut cache,
            &mut srv,
        )
        .0
        .unwrap();
        batch(
            Op::Rename {
                tag: p("/dev/web"),
                name: "www".into(),
            },
            &mut cache,
            &mut srv,
        )
        .0
        .unwrap();
        same(&cache, &srv);
        delta(&mut cache, &old, &trash);
        same(&cache, &srv);

        // A newer one still applies.
        srv.edit(ids[1], |it| it.tags = vec!["new".into()]);
        let fresh = list(&mut srv, 0);
        delta(&mut cache, &fresh, &none);
        same(&cache, &srv);
    }

    #[test]
    fn rename_batch_and_case_variants() {
        let mut srv = Server::new();
        let a = srv.add(&["/dev/rust", "/dev/rust/wasm"], -1);
        let b = srv.add(&["/dev/rust"], -1);
        let mut cache = Cache::default();
        run(
            &mut Job::FullPass(FullPass::first_pull(&srv.now())),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        let (r, bt) = batch(
            Op::Rename {
                tag: p("/dev/rust"),
                name: "rs".into(),
            },
            &mut cache,
            &mut srv,
        );
        assert_eq!(r.unwrap(), 2 + 2, "delta (2), then one rename per string");
        assert_eq!(bt.remaining(), []);
        same(&cache, &srv);
        assert_eq!(srv.tags(a), ["/dev/rs", "/dev/rs/wasm"]);

        let c = srv.add(&["/Dev/RS"], -1);
        let (r, _) = batch(
            Op::Rename {
                tag: p("/dev/rs"),
                name: "go".into(),
            },
            &mut cache,
            &mut srv,
        );
        r.unwrap();
        same(&cache, &srv);
        assert_eq!(
            srv.tags(c),
            ["/Dev/RS"],
            "the case variant elsewhere is untouched"
        );
        assert_eq!(srv.tags(b), ["/dev/go"]);
    }

    #[test]
    fn failure_stops_and_retry_finishes() {
        let (mut srv, mut cache, _) = pulled(3);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        let op = Op::MoveTag {
            ids: ids.clone(),
            from: None,
            to: p("/q"),
        };
        // delta (2), read and update, read, then the second update fails; a 429 is only a wait, with
        // another read after it.
        let at = srv.log.len();
        srv.fail_at.insert(at + 3, 429);
        srv.fail_at.insert(at + 7, 500);
        let mut job = Job::Batch(Box::new(Batch::new(op, &cache, &srv.now())));
        let e = run(&mut job, &mut cache, &mut srv).unwrap_err();
        assert!(matches!(
            e,
            SyncError::Backend {
                error: BackendError::Status { status: 500, .. }
            }
        ));
        let Job::Batch(bt) = &job else { unreachable!() };
        assert_eq!((bt.done(), bt.remaining().len()), (1, 2));
        assert_eq!(bt.failed(), Some(&e));
        let moved: Vec<bool> = ids
            .iter()
            .map(|id| {
                cache
                    .pool
                    .get(*id)
                    .unwrap()
                    .tags
                    .contains(&"/q".to_string())
            })
            .collect();
        assert_eq!(
            moved.iter().filter(|m| **m).count(),
            1,
            "only the confirmed write applied"
        );
        same(&cache, &srv);
        assert_eq!(
            job.next(&B, &cache),
            Err(e),
            "a failed batch waits for a retry"
        );
        let Job::Batch(bt) = &mut job else {
            unreachable!()
        };
        bt.retry(&cache, &srv.now());
        run(&mut job, &mut cache, &mut srv).unwrap();
        same(&cache, &srv);
        assert!(
            ids.iter()
                .all(|id| srv.tags(*id).contains(&"/q".to_string()))
        );
    }

    /// Runs `op` with the call at `call` (0-based, after the delta's 2 requests) served but its
    /// response lost, then retries; returns the requests the retry sent.
    fn lost_then_retry(
        op: Op,
        call: usize,
        between: impl FnOnce(&mut Server),
        cache: &mut Cache,
        srv: &mut Server,
    ) -> Vec<Request> {
        srv.lost_at.insert(srv.log.len() + 2 + call);
        let mut job = Job::Batch(Box::new(Batch::new(op, cache, &srv.now())));
        assert!(run(&mut job, cache, srv).is_err());
        between(srv);
        srv.tick(60);
        let Job::Batch(bt) = &mut job else {
            unreachable!()
        };
        bt.retry(cache, &srv.now());
        let at = srv.log.len();
        run(&mut job, cache, srv).unwrap();
        same(cache, srv);
        srv.log[at..].to_vec()
    }

    #[test]
    fn retry_never_deletes_from_the_trash() {
        let (mut srv, mut cache, _) = pulled(2);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        let op = Op::DeleteBookmarks { ids: ids.clone() };
        // The catalog's read and write and the read by id go first; the first DELETE is lost.
        let sent = lost_then_retry(op, 3, |_| {}, &mut cache, &mut srv);
        let deletes = sent
            .iter()
            .filter(|r| r.method == crate::backend::Method::Delete)
            .count();
        assert_eq!(deletes, 1, "the landed delete is not resent");
        for id in &ids {
            assert_eq!(
                srv.items[id].collection, -99,
                "both in the trash, none gone"
            );
        }
    }

    /// Deletes both bookmarks with the first DELETE's answer lost and every listing from then on
    /// as it was before it (D107).
    #[test]
    fn a_lagging_listing_never_deletes_from_the_trash() {
        let (mut srv, mut cache, _) = pulled(2);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        srv.lag();
        // After the delta (2), the catalog (2) and the read by id.
        srv.lost_at.insert(srv.log.len() + 5);
        let op = Op::DeleteBookmarks { ids: ids.clone() };
        let mut job = Job::Batch(Box::new(Batch::new(op, &cache, &srv.now())));
        assert!(run(&mut job, &mut cache, &mut srv).is_err());
        assert_eq!(srv.items[&ids[0]].collection, -99, "the delete landed");
        // The read by id fails too: the batch stops again and sends no DELETE.
        let retry = |job: &mut Job, cache: &Cache, now: &str| {
            let Job::Batch(bt) = job else { unreachable!() };
            bt.retry(cache, now);
        };
        retry(&mut job, &cache, &srv.now());
        srv.fail_at.insert(srv.log.len() + 2, 500);
        assert!(run(&mut job, &mut cache, &mut srv).is_err());
        retry(&mut job, &cache, &srv.now());
        run(&mut job, &mut cache, &mut srv).unwrap();
        for id in &ids {
            assert_eq!(srv.items[id].collection, -99, "in the trash, not gone");
        }
        same(&cache, &srv);
    }

    /// Another device's delete that the listing does not show yet (D107).
    #[test]
    fn a_delete_leaves_what_is_already_in_the_trash() {
        let (mut srv, mut cache, _) = pulled(1);
        let id = cache.pool.records().next().unwrap().1.id;
        srv.lag();
        srv.edit(id, |it| it.collection = -99);
        let op = Op::DeleteBookmarks { ids: vec![id] };
        let mut job = Job::Batch(Box::new(Batch::new(op, &cache, &srv.now())));
        run(&mut job, &mut cache, &mut srv).unwrap();
        assert_eq!(srv.items[&id].collection, -99, "in the trash, not gone");
        same(&cache, &srv);
    }

    /// Also while the search does not show the create yet (D110).
    #[test]
    fn retry_never_creates_twice() {
        for lag in [false, true] {
            let (mut srv, mut cache, _) = pulled(1);
            if lag {
                srv.lag();
            }
            let op = Op::CreateBookmark {
                link: "https://example.com/new".into(),
                title: "New".into(),
                tags: vec![],
                collection: -1,
            };
            let sent = lost_then_retry(op, 0, |_| {}, &mut cache, &mut srv);
            assert!(
                sent.iter()
                    .all(|r| r.method != crate::backend::Method::Post),
                "the retry sends no second create"
            );
            let copies = srv
                .items
                .values()
                .filter(|it| it.link == "https://example.com/new")
                .count();
            assert_eq!(copies, 1);
        }
    }

    /// The catalog's first write and its rebuild with a create's answer lost, or another device
    /// ahead, while the search lags: one collection and one meta raindrop in the end (D110).
    #[test]
    fn the_catalog_is_created_once() {
        let metas = |srv: &Server| {
            srv.items
                .values()
                .filter(|it| it.link == CATALOG_LINK && it.collection != -99)
                .count()
        };
        let tag = |t: &str| Op::CreateTag {
            tag: p(t),
            description: None,
        };
        let empty = || {
            let (mut srv, mut cache) = (Server::new(), Cache::default());
            srv.add(&["/a"], -1);
            let mut pull = Job::FullPass(FullPass::first_pull(&srv.now()));
            run(&mut pull, &mut cache, &mut srv).unwrap();
            srv.lag();
            (srv, cache)
        };
        // After the delta (2) and the look for one (2): the collection, then the meta raindrop.
        for lost in [4, 5] {
            let (mut srv, mut cache) = empty();
            srv.lost_at.insert(srv.log.len() + lost);
            let mut job = Job::Batch(Box::new(Batch::new(tag("one"), &cache, &srv.now())));
            run(&mut job, &mut cache, &mut srv).unwrap_err();
            let Job::Batch(bt) = &mut job else {
                unreachable!()
            };
            bt.retry(&cache, &srv.now());
            run(&mut job, &mut cache, &mut srv).unwrap();
            assert_eq!((srv.collections.len(), metas(&srv)), (1, 1), "{lost}");
        }

        let (mut srv, mut here) = empty();
        let mut there = here.clone();
        batch(tag("/there"), &mut there, &mut srv).0.unwrap();
        batch(tag("/here"), &mut here, &mut srv).0.unwrap();
        assert_eq!((srv.collections.len(), metas(&srv)), (1, 1));
        let meta = here.catalog_store().meta.unwrap();
        assert_eq!(
            srv.items[&meta].note,
            note(&[("/here", None), ("/there", None)])
        );

        let (mut srv, mut cache, meta) = pulled(1);
        srv.edit(meta, |it| it.collection = -99);
        delta(&mut cache, &mut srv);
        srv.lag();
        srv.lost_at.insert(srv.log.len() + 2);
        let mut rebuild = Job::Catalog(CatalogJob::recreate());
        run(&mut rebuild, &mut cache, &mut srv).unwrap_err();
        delta(&mut cache, &mut srv);
        assert_eq!(cache.warning(), Some(&Warning::CatalogLost));
        let mut rebuild = Job::Catalog(CatalogJob::recreate());
        run(&mut rebuild, &mut cache, &mut srv).unwrap();
        assert_eq!((metas(&srv), cache.warning()), (1, None));
    }

    /// Another device's change while a write waits out a 429 (D113). The first 4 requests are the
    /// delta (2), the read and the write answered 429.
    #[test]
    fn a_write_after_a_wait_reads_again() {
        let limited = |op: Op, cache: &mut Cache, srv: &mut Server, then: &dyn Fn(&mut Server)| {
            srv.fail_at.insert(srv.log.len() + 3, 429);
            let mut job = Job::Batch(Box::new(Batch::new(op, cache, &srv.now())));
            run_then(&mut job, cache, srv, 4, then).unwrap();
        };
        let (mut srv, mut cache, id) = recent();
        limited(read_to_done(id), &mut cache, &mut srv, &|srv| {
            srv.edit(id, |it| it.tags.push("phone".into()))
        });
        let tags: BTreeSet<String> = srv.tags(id).into_iter().collect();
        assert_eq!(tags, ["/a", "/done", "phone"].map(String::from).into());

        let (mut srv, mut cache, meta) = pulled(1);
        let op = Op::CreateTag {
            tag: p("/here"),
            description: None,
        };
        limited(op, &mut cache, &mut srv, &|srv| {
            srv.edit(meta, |it| it.note = note(&[("/there", None)]))
        });
        assert_eq!(
            srv.items[&meta].note,
            note(&[("/here", None), ("/there", None)])
        );
    }

    #[test]
    fn retry_keeps_writes_made_since_the_failure() {
        let (mut srv, mut cache, _) = pulled(3);
        let ids: Vec<BookmarkId> = cache.pool.records().map(|(_, b)| b.id).collect();
        let op = Op::MoveTag {
            ids: ids.clone(),
            from: None,
            to: p("/q"),
        };
        // The first update lands with its response lost; meanwhile the third bookmark gains `y`.
        let third = ids[2];
        let sent = lost_then_retry(
            op,
            1,
            |srv| srv.edit(third, |it| it.tags.push("y".into())),
            &mut cache,
            &mut srv,
        );
        let puts = sent
            .iter()
            .filter(|r| r.method == crate::backend::Method::Put)
            .count();
        assert_eq!(puts, 2, "the landed update is not resent");
        assert!(srv.tags(third).contains(&"y".to_string()), "y survives");
        assert!(
            ids.iter()
                .all(|id| srv.tags(*id).contains(&"/q".to_string()))
        );
    }

    #[test]
    fn catalog_lifecycle() {
        let mut srv = Server::new();
        srv.add(&["/a"], -1);
        let mut cache = Cache::default();
        run(
            &mut Job::FullPass(FullPass::first_pull(&srv.now())),
            &mut cache,
            &mut srv,
        )
        .unwrap();

        // First write: create the `wenmarks` collection, then the meta raindrop.
        let (r, _) = batch(
            Op::CreateTag {
                tag: p("/life/travel"),
                description: None,
            },
            &mut cache,
            &mut srv,
        );
        assert_eq!(
            r.unwrap(),
            2 + 4,
            "delta, a look for an existing one, the creates"
        );
        let meta = cache.catalog_store().meta.unwrap();
        assert_eq!(srv.items[&meta].link, CATALOG_LINK);
        assert_eq!(srv.items[&meta].note, note(&[("/life/travel", None)]));
        assert!(
            !srv.log
                .last()
                .unwrap()
                .body
                .as_ref()
                .unwrap()
                .as_object()
                .unwrap()
                .contains_key("pleaseParse")
        );

        // Then read-modify-write: another device's entry survives.
        srv.edit(meta, |it| {
            it.note = note(&[("/life/travel", None), ("/other", None)])
        });
        let (r, _) = batch(
            Op::Describe {
                tag: p("/a"),
                description: Some("A".into()),
            },
            &mut cache,
            &mut srv,
        );
        assert_eq!(r.unwrap(), 2 + 2);
        assert_eq!(
            srv.items[&meta].note,
            note(&[("/a", Some("A")), ("/life/travel", None), ("/other", None)])
        );
        assert!(cache.pool.find(&p("/other")).is_some());

        // Trashed elsewhere: a warning, the cached catalog stays, writes to it stop.
        srv.edit(meta, |it| it.collection = -99);
        run(
            &mut Job::Delta(Delta::new(&cache, &srv.now()).unwrap()),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        assert_eq!(cache.warning(), Some(&Warning::CatalogLost));
        assert!(cache.pool.find(&p("/life/travel")).is_some());
        let (r, bt) = batch(
            Op::CreateTag {
                tag: p("/x"),
                description: None,
            },
            &mut cache,
            &mut srv,
        );
        assert_eq!(r.unwrap_err(), SyncError::CatalogLost);
        assert_eq!(bt.remaining().len(), 1);
        // A write that does not touch the catalog still runs.
        let (r, _) = batch(
            Op::AddTag {
                ids: vec![1001],
                tag: p("/b"),
            },
            &mut cache,
            &mut srv,
        );
        r.unwrap();

        // Recreated on confirmation, from the cached copy.
        let before = srv.log.len();
        run(
            &mut Job::Catalog(CatalogJob::recreate()),
            &mut cache,
            &mut srv,
        )
        .unwrap();
        assert_eq!(
            srv.log.len() - before,
            3,
            "a look for an existing one first"
        );
        assert_eq!(cache.warning(), None);
        let new = cache.catalog_store().meta.unwrap();
        assert_ne!(new, meta);
        assert_eq!(
            srv.items[&new].note,
            note(&[("/a", Some("A")), ("/life/travel", None), ("/other", None)])
        );
    }

    /// A catalog deleted for good elsewhere is noticed by the write itself (D104).
    #[test]
    fn catalog_gone_for_good() {
        let create = Op::CreateTag {
            tag: p("/x"),
            description: None,
        };
        let (mut srv, mut cache, meta) = pulled(3);
        srv.items.remove(&meta);
        let (r, bt) = batch(create.clone(), &mut cache, &mut srv);
        assert_eq!(r.unwrap_err(), SyncError::CatalogLost);
        assert_eq!(cache.warning(), Some(&Warning::CatalogLost));
        assert_eq!(bt.remaining().len(), 1);
        assert!(cache.pool.find(&p("/life/travel")).is_some(), "kept");

        // Another device has made a new one: the write goes there.
        let (mut srv, mut cache, meta) = pulled(3);
        let mut item = srv.items.remove(&meta).unwrap();
        item.last_update = srv.now();
        srv.items.insert(9001, item);
        batch(create, &mut cache, &mut srv).0.unwrap();
        assert_eq!(cache.warning(), None);
        assert_eq!(cache.catalog_store().meta, Some(9001));
        assert_eq!(
            srv.items[&9001].note,
            note(&[("/life/travel", None), ("/x", None)])
        );

        // Gone between the read and the write of one call.
        let (mut srv, mut cache, meta) = pulled(3);
        let changes = BTreeMap::from([(p("/x"), Some(TagEntry { description: None }))]);
        let mut job = CatalogJob::change(changes, None, BTreeMap::new());
        let read = job.next(&B, &cache).unwrap().unwrap();
        job.receive(&B, &mut cache, &srv.handle(&read)).unwrap();
        srv.items.remove(&meta);
        let write = job.next(&B, &cache).unwrap().unwrap();
        let r = job.receive(&B, &mut cache, &srv.handle(&write));
        assert_eq!(r.unwrap_err(), SyncError::CatalogLost);
        assert_eq!(cache.warning(), Some(&Warning::CatalogLost));
    }

    #[test]
    fn catalog_budget_on_write() {
        let big = BTreeMap::from([(
            p("/a"),
            TagEntry {
                description: Some("x".repeat(9_900)),
            },
        )]);
        let add = BTreeMap::from([(
            p("/b"),
            Some(TagEntry {
                description: Some("y".repeat(120)),
            }),
        )]);
        assert!(matches!(
            merged(
                &catalog::serialize(&big, &Default::default(), &Default::default()),
                &add,
                None,
                &Default::default()
            ),
            Err(SyncError::Refused {
                refusal: Refusal::CatalogFull { .. }
            })
        ));
        assert!(
            merged(
                &catalog::serialize(&big, &Default::default(), &Default::default()),
                &BTreeMap::from([(p("/b"), Some(TagEntry::default()))]),
                None,
                &Default::default(),
            )
            .is_ok()
        );
    }

    #[test]
    fn estimates() {
        let mut calls = vec![Call::Catalog];
        calls.extend((0..34).map(|id| Call::Update { id, tags: vec![] }));
        let e = estimate(&B, &calls);
        assert_eq!(
            (e.requests, e.catalog, e.seconds),
            (70, 2, 35),
            "34 updates, read first (D112), and the catalog"
        );
        assert!(e.requests > ESTIMATE_OVER);
        let renames: Vec<Call> = (0..3)
            .map(|i| Call::RenameTag {
                from: format!("a{i}"),
                to: "/b".into(),
                ids: vec![],
            })
            .collect();
        assert_eq!(estimate(&B, &renames).seconds, 5, "/tags: 1 s each");
    }

    #[test]
    fn batch_counts_bookmarks() {
        let (srv, cache, _) = pulled(3);
        let op = Op::AddTag {
            ids: vec![],
            tag: TagPath::parse_stored("x").unwrap(),
        };
        let mut bt = Batch::new(op, &cache, &srv.now());
        let upd = |id| Call::Update { id, tags: vec![] };
        let bulk = Call::AppendTag {
            ids: vec![1, 2, 3],
            tag: "/x".into(),
        };
        bt.planned = Some((Edit::default(), vec![Call::Catalog, bulk, upd(3), upd(4)]));
        assert_eq!(
            (bt.bookmarks(), bt.bookmarks_left()),
            (4, 4),
            "3 in two calls counts once"
        );
        bt.next = 2;
        assert_eq!(bt.bookmarks_left(), 2, "3 still has an update coming");
        bt.planned = Some((Edit::default(), vec![Call::Catalog]));
        bt.next = 0;
        assert_eq!(
            (bt.bookmarks(), bt.bookmarks_left()),
            (1, 1),
            "catalog only: its calls"
        );
    }

    fn delta(cache: &mut Cache, srv: &mut Server) {
        let d = Delta::new(cache, &srv.now()).unwrap();
        run(&mut Job::Delta(d), cache, srv).unwrap();
    }

    fn reconcile(cache: &mut Cache, srv: &mut Server) {
        let f = FullPass::reconcile(&srv.now());
        run(&mut Job::FullPass(f), cache, srv).unwrap();
    }

    /// The cache as the next start reads it, through JSON.
    fn reload(c: &Cache) -> Cache {
        let sync = serde_json::to_string(c.sync_state()).unwrap();
        Cache::load(
            c.pool
                .records()
                .map(|(_, b)| b.clone())
                .chain(c.pool.metas().cloned())
                .collect::<Vec<_>>(),
            c.collections().cloned().collect::<Vec<_>>(),
            c.catalog_store(),
            serde_json::from_str(&sync).unwrap(),
        )
    }

    /// A bookmark tagged `a` and `read` on the last delta's day, so a search still lists it.
    fn recent() -> (Server, Cache, BookmarkId) {
        let (mut srv, mut cache, _) = pulled(6);
        srv.edit(1001, |it| it.tags = vec!["/a".into(), "/read".into()]);
        delta(&mut cache, &mut srv);
        (srv, cache, 1001)
    }

    fn read_to_done(id: BookmarkId) -> Op {
        Op::MoveTag {
            ids: vec![id],
            from: Some(p("/read")),
            to: p("/done"),
        }
    }

    /// D108: a listing from before a bulk change, by a delta or a reconcile, also after a reload.
    #[test]
    fn old_listing_keeps_a_bulk_change() {
        for (again, full) in [(false, false), (false, true), (true, false), (true, true)] {
            let (mut srv, mut cache, id) = recent();
            srv.lag_all = true;
            srv.lag();
            let op = Op::AddTag {
                ids: vec![id],
                tag: p("/bulk"),
            };
            let (r, b) = batch(op, &mut cache, &mut srv);
            r.unwrap();
            assert!(matches!(b.calls(), [Call::AppendTag { .. }]));
            if again {
                cache = reload(&cache);
            }
            if full {
                reconcile(&mut cache, &mut srv);
            } else {
                delta(&mut cache, &mut srv);
            }
            same(&cache, &srv);
            batch(read_to_done(id), &mut cache, &mut srv).0.unwrap();
            assert_eq!(srv.tags(id), ["/a", "/done", "/bulk"], "{again} {full}");
            same(&cache, &srv);

            // A newer record still applies, once the listings catch up.
            srv.edit(id, |it| it.tags = vec!["new".into()]);
            srv.lag();
            delta(&mut cache, &mut srv);
            same(&cache, &srv);
            assert!(cache.sync_state().superseded.is_empty());
        }
    }

    /// D111: a listing from before a delete; the delete may follow a change the cache never saw.
    #[test]
    fn old_listing_keeps_a_delete() {
        for (again, full) in [(false, false), (false, true), (true, false), (true, true)] {
            let (mut srv, mut cache, id) = recent();
            srv.lag_all = true;
            srv.lag();
            let mut op = Batch::new(
                Op::DeleteBookmarks {
                    ids: vec![id, 1002],
                },
                &cache,
                &srv.now(),
            );
            srv.edit(id, |it| it.title = "elsewhere".into());
            // The delta listed the old copy; the later ones list the changed one.
            while !op.delta.as_ref().unwrap().done() {
                let req = op.next(&B, &cache).unwrap().unwrap();
                op.receive(&B, &mut cache, &srv.handle(&req)).unwrap();
            }
            srv.lag();
            run(&mut Job::Batch(Box::new(op)), &mut cache, &mut srv).unwrap();
            if again {
                cache = reload(&cache);
            }
            if full {
                reconcile(&mut cache, &mut srv);
            } else {
                delta(&mut cache, &mut srv);
            }
            assert!(cache.pool.get(id).is_none(), "{again} {full}");
            same(&cache, &srv);

            // Put back from the trash on another device: a newer record, so it returns.
            srv.edit(id, |it| it.collection = -1);
            srv.lag();
            delta(&mut cache, &mut srv);
            assert!(cache.pool.get(id).is_some());
        }
    }

    #[test]
    fn superseded_notes_expire() {
        let (mut srv, mut cache, id) = recent();
        batch(Op::DeleteBookmarks { ids: vec![id] }, &mut cache, &mut srv)
            .0
            .unwrap();
        srv.tick(DAY);
        delta(&mut cache, &mut srv);
        assert_eq!(cache.sync_state().superseded.len(), 1, "the day after");
        srv.tick(DAY);
        delta(&mut cache, &mut srv);
        assert!(cache.sync_state().superseded.is_empty());
        same(&cache, &srv);
        // The stores of an older release have no such field.
        let old: SyncState = serde_json::from_str(
            r#"{"lastPull":null,"lastDelta":"2026-12-20T00:00:00.000Z","lastReconcile":null}"#,
        )
        .unwrap();
        assert!(old.superseded.is_empty());
    }

    /// D112: another device's tags survive a full `tags` write while the listings lag, and an undo.
    #[test]
    fn update_keeps_tags_set_elsewhere() {
        for lost in [false, true] {
            let (mut srv, mut cache, id) = recent();
            srv.lag();
            srv.edit(id, |it| it.tags.push("phone".into()));
            let mut job = Job::Batch(Box::new(Batch::new(read_to_done(id), &cache, &srv.now())));
            if lost {
                srv.lost_at.insert(srv.log.len() + 3);
                run(&mut job, &mut cache, &mut srv).unwrap_err();
                let Job::Batch(b) = &mut job else {
                    unreachable!()
                };
                b.retry(&cache, &srv.now());
            }
            run(&mut job, &mut cache, &mut srv).unwrap();
            let set = |v: Vec<String>| v.into_iter().collect::<BTreeSet<_>>();
            let want = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<BTreeSet<_>>();
            assert_eq!(set(srv.tags(id)), want(&["/a", "phone", "/done"]), "{lost}");
            same(&cache, &srv);

            let Job::Batch(b) = job else { unreachable!() };
            let undo = Op::Restore {
                record: Box::new(b.record().unwrap().clone()),
                undo: true,
            };
            batch(undo, &mut cache, &mut srv).0.unwrap();
            assert_eq!(set(srv.tags(id)), want(&["/a", "phone", "/read"]), "{lost}");
        }
    }

    /// An `Update` of a bookmark trashed elsewhere changes nothing in the trash and is reported.
    #[test]
    fn update_skips_a_trashed_bookmark() {
        let (mut srv, mut cache, id) = recent();
        srv.lag();
        srv.edit(id, |it| it.collection = -99);
        let (r, mut b) = batch(read_to_done(id), &mut cache, &mut srv);
        r.unwrap();
        assert_eq!(b.take_gone(), BTreeSet::from([id]));
        assert_eq!(srv.tags(id), ["/a", "/read"]);
        delta(&mut cache, &mut srv);
        assert!(cache.pool.get(id).is_none());
    }

    #[test]
    fn untouched_batch_is_empty() {
        let (mut srv, mut cache, _) = pulled(3);
        let (r, bt) = batch(
            Op::AddTag {
                ids: vec![1001],
                tag: p("/dev/rust"),
            },
            &mut cache,
            &mut srv,
        );
        assert_eq!(r.unwrap(), 2, "only the delta");
        assert!(bt.edit().unwrap().is_empty());
        let (r, _) = batch(
            Op::AddTag {
                ids: vec![999_999],
                tag: p("/x"),
            },
            &mut cache,
            &mut srv,
        );
        assert!(matches!(
            r.unwrap_err(),
            SyncError::Refused {
                refusal: Refusal::NoSuchBookmark { .. }
            }
        ));
    }

    proptest::proptest! {
        #![proptest_config(proptest::prelude::ProptestConfig::with_cases(12))]
        #[test]
        fn random_batches_match_the_server(seed in 1u64..100_000, n in 2usize..50) {
            let mut srv = Server::new();
            for b in crate::pool::tests::synthetic(n, seed) {
                let tags: Vec<&str> = b.tags.iter().map(String::as_str).collect();
                srv.add(&tags, -1);
            }
            let mut cache = Cache::default();
            run(&mut Job::FullPass(FullPass::first_pull(&srv.now())), &mut cache, &mut srv).unwrap();
            let mut s = seed | 1;
            let mut r = move |m: usize| {
                s ^= s << 13; s ^= s >> 7; s ^= s << 17;
                (s % m.max(1) as u64) as usize
            };
            for _ in 0..25 {
                let op = crate::ops::tests::random_op(&cache.pool, &mut r);
                let Ok(edit) = plan(&cache.pool, &op) else { continue };
                let mut want = cache.pool.clone();
                crate::ops::apply(&mut want, &edit);
                srv.tick(60);
                let (res, _) = batch(op.clone(), &mut cache, &mut srv);
                res.unwrap();
                same(&cache, &srv);
                let tags = |pool: &Pool| -> BTreeMap<BookmarkId, BTreeSet<String>> {
                    pool.records().map(|(_, b)| (b.id, b.tags.iter().cloned().collect())).collect()
                };
                proptest::prop_assert_eq!(tags(&cache.pool), tags(&want), "{:?}", op);
                proptest::prop_assert_eq!(cache.pool.entries(), want.entries(), "{:?}", op);
            }
        }
    }
}
