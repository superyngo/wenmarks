//! The backend interface (spec §5): every capability plans a [`Request`] or parses a
//! [`Response`]; nothing here performs I/O. One variant per backend (enum dispatch).
//!
//! [`plan_calls`] turns an operation's [`Edit`] into backend calls following spec §7.6. A bulk call
//! is used only when its effect, simulated on every bookmark it would touch, equals the edit;
//! otherwise those bookmarks get one `update` each, which sets their end state.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::catalog::CATALOG_LINK;
use crate::ops::{Edit, Op};
use crate::path::{TagPath, fold};
use crate::pool::Pool;
use crate::record::{Bookmark, BookmarkId, Collection, CollectionId};

/// Raindrop's page size (at most 50).
pub const PER_PAGE: u32 = 50;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Method {
    Get,
    Post,
    Put,
    Delete,
}

/// One HTTP request for the host to send. `path` is relative to [`Backend::base_url`]; the host
/// encodes `query` and adds the token.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Request {
    pub method: Method,
    pub path: String,
    pub query: Vec<(String, String)>,
    pub body: Option<Value>,
}

/// Rate-limit buckets (spec §7.4): `/tags` calls draw from both.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bucket {
    General,
    Tags,
}

impl Request {
    pub fn bucket(&self) -> Bucket {
        if self.path.starts_with("/tags/") {
            Bucket::Tags
        } else {
            Bucket::General
        }
    }
}

/// A response as the host received it. Header names are matched case-insensitively.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Response {
    pub status: u16,
    pub headers: BTreeMap<String, String>,
    pub body: String,
}

impl Response {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.trim())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RateLimit {
    pub limit: u32,
    pub remaining: u32,
    /// Epoch seconds.
    pub reset: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "error", rename_all = "snake_case")]
pub enum BackendError {
    /// 429: wait until `reset` (epoch seconds) and retry; not a failure (spec §7.4).
    RateLimited { reset: Option<u64> },
    /// 401: the token is revoked or mistyped.
    Unauthorized,
    /// Any other non-2xx status.
    Status { status: u16, message: String },
    /// 2xx with `result: false`.
    Failed { message: String },
    /// A body the client cannot read.
    Malformed { detail: String },
}

impl BackendError {
    pub fn message(&self) -> String {
        crate::strings::backend_error(self)
    }
}

/// A new bookmark (the add form, or the meta raindrop).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NewBookmark {
    pub link: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub excerpt: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub collection: CollectionId,
}

/// Fields an `update` sets; `None` leaves a field as it is. `tags` is always the full array.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Fields {
    pub link: Option<String>,
    pub title: Option<String>,
    pub excerpt: Option<String>,
    pub note: Option<String>,
    pub tags: Option<Vec<String>>,
    pub collection: Option<CollectionId>,
}

/// Optional capabilities. A backend without one gets per-bookmark `update`s instead (spec §5).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Caps {
    pub append_tag: bool,
    pub rename_tag: bool,
    pub delete_tags: bool,
}

/// A capability this backend does not offer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Unsupported;

/// A page of bookmarks. Fewer than [`PER_PAGE`] items means the last page.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Page {
    pub items: Vec<Bookmark>,
    pub count: Option<u64>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Backend {
    #[default]
    Raindrop,
}

fn q(pairs: &[(&str, String)]) -> Vec<(String, String)> {
    pairs
        .iter()
        .map(|(k, v)| (k.to_string(), v.clone()))
        .collect()
}

fn req(method: Method, path: String, query: Vec<(String, String)>, body: Option<Value>) -> Request {
    Request {
        method,
        path,
        query,
        body,
    }
}

