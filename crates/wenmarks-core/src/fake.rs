//! An in-memory Raindrop for tests, as the M0 probe saw it: `/tags` and bulk calls fold case and
//! act on every collection, a move to trash bumps `lastUpdate`, `lastUpdate:>D` lists days after
//! `D`. Failures are injected per request.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::backend::{Method, Request, Response};
use crate::path::fold;
use crate::record::{BookmarkId, CollectionId};
use crate::sync::civil_from_days;

#[derive(Clone, Debug)]
pub struct Item {
    pub link: String,
    pub title: String,
    pub note: String,
    pub tags: Vec<String>,
    pub collection: CollectionId,
    pub created: String,
    pub last_update: String,
}

#[derive(Debug, Default)]
pub struct Server {
    pub items: BTreeMap<BookmarkId, Item>,
    pub collections: BTreeMap<CollectionId, (String, Option<CollectionId>)>,
    /// Seconds since 2026-12-17T00:00:00Z.
    pub clock: i64,
    next_id: i64,
    /// Statuses to answer with instead of serving, by request position in `log`.
    pub fail_at: BTreeMap<usize, u16>,
    /// Request positions served whose response is lost: the change applies, the client sees 500.
    pub lost_at: BTreeSet<usize>,
    /// What a search shows instead of `items`, once [`Server::lag`] was called.
    listed: Option<BTreeMap<BookmarkId, Item>>,
    /// The listing without a search lags too: never seen on Raindrop, but the cache must stand it.
    pub lag_all: bool,
    pub log: Vec<Request>,
}

fn iso(t: i64) -> String {
    let days = 20_804 + t.div_euclid(86_400); // 2026-12-17
    let (y, m, d) = civil_from_days(days);
    let s = t.rem_euclid(86_400);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.000Z",
        s / 3600,
        s / 60 % 60,
        s % 60
    )
}

impl Server {
    pub fn new() -> Self {
        Server {
            next_id: 1000,
            ..Default::default()
        }
    }

    pub fn now(&self) -> String {
        iso(self.clock)
    }

    /// Moves the clock on by `secs`.
    pub fn tick(&mut self, secs: i64) {
        self.clock += secs;
    }

    /// Searches answer with the bookmarks as they are now; reads by id and the listing without a
    /// search stay current. Raindrop's search was seen minutes behind (D107).
    pub fn lag(&mut self) {
        self.listed = Some(self.items.clone());
    }

    fn id(&mut self) -> i64 {
        self.next_id += 1;
        self.next_id
    }

    pub fn add(&mut self, tags: &[&str], collection: CollectionId) -> BookmarkId {
        let id = self.id();
        self.tick(1);
        let item = Item {
            link: format!("https://example.com/{id}"),
            title: format!("t{id}"),
            note: String::new(),
            tags: tags.iter().map(|s| s.to_string()).collect(),
            collection,
            created: self.now(),
            last_update: self.now(),
        };
        self.items.insert(id, item);
        id
    }

    pub fn add_collection(&mut self, title: &str) -> CollectionId {
        let id = self.id();
        self.collections.insert(id, (title.into(), None));
        id
    }

    /// Changes an item as another device would.
    pub fn edit(&mut self, id: BookmarkId, f: impl FnOnce(&mut Item)) {
        self.tick(1);
        let now = self.now();
        let it = self.items.get_mut(&id).unwrap();
        f(it);
        it.last_update = now;
    }

    pub fn tags(&self, id: BookmarkId) -> Vec<String> {
        self.items[&id].tags.clone()
    }

    fn json(&self, id: BookmarkId) -> Value {
        Self::json_of(id, &self.items[&id])
    }

    fn json_of(id: BookmarkId, it: &Item) -> Value {
        json!({
            "_id": id, "link": it.link, "title": it.title, "excerpt": "", "note": it.note,
            "type": "link", "tags": it.tags, "removed": it.collection == -99,
            "collection": { "$ref": "collections", "$id": it.collection, "oid": it.collection },
            "created": it.created, "lastUpdate": it.last_update, "domain": "example.com",
            "cover": "", "collectionId": it.collection,
        })
    }

