//! wasm-bindgen surface of `wenmarks-core` (MVP plan M1.11): `new`, `dispatch` and `snapshot`, and
//! the queries the forms ask (M3): `complete`, `suggest`, `members`, `duplicates`, `bookmarks`, `tag_refusal`,
//! and the backup file `export`.
//! Intents come in and snapshots go out as plain JS objects through `serde-wasm-bindgen`.
//! Holds no logic.

pub use wenmarks_core;

use serde::Serialize;
use wasm_bindgen::prelude::*;
use wenmarks_core::session::{Intent, Session as Core};

#[wasm_bindgen]
pub struct Session(Core);

fn to_js<T: Serialize>(v: &T) -> Result<JsValue, JsError> {
    v.serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|e| JsError::new(&e.to_string()))
}

#[wasm_bindgen]
impl Session {
    #[wasm_bindgen(constructor)]
    #[allow(clippy::new_without_default)]
    pub fn new() -> Session {
        Session(Core::new())
    }

    /// Handles one intent and returns the snapshot with its effects.
    pub fn dispatch(&mut self, intent: JsValue) -> Result<JsValue, JsError> {
        let intent: Intent =
            serde_wasm_bindgen::from_value(intent).map_err(|e| JsError::new(&e.to_string()))?;
        to_js(&self.0.dispatch(intent))
    }

    /// The current view, without effects.
    pub fn snapshot(&self) -> Result<JsValue, JsError> {
        to_js(&self.0.snapshot())
    }

    /// Tag-picker completions: `[{ path, count }]`.
    pub fn complete(&self, text: &str, places: bool, limit: usize) -> Result<JsValue, JsError> {
        to_js(&self.0.complete(text, places, limit))
    }

    /// Keywords offered in the search box (D134): `[{ path, count }]`.
    pub fn suggest(&self, text: &str, limit: usize) -> Result<JsValue, JsError> {
        to_js(&self.0.suggest(text, limit))
    }

    /// The JSON backup file (spec §8.7) at epoch milliseconds `now`.
    pub fn export(&self, now: f64) -> String {
        self.0.export(now as u64)
    }

    /// Why a typed tag path is refused (the core's text), or `undefined` when it may be sent.
    pub fn tag_refusal(&self, text: &str) -> Option<String> {
        self.0.tag_refusal(text)
    }

    /// Bookmarks whose link matches after normalization (the add form, spec §8.5).
    pub fn duplicates(&self, link: &str) -> Result<JsValue, JsError> {
        to_js(&self.0.duplicates(link))
    }

    /// The cached bookmarks with these ids (a health finding's bookmarks).
    pub fn bookmarks(&self, ids: JsValue) -> Result<JsValue, JsError> {
        let ids: Vec<i64> =
            serde_wasm_bindgen::from_value(ids).map_err(|e| JsError::new(&e.to_string()))?;
        to_js(&self.0.bookmarks(&ids))
    }
}