impl Backend {
    pub fn base_url(&self) -> &'static str {
        match self {
            Backend::Raindrop => "https://api.raindrop.io/rest/v1",
        }
    }

    pub fn caps(&self) -> Caps {
        match self {
            Backend::Raindrop => Caps {
                append_tag: true,
                rename_tag: true,
                delete_tags: true,
            },
        }
    }

    /// One page of every bookmark outside the trash, newest first.
    pub fn list_page(&self, page: u32) -> Request {
        let query = q(&[
            ("perpage", PER_PAGE.to_string()),
            ("page", page.to_string()),
            ("sort", "-created".into()),
        ]);
        req(Method::Get, "/raindrops/0".into(), query, None)
    }

    /// Bookmarks changed after `date` (`YYYY-MM-DD`, day granularity) in `collection`:
    /// `0` for everything outside the trash, `-99` for the trash (spec §7.2, §7.3). The latest
    /// change comes first, so a delta can stop early (D122).
    pub fn list_changed_since(&self, collection: CollectionId, date: &str, page: u32) -> Request {
        let query = q(&[
            ("search", format!("lastUpdate:>{date}")),
            ("perpage", PER_PAGE.to_string()),
            ("page", page.to_string()),
            ("sort", "-lastUpdate".into()),
        ]);
        req(Method::Get, format!("/raindrops/{collection}"), query, None)
    }

    /// One page of the full id listing (spec §7.3). Raindrop has no id-only listing.
    pub fn list_ids(&self, page: u32) -> Request {
        self.list_page(page)
    }

    pub fn get(&self, id: BookmarkId) -> Request {
        req(Method::Get, format!("/raindrop/{id}"), Vec::new(), None)
    }

    /// Create a bookmark. Raindrop parses the page (`pleaseParse`) except for the meta raindrop,
    /// whose link must stay as sent (spec §4.1).
    pub fn create(&self, new: &NewBookmark) -> Request {
        let mut body = serde_json::Map::new();
        body.insert("link".into(), json!(new.link));
        for (k, v) in [
            ("title", &new.title),
            ("excerpt", &new.excerpt),
            ("note", &new.note),
        ] {
            if !v.is_empty() {
                body.insert(k.into(), json!(v));
            }
        }
        if !new.tags.is_empty() {
            body.insert("tags".into(), json!(new.tags));
        }
        body.insert("collection".into(), json!({ "$id": new.collection }));
        if new.link != CATALOG_LINK {
            body.insert("pleaseParse".into(), json!({}));
        }
        req(
            Method::Post,
            "/raindrop".into(),
            Vec::new(),
            Some(Value::Object(body)),
        )
    }

    pub fn update(&self, id: BookmarkId, f: &Fields) -> Request {
        let mut body = serde_json::Map::new();
        for (k, v) in [
            ("link", &f.link),
            ("title", &f.title),
            ("excerpt", &f.excerpt),
            ("note", &f.note),
        ] {
            if let Some(v) = v {
                body.insert(k.into(), json!(v));
            }
        }
        if let Some(t) = &f.tags {
            body.insert("tags".into(), json!(t));
        }
        if let Some(c) = f.collection {
            body.insert("collection".into(), json!({ "$id": c }));
        }
        req(
            Method::Put,
            format!("/raindrop/{id}"),
            Vec::new(),
            Some(Value::Object(body)),
        )
    }

    /// Append one tag to many bookmarks across collections (M0 probe Q3).
    pub fn append_tag(&self, ids: &[BookmarkId], tag: &str) -> Result<Request, Unsupported> {
        let body = json!({ "ids": ids, "tags": [tag] });
        Ok(req(
            Method::Put,
            "/raindrops/0".into(),
            Vec::new(),
            Some(body),
        ))
    }

    /// Moves a bookmark to the trash.
    pub fn delete(&self, id: BookmarkId) -> Request {
        req(Method::Delete, format!("/raindrop/{id}"), Vec::new(), None)
    }

    /// Rename one tag string everywhere; an existing `to` merges. Matching folds case.
    pub fn rename_tag(&self, from: &str, to: &str) -> Result<Request, Unsupported> {
        let body = json!({ "replace": to, "tags": [from] });
        Ok(req(Method::Put, "/tags/0".into(), Vec::new(), Some(body)))
    }

    /// Remove tag strings from every bookmark. Matching folds case.
    pub fn delete_tags(&self, tags: &[String]) -> Result<Request, Unsupported> {
        let body = json!({ "tags": tags });
        Ok(req(
            Method::Delete,
            "/tags/0".into(),
            Vec::new(),
            Some(body),
        ))
    }

    /// Root collections, then nested ones.
    pub fn collections(&self) -> [Request; 2] {
        [
            req(Method::Get, "/collections".into(), Vec::new(), None),
            req(
                Method::Get,
                "/collections/childrens".into(),
                Vec::new(),
                None,
            ),
        ]
    }

    /// Create a collection (the `wenmarks` collection for the meta raindrop, spec §4.1).
    pub fn create_collection(&self, title: &str) -> Request {
        req(
            Method::Post,
            "/collection".into(),
            Vec::new(),
            Some(json!({ "title": title })),
        )
    }

    /// Read the Tag catalog (the meta raindrop).
    pub fn catalog_read(&self, meta: BookmarkId) -> Request {
        self.get(meta)
    }

    /// Write the Tag catalog's `note`.
    pub fn catalog_write(&self, meta: BookmarkId, note: &str) -> Request {
        self.update(
            meta,
            &Fields {
                note: Some(note.into()),
                ..Fields::default()
            },
        )
    }

    pub fn rate_limit(&self, r: &Response) -> Option<RateLimit> {
        Some(RateLimit {
            limit: r.header("x-ratelimit-limit")?.parse().ok()?,
            remaining: r.header("x-ratelimit-remaining")?.parse().ok()?,
            reset: r.header("x-ratelimit-reset")?.parse().ok()?,
        })
    }

    /// Checks status and `result`; returns the body.
    pub fn parse_ok(&self, r: &Response) -> Result<Value, BackendError> {
        let body: Result<Value, _> = serde_json::from_str(&r.body);
        let message = |b: Option<&Value>| {
            b.and_then(|b| b.get("errorMessage"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        };
        match r.status {
            200..=299 => {}
            429 => {
                return Err(BackendError::RateLimited {
                    reset: self.rate_limit(r).map(|l| l.reset),
                });
            }
            401 => return Err(BackendError::Unauthorized),
            status => {
                return Err(BackendError::Status {
                    status,
                    message: message(body.as_ref().ok()),
                });
            }
        }
        let body = body.map_err(|e| BackendError::Malformed {
            detail: e.to_string(),
        })?;
        match body.get("result").and_then(Value::as_bool) {
            Some(true) => Ok(body),
            Some(false) => Err(BackendError::Failed {
                message: message(Some(&body)),
            }),
            None => Err(malformed("no `result`")),
        }
    }

    /// A list response (`list_page`, `list_changed_since`, `list_ids`).
    pub fn parse_page(&self, r: &Response) -> Result<Page, BackendError> {
        let body = self.parse_ok(r)?;
        let items = body
            .get("items")
            .and_then(Value::as_array)
            .ok_or_else(|| malformed("no `items` list"))?;
        Ok(Page {
            items: items.iter().map(item).collect::<Result<_, _>>()?,
            count: body.get("count").and_then(Value::as_u64),
        })
    }

    pub fn parse_ids(&self, r: &Response) -> Result<Vec<BookmarkId>, BackendError> {
        Ok(self
            .parse_page(r)?
            .items
            .into_iter()
            .map(|b| b.id)
            .collect())
    }

    /// A single-bookmark response (`get`, `create`, `update`, `delete`).
    pub fn parse_item(&self, r: &Response) -> Result<Bookmark, BackendError> {
        item(
            self.parse_ok(r)?
                .get("item")
                .ok_or_else(|| malformed("no `item`"))?,
        )
    }

    pub fn parse_collections(&self, r: &Response) -> Result<Vec<Collection>, BackendError> {
        let body = self.parse_ok(r)?;
        let items = body
            .get("items")
            .and_then(Value::as_array)
            .ok_or_else(|| malformed("no `items` list"))?;
        items.iter().map(collection).collect()
    }

    pub fn parse_collection(&self, r: &Response) -> Result<Collection, BackendError> {
        collection(
            self.parse_ok(r)?
                .get("item")
                .ok_or_else(|| malformed("no `item`"))?,
        )
    }

    /// The request for one planned call; `None` for [`Call::Catalog`], which the sync runs as
    /// [`Backend::catalog_read`] then [`Backend::catalog_write`].
    pub fn request(&self, call: &Call) -> Option<Result<Request, Unsupported>> {
        Some(match call {
            Call::Catalog => return None,
            Call::AppendTag { ids, tag } => self.append_tag(ids, tag),
            Call::RenameTag { from, to, .. } => self.rename_tag(from, to),
            Call::DeleteTags { tags, .. } => self.delete_tags(tags),
            Call::Update { id, tags } => Ok(self.update(
                *id,
                &Fields {
                    tags: Some(tags.clone()),
                    ..Fields::default()
                },
            )),
            Call::Delete { id } => Ok(self.delete(*id)),
            Call::Edit {
                id,
                title,
                link,
                note,
            } => Ok(self.update(
                *id,
                &Fields {
                    link: link.clone(),
                    title: title.clone(),
                    note: note.clone(),
                    ..Fields::default()
                },
            )),
            Call::Create { bookmark } => Ok(self.create(bookmark)),
        })
    }
}

fn malformed(detail: &str) -> BackendError {
    BackendError::Malformed {
        detail: detail.into(),
    }
}

fn ref_id(v: &Value, key: &str) -> Option<i64> {
    v.get(key)?.get("$id")?.as_i64()
}

fn item(v: &Value) -> Result<Bookmark, BackendError> {
    let s = |k: &str| v.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let id = v
        .get("_id")
        .and_then(Value::as_i64)
        .ok_or_else(|| malformed("a bookmark without `_id`"))?;
    let link = v
        .get("link")
        .and_then(Value::as_str)
        .ok_or_else(|| malformed("a bookmark without `link`"))?;
    let collection = ref_id(v, "collection")
        .or_else(|| v.get("collectionId").and_then(Value::as_i64))
        .ok_or_else(|| malformed("a bookmark without `collection`"))?;
    let tags = match v.get("tags") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|t| t.as_str().map(str::to_string))
            .collect::<Option<_>>()
            .ok_or_else(|| malformed("a tag that is not a string"))?,
        Some(_) => return Err(malformed("`tags` is not a list")),
    };
    Ok(Bookmark {
        id,
        link: link.to_string(),
        title: s("title"),
        excerpt: s("excerpt"),
        note: s("note"),
        tags,
        collection,
        created: s("created"),
        last_update: s("lastUpdate"),
        domain: s("domain"),
        kind: s("type"),
        cover: s("cover"),
    })
}