    fn ok(body: Value) -> Response {
        let headers = [
            ("x-ratelimit-limit", "240"),
            ("x-ratelimit-remaining", "200"),
            ("x-ratelimit-reset", "1797495289"),
        ];
        Response {
            status: 200,
            headers: headers
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
            body: body.to_string(),
        }
    }

    fn err(status: u16) -> Response {
        Response {
            status,
            headers: [("x-ratelimit-reset".to_string(), "1797495289".to_string())].into(),
            body: json!({ "result": false, "errorMessage": "injected" }).to_string(),
        }
    }

    fn touch(&mut self, ids: &[BookmarkId], f: impl Fn(&mut Vec<String>)) {
        for id in ids {
            let mut t = self.items[id].tags.clone();
            f(&mut t);
            if t != self.items[id].tags {
                self.tick(1);
                let now = self.now();
                let it = self.items.get_mut(id).unwrap();
                it.tags = t;
                it.last_update = now;
            }
        }
    }

    pub fn handle(&mut self, r: &Request) -> Response {
        let n = self.log.len();
        self.log.push(r.clone());
        if let Some(s) = self.fail_at.remove(&n) {
            return Self::err(s);
        }
        if self.lost_at.remove(&n) {
            self.serve(r);
            return Self::err(500);
        }
        self.serve(r)
    }

