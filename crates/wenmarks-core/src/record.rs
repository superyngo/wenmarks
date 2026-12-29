//! The bookmark record as cached (spec §6) and exchanged with the host.

use serde::{Deserialize, Serialize};

/// Backend id of a bookmark (Raindrop `_id`).
pub type BookmarkId = i64;
/// Backend id of a collection (Raindrop `_id`; `-1` is Unsorted, `-99` the trash).
pub type CollectionId = i64;

/// The fields the client uses (spec §6). Tag strings are kept exactly as the backend stores them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    #[serde(rename = "_id")]
    pub id: BookmarkId,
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
    /// ISO time as the backend sends it.
    #[serde(default)]
    pub created: String,
    #[serde(default)]
    pub last_update: String,
    #[serde(default)]
    pub domain: String,
    #[serde(rename = "type", default)]
    pub kind: String,
    #[serde(default)]
    pub cover: String,
}

/// A collection as cached (spec §6): a read-only facet (spec §8.4).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Collection {
    #[serde(rename = "_id")]
    pub id: CollectionId,
    pub title: String,
    #[serde(default)]
    pub parent: Option<CollectionId>,
}

/// Raindrop's Unsorted collection, the add form's default (spec §8.4).
pub const UNSORTED: CollectionId = -1;