fn collection(v: &Value) -> Result<Collection, BackendError> {
    Ok(Collection {
        id: v
            .get("_id")
            .and_then(Value::as_i64)
            .ok_or_else(|| malformed("a collection without `_id`"))?,
        title: v
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        parent: ref_id(v, "parent"),
    })
}

// ------------------------------------------------------------------ call plans

/// One backend call of a write batch. `ids` on bulk calls lists the bookmarks the core updates
/// to the edit's tags once the server confirms the call.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "call", rename_all = "snake_case")]
pub enum Call {
    /// Read-modify-write of the Tag catalog: 2 requests (spec §4.1).
    Catalog,
    AppendTag {
        ids: Vec<BookmarkId>,
        tag: String,
    },
    RenameTag {
        from: String,
        to: String,
        ids: Vec<BookmarkId>,
    },
    DeleteTags {
        tags: Vec<String>,
        ids: Vec<BookmarkId>,
    },
    /// Sets the bookmark's full tags (its end state).
    Update {
        id: BookmarkId,
        tags: Vec<String>,
    },
    Delete {
        id: BookmarkId,
    },
    /// Sets a bookmark's own fields (`PUT /raindrop/{id}`); `None` leaves one as the server has it.
    Edit {
        id: BookmarkId,
        title: Option<String>,
        link: Option<String>,
        note: Option<String>,
    },
    /// Adds a bookmark (`POST /raindrop`); the backend returns it with its id.
    Create {
        bookmark: NewBookmark,
    },
}

impl Call {
    /// Requests this call costs.
    pub fn cost(&self) -> usize {
        // A catalog write reads first; a delete or a full `tags` write reads its
        // bookmark by id first (D107, D112).
        if matches!(
            self,
            Call::Catalog | Call::Delete { .. } | Call::Update { .. }
        ) {
            2
        } else {
            1
        }
    }
}

/// Total requests of a call plan; over 20 shows an estimate first (spec §7.6).
pub fn cost(calls: &[Call]) -> usize {
    calls.iter().map(Call::cost).sum()
}

impl Call {
    /// Whether the server's bulk call matches tag string `s` (case folded, as `/tags` does).
    pub fn matches(&self, s: &str) -> bool {
        match self {
            Call::RenameTag { from, .. } => fold(s) == fold(from),
            Call::DeleteTags { tags, .. } => tags.iter().any(|t| fold(t) == fold(s)),
            _ => false,
        }
    }

    fn strings(&self) -> Vec<&String> {
        match self {
            Call::AppendTag { tag, .. } => vec![tag],
            Call::RenameTag { from, .. } => vec![from],
            Call::DeleteTags { tags, .. } => tags.iter().collect(),
            _ => Vec::new(),
        }
    }

