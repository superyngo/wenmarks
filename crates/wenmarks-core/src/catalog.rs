//! The Tag catalog (spec §4.1): empty tags and tag descriptions, stored as JSON in the `note` of
//! the meta raindrop: `{ "version": 1, "tags": { "<escaped path>": { "description": "…" } },
//! "settings": { "lang": "…", "theme": "…" } }`. The account's language and theme (spec §8.10)
//! live in `settings`; a missing key means the default. A write keeps every key it does not change.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::path::TagPath;
use crate::strings::Lang;

/// The fixed link of the meta raindrop that holds the catalog (spec §4.1, M0 probe Q5).
pub const CATALOG_LINK: &str = "https://wenmarks.invalid/tag-catalog";
/// Title of the meta raindrop.
pub const CATALOG_TITLE: &str = "wenmarks tag catalog — do not delete";
/// Collection the meta raindrop lives in.
pub const CATALOG_COLLECTION: &str = "wenmarks";
/// Raindrop's `note` limit, in characters (UTF-16 code units, as JavaScript counts them).
pub const CATALOG_LIMIT: usize = 10_000;

/// One catalog entry. A tag with an entry exists even with no member (`pool.empty-tags`).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TagEntry {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// A theme the account chose (spec §8.10); none means 跟系統.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    Light,
    Dark,
}

/// The account's settings (spec §8.10). `None` is the default: 跟瀏覽器, 跟系統.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    #[serde(default)]
    pub lang: Option<Lang>,
    #[serde(default)]
    pub theme: Option<Theme>,
}

/// One setting change; `None` goes back to the default.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Setting {
    Lang(Option<Lang>),
    Theme(Option<Theme>),
}

impl Setting {
    pub fn apply(self, s: &mut Settings) {
        match self {
            Setting::Lang(l) => s.lang = l,
            Setting::Theme(t) => s.theme = t,
        }
    }

    fn entry(self) -> (&'static str, Option<Value>) {
        match self {
            Setting::Lang(l) => ("lang", l.map(|l| serde_json::to_value(l).expect("lang"))),
            Setting::Theme(t) => ("theme", t.map(|t| serde_json::to_value(t).expect("theme"))),
        }
    }
}

/// Saved queries by name (`view.derived`).
pub type Queries = BTreeMap<String, String>;

/// A parsed catalog: its entries, settings and saved queries.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Catalog {
    pub entries: BTreeMap<TagPath, TagEntry>,
    pub settings: Settings,
    pub queries: Queries,
}

/// The note as stored; keys this client does not know are kept as they are.
#[derive(Serialize, Deserialize)]
struct Json {
    version: u32,
    #[serde(default)]
    tags: BTreeMap<String, TagEntry>,
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    settings: Map<String, Value>,
    #[serde(default, skip_serializing_if = "Map::is_empty")]
    queries: Map<String, Value>,
    #[serde(flatten)]
    rest: Map<String, Value>,
}

impl Json {
    fn new() -> Self {
        Json {
            version: 1,
            tags: BTreeMap::new(),
            settings: Map::new(),
            queries: Map::new(),
            rest: Map::new(),
        }
    }

    fn read(note: &str) -> Result<Json, CatalogError> {
        if note.trim().is_empty() {
            return Ok(Json::new());
        }
        let j: Json =
            serde_json::from_str(note).map_err(|e| CatalogError::Malformed(e.to_string()))?;
        if j.version != 1 {
            return Err(CatalogError::Version(j.version));
        }
        Ok(j)
    }

    fn set(&mut self, setting: Setting) {
        match setting.entry() {
            (k, Some(v)) => self.settings.insert(k.into(), v),
            (k, None) => self.settings.remove(k),
        };
    }
}

/// Why a catalog `note` cannot be read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CatalogError {
    /// Not JSON of the expected shape.
    Malformed(String),
    /// A `version` this client does not know.
    Version(u32),
}

/// Parses a catalog `note`. An empty note is an empty catalog. Keys that map to no tag, and
/// setting values this client does not know, are skipped.
pub fn parse(note: &str) -> Result<Catalog, CatalogError> {
    let j = Json::read(note)?;
    let get = |k: &str| j.settings.get(k).cloned();
    Ok(Catalog {
        settings: Settings {
            lang: get("lang").and_then(|v| serde_json::from_value(v).ok()),
            theme: get("theme").and_then(|v| serde_json::from_value(v).ok()),
        },
        entries: j
            .tags
            .into_iter()
            .filter_map(|(k, e)| TagPath::parse_stored(&k).map(|p| (p, e)))
            .collect(),
        queries: j
            .queries
            .into_iter()
            .filter_map(|(k, v)| Some((k, v.as_str()?.to_string())))
            .collect(),
    })
}