    fn serve(&mut self, r: &Request) -> Response {
        let q: BTreeMap<&str, &str> = r
            .query
            .iter()
            .map(|(k, v)| (k.as_str(), v.as_str()))
            .collect();
        let body = r.body.clone().unwrap_or(Value::Null);
        let parts: Vec<&str> = r.path.trim_start_matches('/').split('/').collect();
        let strs = |v: &Value| -> Vec<String> {
            v.as_array()
                .unwrap()
                .iter()
                .map(|s| s.as_str().unwrap().to_string())
                .collect()
        };
        match (r.method, parts.as_slice()) {
            (Method::Get, ["collections"]) => {
                let items: Vec<Value> = self
                    .collections
                    .iter()
                    .filter(|(_, (_, p))| p.is_none())
                    .map(|(id, (t, _))| json!({ "_id": id, "title": t }))
                    .collect();
                Self::ok(json!({ "result": true, "items": items }))
            }
            (Method::Get, ["collections", "childrens"]) => {
                let items: Vec<Value> = self
                    .collections
                    .iter()
                    .filter_map(|(id, (t, p))| {
                        p.map(|p| json!({ "_id": id, "title": t, "parent": { "$id": p } }))
                    })
                    .collect();
                Self::ok(json!({ "result": true, "items": items }))
            }
            (Method::Post, ["collection"]) => {
                let id = self.add_collection(body["title"].as_str().unwrap());
                Self::ok(json!({ "result": true, "item": { "_id": id, "title": body["title"] } }))
            }
            (Method::Get, ["raindrops", c]) => {
                let c: i64 = c.parse().unwrap();
                let after = q.get("search").and_then(|s| s.strip_prefix("lastUpdate:>"));
                let all = self
                    .listed
                    .as_ref()
                    .filter(|_| after.is_some() || self.lag_all)
                    .unwrap_or(&self.items);
                let mut ids: Vec<BookmarkId> = all
                    .iter()
                    .filter(|(_, it)| match c {
                        0 => it.collection != -99,
                        c => it.collection == c,
                    })
                    .filter(|(_, it)| after.is_none_or(|d| &it.last_update[..10] > d))
                    .map(|(id, _)| *id)
                    .collect();
                if q.get("sort") == Some(&"-created") {
                    ids.sort_by(|a, b| all[b].created.cmp(&all[a].created));
                }
                if q.get("sort") == Some(&"-lastUpdate") {
                    ids.sort_by(|a, b| all[b].last_update.cmp(&all[a].last_update));
                }
                let per: usize = q["perpage"].parse().unwrap();
                let page: usize = q.get("page").map_or(0, |p| p.parse().unwrap());
                let items: Vec<Value> = ids
                    .iter()
                    .skip(page * per)
                    .take(per)
                    .map(|id| Self::json_of(*id, &all[id]))
                    .collect();
                Self::ok(json!({ "result": true, "items": items, "count": ids.len() }))
            }
            (Method::Get, ["raindrop", id]) => {
                let id: i64 = id.parse().unwrap();
                if !self.items.contains_key(&id) {
                    return Self::err(404);
                }
                Self::ok(json!({ "result": true, "item": self.json(id) }))
            }
            (Method::Post, ["raindrop"]) => {
                let id = self.id();
                self.tick(1);
                let s = |k: &str| body[k].as_str().unwrap_or("").to_string();
                let item = Item {
                    link: s("link"),
                    title: s("title"),
                    note: s("note"),
                    tags: body.get("tags").map(strs).unwrap_or_default(),
                    collection: body["collection"]["$id"].as_i64().unwrap(),
                    created: self.now(),
                    last_update: self.now(),
                };
                self.items.insert(id, item);
                Self::ok(json!({ "result": true, "item": self.json(id) }))
            }
            (Method::Put, ["raindrop", id]) => {
                let id: i64 = id.parse().unwrap();
                if !self.items.contains_key(&id) {
                    return Self::err(404);
                }
                self.edit(id, |it| {
                    if let Some(t) = body.get("tags") {
                        it.tags = strs(t);
                    }
                    if let Some(n) = body.get("note") {
                        it.note = n.as_str().unwrap().into();
                    }
                    if let Some(t) = body.get("title") {
                        it.title = t.as_str().unwrap().into();
                    }
                    if let Some(l) = body.get("link") {
                        it.link = l.as_str().unwrap().into();
                    }
                });
                Self::ok(json!({ "result": true, "item": self.json(id) }))
            }
            (Method::Delete, ["raindrop", id]) => {
                let id: i64 = id.parse().unwrap();
                match self.items.get(&id) {
                    None => return Self::err(404),
                    // Raindrop removes a bookmark already in the trash for good.
                    Some(it) if it.collection == -99 => {
                        self.items.remove(&id);
                        return Self::ok(json!({ "result": true }));
                    }
                    Some(_) => {}
                }
                self.edit(id, |it| it.collection = -99);
                Self::ok(json!({ "result": true, "item": self.json(id) }))
            }
            (Method::Put, ["raindrops", "0"]) => {
                let ids: Vec<i64> = body["ids"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|v| v.as_i64().unwrap())
                    .collect();
                let add = strs(&body["tags"]);
                self.touch(&ids, |t| {
                    for a in &add {
                        if !t.contains(a) {
                            t.push(a.clone());
                        }
                    }
                });
                Self::ok(json!({ "result": true, "matched": ids.len(), "modified": ids.len() }))
            }
            (Method::Put, ["tags", "0"]) => {
                let from = fold(&strs(&body["tags"])[0]);
                let to = body["replace"].as_str().unwrap().to_string();
                let ids: Vec<i64> = self.items.keys().copied().collect();
                self.touch(&ids, |t| {
                    for s in t.iter_mut().filter(|s| fold(s) == from) {
                        *s = to.clone();
                    }
                });
                Self::ok(json!({ "result": true }))
            }
            (Method::Delete, ["tags", "0"]) => {
                let del: Vec<String> = strs(&body["tags"]).iter().map(|s| fold(s)).collect();
                let ids: Vec<i64> = self.items.keys().copied().collect();
                self.touch(&ids, |t| t.retain(|s| !del.contains(&fold(s))));
                Self::ok(json!({ "result": true }))
            }
            _ => panic!("fake server: unhandled {r:?}"),
        }
    }
}