    /// The server's effect on the tags of a bookmark this call names.
    pub fn effect(&self, tags: &[String]) -> Vec<String> {
        match self {
            Call::AppendTag { tag, .. } => {
                let mut v = tags.to_vec();
                if !v.contains(tag) {
                    v.push(tag.clone());
                }
                v
            }
            Call::RenameTag { to, .. } => tags
                .iter()
                .map(|s| {
                    if self.matches(s) {
                        to.clone()
                    } else {
                        s.clone()
                    }
                })
                .collect(),
            Call::DeleteTags { .. } => tags.iter().filter(|s| !self.matches(s)).cloned().collect(),
            Call::Update { tags: t, .. } => t.clone(),
            Call::Catalog | Call::Delete { .. } | Call::Edit { .. } | Call::Create { .. } => {
                tags.to_vec()
            }
        }
    }

    /// The bookmark of a call that writes one bookmark by its id.
    pub fn single(&self) -> Option<BookmarkId> {
        match self {
            Call::Update { id, .. } | Call::Edit { id, .. } | Call::Delete { id } => Some(*id),
            _ => None,
        }
    }

    /// The bookmarks a bulk call names.
    pub fn bulk_ids(&self) -> &[BookmarkId] {
        match self {
            Call::AppendTag { ids, .. }
            | Call::RenameTag { ids, .. }
            | Call::DeleteTags { ids, .. } => ids,
            _ => &[],
        }
    }

    fn set_ids(&mut self, v: Vec<BookmarkId>) {
        if let Call::AppendTag { ids, .. }
        | Call::RenameTag { ids, .. }
        | Call::DeleteTags { ids, .. } = self
        {
            *ids = v;
        }
    }
}

/// Where a subtree operation moves `from`. Mirrors `ops::plan`; [`plan_calls`] checks the result.
/// The subtree a rename, move with subtree or merge rebases: `(from, to)`.
pub fn subtree_move(op: &Op) -> Option<(TagPath, TagPath)> {
    match op {
        Op::Rename { tag, name } => Some((tag.clone(), tag.renamed(name))),
        Op::Reparent { tag, parent } => {
            let to = match parent {
                Some(p) => p.child(tag.last()),
                None => TagPath::new([tag.last()]).ok()?,
            };
            Some((tag.clone(), to))
        }
        Op::Merge { from, into } => Some((from.clone(), into.clone())),
        Op::Restore { .. } | Op::Group { .. } => match subtree_moves(op).as_slice() {
            [one] => Some(one.clone()),
            _ => None,
        },
        _ => None,
    }
}

/// Every subtree `op` rebases, in order: a group's only when all its parts are subtree moves
/// (D55), an undo's reversed (D46).
pub fn subtree_moves(op: &Op) -> Vec<(TagPath, TagPath)> {
    match op {
        Op::Restore { record, undo: true } => record
            .moved
            .iter()
            .rev()
            .map(|(from, to)| (to.clone(), from.clone()))
            .collect(),
        Op::Restore { record, .. } => record.moved.clone(),
        Op::Group { ops } => {
            let moves: Vec<_> = crate::ops::group_parts(ops)
                .into_iter()
                .map(subtree_move)
                .collect();
            moves
                .into_iter()
                .collect::<Option<Vec<_>>>()
                .unwrap_or_default()
        }
        _ => subtree_move(op).into_iter().collect(),
    }
}

/// Every path `op` rewrites, as `(from, to)`: the subtrees it moves, or for a keyword renamed
/// everywhere each tag it touches on its own, parents first.
pub fn rebases(pool: &Pool, op: &Op) -> Vec<(TagPath, TagPath)> {
    let Op::RenameKeyword { name, to } = op else {
        return subtree_moves(op);
    };
    let to = crate::path::normalize_segment(to);
    let mut out: Vec<_> = pool
        .live_nodes()
        .map(|n| pool.path(n))
        .map(|p| (p.clone(), p.rename_all(name, &to)))
        .filter(|(from, to)| from != to)
        .collect();
    out.sort_by_key(|(from, _)| from.len());
    out
}