/// Serializes entries, settings and saved queries as a new catalog `note` (compact JSON, keys
/// sorted).
pub fn serialize(
    entries: &BTreeMap<TagPath, TagEntry>,
    settings: &Settings,
    queries: &Queries,
) -> String {
    let mut j = Json::new();
    j.tags = entries
        .iter()
        .map(|(p, e)| (p.format(), e.clone()))
        .collect();
    j.set(Setting::Lang(settings.lang));
    j.set(Setting::Theme(settings.theme));
    j.queries = queries
        .iter()
        .map(|(n, q)| (n.clone(), Value::from(q.as_str())))
        .collect();
    serde_json::to_string(&j).expect("catalog serializes")
}

/// Applies entry and saved-query changes (`None` clears one) and a setting change onto a stored
/// `note`, keeping every other key as it was (spec §4.1).
pub fn merge(
    note: &str,
    changes: &BTreeMap<TagPath, Option<TagEntry>>,
    setting: Option<Setting>,
    queries: &BTreeMap<String, Option<String>>,
) -> Result<String, CatalogError> {
    let mut j = Json::read(note)?;
    for (name, q) in queries {
        match q {
            Some(q) => j.queries.insert(name.clone(), Value::from(q.as_str())),
            None => j.queries.remove(name),
        };
    }
    for (p, e) in changes {
        match e {
            Some(e) => j.tags.insert(p.format(), e.clone()),
            None => j.tags.remove(&p.format()),
        };
    }
    if let Some(s) = setting {
        j.set(s);
    }
    Ok(serde_json::to_string(&j).expect("catalog serializes"))
}

/// Length of a `note` as Raindrop counts it.
pub fn note_len(note: &str) -> usize {
    note.encode_utf16().count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_v1_round_trip() {
        let mut m = BTreeMap::new();
        m.insert(TagPath::parse("life/travel").unwrap(), TagEntry::default());
        m.insert(
            TagPath::parse("m/I\\/O").unwrap(),
            TagEntry {
                description: Some("輸入輸出 \"io\"".into()),
            },
        );
        let note = serialize(&m, &Settings::default(), &Queries::new());
        assert_eq!(
            note,
            r#"{"version":1,"tags":{"life/travel":{},"m/I\\/O":{"description":"輸入輸出 \"io\""}}}"#
        );
        assert_eq!(parse(&note).unwrap().entries, m);
        assert_eq!(parse("").unwrap(), Catalog::default());
        assert_eq!(
            parse(r#"{"version":2,"tags":{}}"#),
            Err(CatalogError::Version(2))
        );
        assert!(matches!(parse("not json"), Err(CatalogError::Malformed(_))));
        assert_eq!(note_len("語a"), 2);
        assert_eq!(note_len("😀"), 2, "UTF-16 units");
    }

    #[test]
    fn settings_and_unknown_keys_survive_a_write() {
        let note = r#"{"version":1,"tags":{"a":{},"\\bad":{"x":1}},"settings":{"lang":"ko","font":"big"},"later":[1]}"#;
        let c = parse(note).unwrap();
        assert_eq!(
            c.settings,
            Settings::default(),
            "an unknown language is the default"
        );
        let mut changes = BTreeMap::new();
        changes.insert(TagPath::parse("b").unwrap(), Some(TagEntry::default()));
        let out = merge(
            note,
            &changes,
            Some(Setting::Theme(Some(Theme::Dark))),
            &BTreeMap::new(),
        )
        .unwrap();
        assert_eq!(
            out,
            r#"{"version":1,"tags":{"\\bad":{},"a":{},"b":{}},"settings":{"font":"big","lang":"ko","theme":"dark"},"later":[1]}"#
        );
        let out = merge(
            &out,
            &BTreeMap::new(),
            Some(Setting::Lang(Some(Lang::Ja))),
            &BTreeMap::new(),
        )
        .unwrap();
        let c = parse(&out).unwrap();
        assert_eq!(
            c.settings,
            Settings {
                lang: Some(Lang::Ja),
                theme: Some(Theme::Dark)
            }
        );
        let out = merge(
            &out,
            &BTreeMap::new(),
            Some(Setting::Theme(None)),
            &BTreeMap::new(),
        )
        .unwrap();
        assert!(
            out.contains(r#""settings":{"font":"big","lang":"ja"}"#),
            "{out}"
        );
        let s = Settings {
            lang: Some(Lang::ZhHans),
            theme: None,
        };
        let fresh = serialize(&BTreeMap::new(), &s, &Queries::new());
        assert_eq!(
            fresh,
            r#"{"version":1,"tags":{},"settings":{"lang":"zh-Hans"}}"#
        );
        assert_eq!(parse(&fresh).unwrap().settings, s);
    }

    #[test]
    fn saved_queries_round_trip_and_keep_unknown_shapes() {
        let note = r#"{"version":1,"tags":{},"queries":{"old":"a","odd":{"v":2}}}"#;
        assert_eq!(
            parse(note).unwrap().queries,
            [("old".into(), "a".into())].into()
        );
        let changes = [
            ("old".into(), None),
            ("new".into(), Some("rust -async".into())),
        ]
        .into();
        let out = merge(note, &BTreeMap::new(), None, &changes).unwrap();
        assert_eq!(
            out,
            r#"{"version":1,"tags":{},"queries":{"new":"rust -async","odd":{"v":2}}}"#
        );
    }
}
