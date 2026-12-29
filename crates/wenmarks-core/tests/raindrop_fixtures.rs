//! Raindrop fixtures from the M0 probe (`tests/fixtures/raindrop/`): for each capability, the
//! planned request equals the recorded one and the recorded response parses.
//!
//! Not used: `tags.json` (`GET /tags/0`, no capability needs it) and `raindrops-search-tag.json`
//! beyond parsing (no capability searches by tag). No fixture records `PUT /raindrop/{id}`;
//! `update` is checked by hand in `backend::tests`.

use std::collections::BTreeMap;

use serde_json::Value;
use wenmarks_core::backend::{Backend, BackendError, Method, NewBookmark, Request, Response};
use wenmarks_core::catalog::CATALOG_LINK;

struct Fixture {
    endpoint: String,
    query: BTreeMap<String, String>,
    request: Value,
    response: Response,
}

fn load(name: &str) -> Fixture {
    let path = format!(
        "{}/tests/fixtures/raindrop/{name}.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let v: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let text = |v: &Value| {
        v.as_str()
            .map(str::to_string)
            .unwrap_or_else(|| v.to_string())
    };
    Fixture {
        endpoint: v["endpoint"].as_str().unwrap().to_string(),
        query: v["query"]
            .as_object()
            .unwrap()
            .iter()
            .map(|(k, v)| (k.clone(), text(v)))
            .collect(),
        request: v["request"].clone(),
        response: Response {
            status: v["status"].as_u64().unwrap() as u16,
            headers: v["headers"]
                .as_object()
                .unwrap()
                .iter()
                .map(|(k, v)| (k.clone(), text(v)))
                .collect(),
            body: v["body"].to_string(),
        },
    }
}

/// The planned request matches the fixture: method, the path pattern, every recorded query
/// parameter, and the body.
fn same(f: &Fixture, r: &Request, path: &str) {
    let method = f.endpoint.split(' ').next().unwrap();
    assert_eq!(
        serde_json::to_value(r.method).unwrap(),
        method,
        "{}",
        f.endpoint
    );
    assert_eq!(r.path, path, "{}", f.endpoint);
    for (k, v) in &f.query {
        assert!(
            r.query.contains(&(k.clone(), v.clone())),
            "{}: {k}={v} in {:?}",
            f.endpoint,
            r.query
        );
    }
    assert_eq!(
        r.body.clone().unwrap_or(Value::Null),
        f.request,
        "{}",
        f.endpoint
    );
}

const RD: Backend = Backend::Raindrop;

#[test]
fn lists() {
    let f = load("raindrops-page");
    same(&f, &RD.list_page(0), "/raindrops/0");
    let page = RD.parse_page(&f.response).unwrap();
    assert_eq!(page.items.len(), 2);
    assert_eq!(page.count, Some(2));
    let b = &page.items[1];
    assert_eq!(
        (b.id, b.collection, b.tags.clone()),
        (1003, -1, vec!["T1".to_string(), "t2/t3/t4".into()])
    );
    assert_eq!(b.last_update, "2026-12-17T03:31:49.507Z");
    assert_eq!(RD.parse_ids(&f.response).unwrap(), [1000, 1003]);
    assert_eq!(RD.list_ids(0), RD.list_page(0));

    let f = load("raindrops-delta");
    same(
        &f,
        &RD.list_changed_since(0, "2026-12-16", 0),
        "/raindrops/0",
    );
    assert!(!RD.parse_page(&f.response).unwrap().items.is_empty());

    let f = load("raindrops-trash-delta");
    same(
        &f,
        &RD.list_changed_since(-99, "2026-12-16", 0),
        "/raindrops/-99",
    );
    let trashed = RD.parse_page(&f.response).unwrap();
    assert!(trashed.items.iter().all(|b| b.collection == -99));

    // Tag strings come back exactly as stored: spaces, `\/`, `\\`.
    let f = load("raindrops-search-tag");
    let tags = &RD.parse_page(&f.response).unwrap().items[0].tags;
    assert!(tags.contains(&"wenmarks-probe/c d".to_string()));
    assert!(tags.contains(&"wenmarks-probe/X\\/Y".to_string()));
    assert!(tags.contains(&"wenmarks-probe/back\\\\slash".to_string()));
}