/// The calls that carry out `edit`, the result of `ops::plan(pool, op)` (spec §7.6). Order: the
/// Tag catalog first (an emptied tag is never lost to a failure later in the batch), then bulk
/// calls, then per-bookmark updates (end states, so they also correct anything a bulk call left),
/// then deletes.
pub fn plan_calls(caps: Caps, pool: &Pool, op: &Op, edit: &Edit) -> Vec<Call> {
    let new: BTreeMap<BookmarkId, &Vec<String>> =
        edit.tags.iter().map(|(id, t)| (*id, t)).collect();
    let old = |id: BookmarkId| pool.get(id).map(|b| b.tags.clone()).unwrap_or_default();

    // Candidate bulk calls.
    let mut bulks: Vec<Call> = Vec::new();
    match op {
        Op::AddTag { tag, .. } if caps.append_tag => bulks.push(Call::AppendTag {
            ids: Vec::new(),
            tag: tag.format(),
        }),
        Op::RemoveTag { .. } | Op::RemoveWithin { .. } | Op::DeleteTag { .. }
            if caps.delete_tags =>
        {
            let removed: BTreeSet<String> = new
                .iter()
                .flat_map(|(&id, n)| {
                    old(id)
                        .into_iter()
                        .filter(|s| !n.contains(s))
                        .collect::<Vec<_>>()
                })
                .collect();
            if !removed.is_empty() {
                bulks.push(Call::DeleteTags {
                    tags: removed.into_iter().collect(),
                    ids: Vec::new(),
                });
            }
        }
        // Link folder: one append per new path string (`op.folder-copy`).
        Op::LinkFolder { .. } if caps.append_tag => {
            let added: BTreeSet<String> = new
                .iter()
                .flat_map(|(&id, n)| {
                    let o = old(id);
                    n.iter()
                        .filter(|s| !o.contains(s))
                        .cloned()
                        .collect::<Vec<_>>()
                })
                .collect();
            bulks.extend(added.into_iter().map(|tag| Call::AppendTag {
                ids: Vec::new(),
                tag,
            }));
        }
        // An undo or redo that is not a subtree move (D46): one delete of the strings it takes
        // off, then one append per string it puts back.
        Op::Restore { record, .. } if record.moved.is_empty() => {
            let (mut added, mut removed) = (BTreeSet::new(), BTreeSet::new());
            for (&id, n) in &new {
                let o = old(id);
                added.extend(n.iter().filter(|s| !o.contains(s)).cloned());
                removed.extend(o.into_iter().filter(|s| !n.contains(s)));
            }
            if caps.delete_tags && !removed.is_empty() {
                bulks.push(Call::DeleteTags {
                    tags: removed.into_iter().collect(),
                    ids: Vec::new(),
                });
            }
            if caps.append_tag {
                bulks.extend(added.into_iter().map(|tag| Call::AppendTag {
                    ids: Vec::new(),
                    tag,
                }));
            }
        }
        _ if caps.rename_tag => {
            // Each distinct string once: a large subtree repeats few strings over many bookmarks.
            let strings: BTreeSet<&String> = new
                .keys()
                .filter_map(|&id| pool.get(id))
                .flat_map(|b| &b.tags)
                .collect();
            let moves = rebases(pool, op);
            for s in strings {
                let Some(path) = TagPath::parse_stored(s) else {
                    continue;
                };
                // The last move that holds it wins.
                let to = moves
                    .iter()
                    .rev()
                    .find(|(from, _)| path.starts_with(from))
                    .map(|(from, to)| path.rebase(from, to).format());
                if let Some(to) = to.filter(|to| to != s) {
                    bulks.push(Call::RenameTag {
                        from: s.clone(),
                        to,
                        ids: Vec::new(),
                    });
                }
            }
        }
        _ => {}
    }

    // Keep a bulk call only if every bookmark it touches is in the edit and no case variant of
    // its strings exists anywhere in the pool (`/tags` folds case, spec §5), nor an earlier rename
    // made one of them: the server would rename that bookmark twice (D83).
    let mut holders: BTreeMap<&str, Vec<BookmarkId>> = BTreeMap::new();
    for (_, rec) in pool.records() {
        for s in &rec.tags {
            holders.entry(s).or_default().push(rec.id);
        }
    }
    let mut variants: BTreeMap<String, Vec<&str>> = BTreeMap::new();
    for &s in holders.keys() {
        variants.entry(fold(s)).or_default().push(s);
    }
    let mut renamed_to: BTreeSet<String> = BTreeSet::new();
    let appended: BTreeSet<String> = bulks
        .iter()
        .filter_map(|b| match b {
            Call::AppendTag { tag, .. } => Some(tag.clone()),
            _ => None,
        })
        .collect();
    let mut calls = Vec::new();
    let mut state: BTreeMap<BookmarkId, Vec<String>> =
        new.keys().map(|&id| (id, old(id))).collect();
    for mut b in bulks {
        let mut touched: Vec<BookmarkId> = Vec::new();
        let mut safe = true;
        if !matches!(b, Call::AppendTag { .. }) {
            let strings: BTreeSet<&str> = b.strings().into_iter().map(String::as_str).collect();
            let ids: BTreeSet<BookmarkId> = strings
                .iter()
                .filter_map(|s| holders.get(s))
                .flatten()
                .copied()
                .collect();
            safe = strings.iter().all(|s| {
                let f = fold(s);
                !renamed_to.contains(&f)
                    && variants
                        .get(&f)
                        .is_none_or(|v| v.iter().all(|x| strings.contains(x)))
            }) && ids.iter().all(|id| new.contains_key(id));
            touched.extend(ids);
        }
        if let Call::AppendTag { tag: t, .. } = &b {
            touched = new
                .iter()
                .filter(|(id, n)| {
                    let o = old(**id);
                    // The appends alone bring the bookmark to its new tags.
                    !o.iter().any(|s| fold(s) == fold(t))
                        && n.contains(t)
                        && o.iter().all(|s| n.contains(s))
                        && n.iter()
                            .filter(|s| !o.contains(s))
                            .all(|s| appended.contains(s))
                })
                .map(|(id, _)| *id)
                .collect();
        }
        if !safe || touched.is_empty() {
            continue;
        }
        touched.sort();
        for id in &touched {
            let s = state
                .get_mut(id)
                .expect("touched bookmarks are in the edit");
            *s = b.effect(s);
        }
        if let Call::RenameTag { to, .. } = &b {
            renamed_to.insert(fold(to));
        }
        b.set_ids(touched);
        calls.push(b);
    }

    // End states for every bookmark the bulk calls do not already bring to the edit's tags.
    for (id, n) in &new {
        let s = &state[id];
        let as_set = |v: &[String]| v.iter().cloned().collect::<BTreeSet<_>>();
        let dup_free = as_set(s).len() == s.len();
        if !(dup_free && as_set(s) == as_set(n)) {
            calls.push(Call::Update {
                id: *id,
                tags: (*n).clone(),
            });
        }
    }
    if let Some(f) = &edit.fields
        && let Some(b) = pool.get(f.id)
    {
        // Only what differs, so a field changed elsewhere since is not written back (D82).
        let changed = |new: &String, old: &String| (new != old).then(|| new.clone());
        calls.push(Call::Edit {
            id: f.id,
            title: changed(&f.title, &b.title),
            link: changed(&f.link, &b.link),
            note: changed(&f.note, &b.note),
        });
    }
    if let Some(n) = &edit.created {
        calls.push(Call::Create {
            bookmark: n.clone(),
        });
    }
    calls.extend(edit.deleted.iter().map(|&id| Call::Delete { id }));
    if !edit.entries.is_empty() || !edit.queries.is_empty() || edit.setting.is_some() {
        calls.insert(0, Call::Catalog);
    }
    calls
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ops::plan;
    use crate::pool::tests::{bm, p};

    const RD: Caps = Caps {
        append_tag: true,
        rename_tag: true,
        delete_tags: true,
    };

    fn calls(pool: &Pool, op: Op, caps: Caps) -> Vec<Call> {
        let edit = plan(pool, &op).unwrap();
        plan_calls(caps, pool, &op, &edit)
    }

    fn upd(id: BookmarkId, tags: &[&str]) -> Call {
        Call::Update {
            id,
            tags: tags.iter().map(|s| s.to_string()).collect(),
        }
    }

    fn sv(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn rename_is_one_call_per_string() {
        let pool = Pool::load(
            [
                bm(1, &["/dev/rust", "/dev/rust/wasm"]),
                bm(2, &["/dev/rust"]),
                bm(3, &["/dev"]),
            ],
            [],
        );
        let c = calls(
            &pool,
            Op::Rename {
                tag: p("/dev/rust"),
                name: "rs".into(),
            },
            RD,
        );
        assert_eq!(
            c,
            [
                Call::RenameTag {
                    from: "/dev/rust".into(),
                    to: "/dev/rs".into(),
                    ids: vec![1, 2]
                },
                Call::RenameTag {
                    from: "/dev/rust/wasm".into(),
                    to: "/dev/rs/wasm".into(),
                    ids: vec![1]
                },
            ]
        );
        assert_eq!(cost(&c), 2);
    }

    #[test]
    fn case_variant_goes_per_bookmark() {
        let pool = Pool::load(
            [
                bm(1, &["/dev/rust", "/dev/rust/wasm"]),
                bm(2, &["/dev/rust"]),
                bm(4, &["/Dev/Rust"]),
            ],
            [],
        );
        let c = calls(
            &pool,
            Op::Rename {
                tag: p("/dev/rust"),
                name: "rs".into(),
            },
            RD,
        );
        assert_eq!(
            c,
            [
                Call::RenameTag {
                    from: "/dev/rust/wasm".into(),
                    to: "/dev/rs/wasm".into(),
                    ids: vec![1]
                },
                upd(1, &["/dev/rs", "/dev/rs/wasm"]),
                upd(2, &["/dev/rs"]),
            ]
        );
        // Delete tag: `/tags` would also strip `Dev/Rust` from bookmark 4.
        let c = calls(
            &pool,
            Op::DeleteTag {
                tag: p("/dev/rust"),
            },
            RD,
        );
        assert!(
            c.iter()
                .all(|c| matches!(c, Call::Update { .. } | Call::Catalog)),
            "{c:?}"
        );
        // A variant on a bookmark inside the edit also goes per bookmark (spec §5).
        let pool = Pool::load([bm(1, &["/a/x", "/A/x"]), bm(2, &["/a/x"])], []);
        let c = calls(&pool, Op::DeleteTag { tag: p("/a") }, RD);
        assert_eq!(c, [upd(1, &["/A/x"]), upd(2, &[])]);
    }

    #[test]
    fn merge_onto_a_carried_tag_sets_the_end_state() {
        let pool = Pool::load([bm(1, &["/a", "/b"]), bm(2, &["/a"])], []);
        let c = calls(
            &pool,
            Op::Merge {
                from: p("/a"),
                into: p("/b"),
            },
            RD,
        );
        assert_eq!(
            c,
            [
                Call::RenameTag {
                    from: "/a".into(),
                    to: "/b".into(),
                    ids: vec![1, 2]
                },
                upd(1, &["/b"])
            ]
        );
    }

    #[test]
    fn link_folder_appends_each_path() {
        let pool = Pool::load(
            [
                bm(1, &["/a"]),
                bm(2, &["/a/b"]),
                bm(3, &["/a/b", "/a"]),
                bm(4, &["/a", "/t/A"]),
            ],
            [],
        );
        let c = calls(
            &pool,
            Op::LinkFolder {
                tag: p("/a"),
                parent: Some(p("/t")),
            },
            RD,
        );
        // 4 carries `t/A`, a case variant of `t/a`, so it is updated on its own.
        assert_eq!(
            c,
            [
                Call::AppendTag {
                    ids: vec![1, 3],
                    tag: "/t/a".into()
                },
                Call::AppendTag {
                    ids: vec![2, 3],
                    tag: "/t/a/b".into()
                },
                upd(4, &["/a", "/t/A", "/t/a"])
            ]
        );
    }

    #[test]
    fn copy_is_one_bulk_append() {
        let pool = Pool::load(
            [
                bm(1, &["/x"]),
                bm(2, &[]),
                bm(3, &["/Web"]),
                bm(4, &["/web"]),
            ],
            [],
        );
        let c = calls(
            &pool,
            Op::AddTag {
                ids: vec![1, 2, 3, 4],
                tag: p("/web"),
            },
            RD,
        );
        // 4 already has it; 3 carries a case variant, so it is updated on its own.
        assert_eq!(
            c,
            [
                Call::AppendTag {
                    ids: vec![1, 2],
                    tag: "/web".into()
                },
                upd(3, &["/Web", "/web"])
            ]
        );
        let c = calls(
            &pool,
            Op::AddTag {
                ids: vec![1, 2],
                tag: p("/web"),
            },
            Caps::default(),
        );
        assert_eq!(
            c,
            [upd(1, &["/x", "/web"]), upd(2, &["/web"])],
            "Unsupported: per-bookmark fallback"
        );
    }

    #[test]
    fn remove_is_bulk_only_from_every_member() {
        let pool = Pool::load([bm(1, &["/x", "/t"]), bm(2, &["/t"]), bm(3, &["/y"])], []);
        let c = calls(
            &pool,
            Op::RemoveTag {
                ids: vec![1, 2],
                tag: p("/t"),
            },
            RD,
        );
        assert_eq!(
            c[1..],
            [Call::DeleteTags {
                tags: sv(&["/t"]),
                ids: vec![1, 2]
            }]
        );
        assert_eq!(c[0], Call::Catalog, "t empties: its catalog entry");
        assert_eq!(cost(&c), 3);
        let c = calls(
            &pool,
            Op::RemoveTag {
                ids: vec![1],
                tag: p("/t"),
            },
            RD,
        );
        assert_eq!(c, [upd(1, &["/x"])]);
    }

    #[test]
    fn move_delete_tag_and_bookmarks() {
        let pool = Pool::load(
            [
                bm(1, &["/a/x", "/k"]),
                bm(2, &["/a/x"]),
                bm(3, &["/a//y", "/k"]),
            ],
            [],
        );
        let c = calls(
            &pool,
            Op::MoveTag {
                ids: vec![1, 2],
                from: Some(p("/a/x")),
                to: p("/b"),
            },
            RD,
        );
        assert_eq!(c, [Call::Catalog, upd(1, &["/b", "/k"]), upd(2, &["/b"])]);
        let c = calls(&pool, Op::DeleteTag { tag: p("/a") }, RD);
        assert_eq!(
            c,
            [Call::DeleteTags {
                tags: sv(&["/a//y", "/a/x"]),
                ids: vec![1, 2, 3]
            }]
        );
        let c = calls(&pool, Op::DeleteTag { tag: p("/a") }, Caps::default());
        assert_eq!(c, [upd(1, &["/k"]), upd(2, &[]), upd(3, &["/k"])]);
        let c = calls(&pool, Op::DeleteBookmarks { ids: vec![2] }, RD);
        assert_eq!(c, [Call::Delete { id: 2 }], "/a/x keeps bookmark 1");
        let c = calls(&pool, Op::DeleteBookmarks { ids: vec![3] }, RD);
        assert_eq!(
            c,
            [Call::Catalog, Call::Delete { id: 3 }],
            "/a/y empties: its catalog entry"
        );
        let c = calls(
            &pool,
            Op::CreateTag {
                tag: p("/new"),
                description: None,
            },
            RD,
        );
        assert_eq!((c.as_slice(), cost(&c)), ([Call::Catalog].as_slice(), 2));
    }

    /// Raindrop as the M0 probe saw it: `/tags` and bulk calls act on every bookmark, matching
    /// case-insensitively.
    fn server(tags: &mut BTreeMap<BookmarkId, Vec<String>>, call: &Call) {
        let folds = |a: &str, b: &str| fold(a) == fold(b);
        match call {
            Call::Catalog | Call::Edit { .. } | Call::Create { .. } => {}
            Call::Update { id, tags: t } => *tags.get_mut(id).unwrap() = t.clone(),
            Call::Delete { id } => {
                tags.remove(id);
            }
            Call::AppendTag { ids, tag } => {
                for id in ids {
                    let v = tags.get_mut(id).unwrap();
                    if !v.contains(tag) {
                        v.push(tag.clone());
                    }
                }
            }
            Call::RenameTag { from, to, .. } => {
                for v in tags.values_mut() {
                    for s in v.iter_mut().filter(|s| folds(s, from)) {
                        *s = to.clone();
                    }
                }
            }
            Call::DeleteTags { tags: d, .. } => {
                for v in tags.values_mut() {
                    v.retain(|s| !d.iter().any(|t| folds(s, t)));
                }
            }
        }
    }

    proptest::proptest! {
        #![proptest_config(proptest::prelude::ProptestConfig::with_cases(24))]
        #[test]
        fn calls_reach_the_edit(seed in 1u64..100_000, n in 2usize..80, rd in proptest::bool::ANY) {
            let mut pool = Pool::load(crate::pool::tests::synthetic(n, seed), []);
            let mut s = seed | 1;
            let mut r = move |m: usize| {
                s ^= s << 13; s ^= s >> 7; s ^= s << 17;
                (s % m.max(1) as u64) as usize
            };
            let caps = if rd { RD } else { Caps::default() };
            for _ in 0..80 {
                let op = crate::ops::tests::random_op(&pool, &mut r);
                let Ok(edit) = plan(&pool, &op) else { continue };
                let calls = plan_calls(caps, &pool, &op, &edit);
                let mut srv: BTreeMap<BookmarkId, Vec<String>> =
                    pool.records().map(|(_, b)| (b.id, b.tags.clone())).collect();
                for c in &calls {
                    server(&mut srv, c);
                }
                crate::ops::apply(&mut pool, &edit);
                let want: BTreeMap<BookmarkId, BTreeSet<String>> =
                    pool.records().map(|(_, b)| (b.id, b.tags.iter().cloned().collect())).collect();
                let got: BTreeMap<BookmarkId, BTreeSet<String>> =
                    srv.into_iter().map(|(id, v)| (id, v.into_iter().collect())).collect();
                proptest::prop_assert_eq!(got, want, "{:?} -> {:?}", op, calls);
                proptest::prop_assert_eq!(calls.contains(&Call::Catalog), !edit.entries.is_empty());
            }
        }
    }

    /// Checks that the calls for `op` bring the server to the edit's tags.
    fn reaches(pool: &Pool, op: &Op, caps: Caps) -> Result<(), String> {
        let Ok(edit) = plan(pool, op) else {
            return Ok(());
        };
        let calls = plan_calls(caps, pool, op, &edit);
        let mut srv: BTreeMap<BookmarkId, Vec<String>> = pool
            .records()
            .map(|(_, b)| (b.id, b.tags.clone()))
            .collect();
        for c in &calls {
            // The cache applies a bulk call to the ids it names, the server to every match.
            if let Call::RenameTag { ids, .. } | Call::DeleteTags { ids, .. } = c {
                let hit: Vec<BookmarkId> = srv
                    .iter()
                    .filter(|(_, v)| v.iter().any(|s| c.matches(s)))
                    .map(|(id, _)| *id)
                    .collect();
                if hit != *ids {
                    return Err(format!("{op:?}: {c:?} hits {hit:?}"));
                }
            }
            server(&mut srv, c);
        }
        let mut after = pool.clone();
        crate::ops::apply(&mut after, &edit);
        for (_, b) in after.records() {
            let set = |v: &[String]| v.iter().cloned().collect::<BTreeSet<_>>();
            if set(&srv[&b.id]) != set(&b.tags) {
                return Err(format!(
                    "{op:?} -> {calls:?}: {:?} is {:?}",
                    b.tags, srv[&b.id]
                ));
            }
        }
        Ok(())
    }

    /// D83: a merge out of a repeated segment renames onto a string a later call renames.
    #[test]
    fn chained_renames_stay_apart() {
        let pool = Pool::load([bm(1, &["/x/a/b"]), bm(2, &["/x/a/a/b"])], []);
        let merge = Op::Merge {
            from: p("/x/a"),
            into: p("/x"),
        };
        reaches(&pool, &merge, RD).unwrap();
    }

    fn small_path() -> impl proptest::strategy::Strategy<Value = TagPath> {
        use proptest::prelude::*;
        prop::collection::vec(prop::sample::select(vec!["a", "A", "b"]), 0..5).prop_map(|v| match v
            .is_empty()
        {
            true => TagPath::plain("a"),
            false => TagPath::new(v).unwrap(),
        })
    }

    proptest::proptest! {
        #![proptest_config(proptest::prelude::ProptestConfig::with_cases(1500))]
        /// The same over few segments, so paths repeat and nest, with an undo and a group (D83).
        #[test]
        fn calls_reach_the_edit_when_segments_repeat(
            rows in proptest::collection::vec(proptest::collection::vec(small_path(), 0..3), 1..8),
            (from, to, third) in (small_path(), small_path(), small_path()),
        ) {
            let pool = Pool::load(rows.iter().enumerate().map(|(i, t)| {
                let t: Vec<String> = t.iter().map(TagPath::format).collect();
                bm(i as i64 + 1, &t.iter().map(String::as_str).collect::<Vec<_>>())
            }), []);
            let reparent = |tag: &TagPath, parent: Option<TagPath>| Op::Reparent { tag: tag.clone(), parent };
            let ops = [
                Op::Merge { from: from.clone(), into: to.clone() },
                reparent(&from, None),
                reparent(&from, Some(to.clone())),
                Op::Rename { tag: from.clone(), name: to.last().into() },
                Op::RenameKeyword { name: "a".into(), to: to.last().into() },
                Op::RenameKeyword { name: "b".into(), to: "c".into() },
                Op::DeleteTag { tag: from.clone() },
                Op::LinkFolder { tag: from.clone(), parent: Some(to.clone()) },
                Op::Group { ops: vec![reparent(&from, Some(to.clone())), reparent(&third, Some(to))] },
            ];
            for op in &ops {
                let r = reaches(&pool, op, RD);
                proptest::prop_assert!(r.is_ok(), "{}", r.unwrap_err());
                let Ok(edit) = plan(&pool, op) else { continue };
                let Some(record) = crate::ops::Record::capture(&pool, op, &edit) else { continue };
                let mut after = pool.clone();
                crate::ops::apply(&mut after, &edit);
                let r = reaches(&after, &Op::Restore { record: record.into(), undo: true }, RD);
                proptest::prop_assert!(r.is_ok(), "undo: {}", r.unwrap_err());
            }
        }
    }

    /// D98: run with `cargo test --release -- --ignored --nocapture large_move`.
    #[test]
    #[ignore = "a timing, not a check"]
    fn large_move_time() {
        let pool = Pool::load(
            (0..10_000).map(|i| {
                let tags = [
                    format!("/t{}/s{}/u{}", i % 11, i % 9, i % 7),
                    if i == 0 {
                        "/all".into()
                    } else {
                        format!("/t{}/v{}", (i + 1) % 11, i % 97)
                    },
                ];
                bm(i + 1, &[&tags[0], &tags[1]])
            }),
            [],
        );
        let ops = (0..11)
            .map(|i| Op::Reparent {
                tag: p(&format!("/t{i}")),
                parent: Some(p("/all")),
            })
            .collect();
        let op = Op::Group { ops };
        let t = std::time::Instant::now();
        let edit = plan(&pool, &op).unwrap();
        let planned = t.elapsed();
        let calls = plan_calls(RD, &pool, &op, &edit);
        println!(
            "plan {planned:?}, plan_calls {:?}, {} calls",
            t.elapsed() - planned,
            calls.len()
        );
    }

    #[test]
    fn call_requests() {
        let b = Backend::Raindrop;
        assert_eq!(b.request(&Call::Catalog), None);
        let r = b.request(&upd(5, &["a b"])).unwrap().unwrap();
        assert_eq!((r.method, r.path.as_str()), (Method::Put, "/raindrop/5"));
        assert_eq!(r.body, Some(json!({ "tags": ["a b"] })));
        assert_eq!(r.bucket(), Bucket::General);
        let r = b
            .request(&Call::RenameTag {
                from: "/a".into(),
                to: "/b".into(),
                ids: vec![],
            })
            .unwrap()
            .unwrap();
        assert_eq!(r.bucket(), Bucket::Tags);
        let w = b.catalog_write(9, "{}");
        assert_eq!(w.body, Some(json!({ "note": "{}" })));
        let n = NewBookmark {
            link: "https://x.dev".into(),
            collection: -1,
            ..Default::default()
        };
        assert_eq!(
            b.create(&n).body,
            Some(
                json!({ "link": "https://x.dev", "collection": { "$id": -1 }, "pleaseParse": {} })
            )
        );
    }
}