#[test]
fn single_bookmarks() {
    let f = load("raindrop-get");
    same(&f, &RD.get(1005), "/raindrop/1005");
    let b = RD.parse_item(&f.response).unwrap();
    assert_eq!(b.id, 1005);
    assert!(b.tags.contains(&"wenmarks-probe/I\\/O".to_string()));

    let f = load("raindrop-get-trashed");
    assert_eq!(RD.parse_item(&f.response).unwrap().collection, -99);

    let f = load("raindrop-delete");
    same(&f, &RD.delete(1007), "/raindrop/1007");
    assert_eq!(RD.parse_item(&f.response).unwrap().collection, -99);

    // The meta raindrop is created without `pleaseParse` (spec §4.1).
    let f = load("raindrop-create");
    let new = NewBookmark {
        link: CATALOG_LINK.into(),
        title: "wenmarks-probe M1".into(),
        collection: 1157,
        ..Default::default()
    };
    same(&f, &RD.create(&new), "/raindrop");
    let b = RD.parse_item(&f.response).unwrap();
    assert_eq!((b.id, b.link.as_str()), (1002, CATALOG_LINK));
    assert_eq!(RD.catalog_read(1002), RD.get(1002));
}

#[test]
fn tag_calls() {
    let f = load("raindrops-bulk-update");
    same(
        &f,
        &RD.append_tag(&[1159, 1160], "wenmarks-probe/bulk0")
            .unwrap(),
        "/raindrops/0",
    );
    assert_eq!(RD.parse_ok(&f.response).unwrap()["modified"], 2);

    let f = load("tags-rename");
    same(
        &f,
        &RD.rename_tag("wenmarks-probe/a b", "wenmarks-probe/c d")
            .unwrap(),
        "/tags/0",
    );
    RD.parse_ok(&f.response).unwrap();

    let f = load("tags-delete");
    same(
        &f,
        &RD.delete_tags(&["wenmarks-probe/del".into()]).unwrap(),
        "/tags/0",
    );
    RD.parse_ok(&f.response).unwrap();
}

#[test]
fn collections() {
    let [roots, children] = RD.collections();
    let f = load("collections");
    same(&f, &roots, "/collections");
    assert!(RD.parse_collections(&f.response).unwrap().is_empty());
    let f = load("collections-childrens");
    same(&f, &children, "/collections/childrens");
    let f = load("collection-create");
    same(&f, &RD.create_collection("wenmarks-probe"), "/collection");
    assert_eq!(
        RD.parse_collection(&f.response).unwrap().title,
        "wenmarks-probe"
    );
    let f = load("collection-delete");
    RD.parse_ok(&f.response).unwrap();

    let nested = Response {
        status: 200,
        body: r#"{"result":true,"items":[{"_id":7,"title":"Sub","parent":{"$id":3}}]}"#.into(),
        ..Default::default()
    };
    let c = &RD.parse_collections(&nested).unwrap()[0];
    assert_eq!((c.id, c.parent), (7, Some(3)));
}

#[test]
fn rate_limits_and_errors() {
    let f = load("raindrops-page");
    let l = RD.rate_limit(&f.response).unwrap();
    assert_eq!((l.limit, l.remaining, l.reset), (240, 229, 1797495289));

    let f = load("429-handwritten");
    let e = RD.parse_page(&f.response).unwrap_err();
    assert_eq!(
        e,
        BackendError::RateLimited {
            reset: Some(1797493767)
        }
    );
    assert_eq!(RD.rate_limit(&f.response).unwrap().remaining, 0);

    let bad = |status: u16, body: &str| {
        RD.parse_page(&Response {
            status,
            body: body.into(),
            ..Default::default()
        })
        .unwrap_err()
    };
    let e = bad(200, "<html>oops</html>");
    assert!(matches!(e, BackendError::Malformed { .. }));
    assert!(
        e.message().starts_with("看不懂 Raindrop 的回應"),
        "{}",
        e.message()
    );
    assert!(matches!(
        bad(200, r#"{"result":true,"items":[{"_id":1}]}"#),
        BackendError::Malformed { .. }
    ));
    assert!(matches!(
        bad(
            200,
            r#"{"result":true,"items":[{"_id":1,"link":"x","collection":{"$id":1},"tags":[3]}]}"#
        ),
        BackendError::Malformed { .. }
    ));
    assert_eq!(bad(401, ""), BackendError::Unauthorized);
    assert_eq!(
        bad(401, "").message(),
        wenmarks_core::strings::banner_token_rejected()
    );
    assert_eq!(
        bad(200, r#"{"result":false,"errorMessage":"nope"}"#),
        BackendError::Failed {
            message: "nope".into()
        }
    );
    assert_eq!(
        bad(500, ""),
        BackendError::Status {
            status: 500,
            message: String::new()
        }
    );
    assert_eq!(serde_json::to_value(Method::Delete).unwrap(), "DELETE");
}
