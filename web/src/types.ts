// The wire contract with wenmarks-core, mirrored by hand from its serde types (spec §3.2).
// serde-wasm-bindgen is JSON-compatible: `Option` is `null`, maps are objects, ids are numbers.
// A change to a core type changes this file in the same commit.

export type BookmarkId = number;
export type CollectionId = number;
export type EffectId = number;
/// An escaped tag, as `TagPath` serializes: a path tag starts with `/` (`/a/b`), a plain tag does not
/// (`repo`, `I\/O`).
export type TagPath = string;

/// `record::Bookmark`: the fields the client uses (spec §6).
export type Bookmark = {
  _id: BookmarkId;
  link: string;
  title: string;
  excerpt: string;
  note: string;
  tags: string[];
  collection: CollectionId;
  created: string;
  lastUpdate: string;
  domain: string;
  type: string;
  cover: string;
};

export type Collection = { _id: CollectionId; title: string; parent: CollectionId | null };
export type TagEntry = { description?: string };
/// Spec §8.10: `null` is 跟瀏覽器 / 跟系統.
export type Lang = "zh-Hant" | "zh-Hans" | "en" | "ja";
export type Theme = "light" | "dark";
export type Settings = { lang: Lang | null; theme: Theme | null };
export type CatalogStore = { meta: BookmarkId | null; entries: Record<TagPath, TagEntry>; settings?: Settings; queries?: Record<string, string>; filters?: Record<string, SavedFilter> };
/// `catalog::SavedFilter`: the parts in use.
export type SavedFilter = { q?: string; in?: TagPath; text?: string; exact?: boolean };
/// `session::SavedQuery`.
export type SavedQuery = { name: string; query: SavedFilter; count: number; missing: string[] };
export type SyncState = { lastPull: string | null; lastDelta: string | null; lastReconcile: string | null; superseded?: [number, { before: string; at: string }][] };

export type Tone = "info" | "warn" | "danger";
export type Method = "GET" | "POST" | "PUT" | "DELETE";
export type Auth = "missing" | "set" | "rejected";
export type Mode = "tree" | "pivot" | "inbox" | "health";

/// `ops::Op` (spec §7.6).
export type Op =
  | { op: "add_tag"; ids: BookmarkId[]; tag: TagPath }
  | { op: "remove_tag"; ids: BookmarkId[]; tag: TagPath }
  | { op: "move_tag"; ids: BookmarkId[]; from: TagPath | null; to: TagPath }
  | { op: "move_within"; ids: BookmarkId[]; root: TagPath; to: TagPath }
  | { op: "remove_within"; ids: BookmarkId[]; root: TagPath }
  | { op: "create_tag"; tag: TagPath; description: string | null }
  | { op: "describe"; tag: TagPath; description: string | null }
  | { op: "rename"; tag: TagPath; name: string }
  | { op: "rename_keyword"; name: string; to: string }
  | { op: "reparent"; tag: TagPath; parent: TagPath | null }
  | { op: "link_folder"; tag: TagPath; parent: TagPath | null }
  | { op: "merge"; from: TagPath; into: TagPath }
  | { op: "delete_tag"; tag: TagPath }
  | { op: "cleanup_empty" }
  | { op: "save_query"; name: string; query: SavedFilter }
  | { op: "rename_query"; from: string; to: string }
  | { op: "delete_query"; name: string }
  | { op: "delete_bookmarks"; ids: BookmarkId[] }
  | { op: "edit_bookmark"; id: BookmarkId; title?: string; link?: string; note?: string }
  | { op: "create_bookmark"; link: string; title: string; tags: string[]; collection: number }
  | { op: "set_lang"; lang: Lang | null }
  | { op: "set_theme"; theme: Theme | null }
  /// Several picks at once (D55): one batch, one undo step.
  | { op: "group"; ops: Op[] };

/// `session::Intent`. `now` is epoch milliseconds.
export type Intent =
  | {
    intent: "load";
    now: number;
    has_token: boolean;
    online: boolean;
    bookmarks: Bookmark[];
    collections: Collection[];
    catalog: CatalogStore;
    sync: SyncState;
  }
  | { intent: "token_saved"; now: number }
  | { intent: "sign_out" }
  | { intent: "online"; now: number; online: boolean }
  | { intent: "focus"; now: number }
  | { intent: "tick"; now: number }
  | {
    intent: "response";
    now: number;
    id: EffectId;
    status: number;
    headers: Record<string, string>;
    body: string;
  }
  | { intent: "network_error"; now: number; id: EffectId }
  | { intent: "held"; now: number; id: EffectId }
  | { intent: "persist_failed"; id: EffectId; message: string }
  | { intent: "confirmed"; now: number; id: EffectId }
  | { intent: "dismissed"; id: EffectId }
  | { intent: "run"; now: number; op: Op }
  | { intent: "undo"; now: number; record: number | null }
  | { intent: "redo"; now: number; record: number | null }
  | { intent: "sync_now"; now: number }
  | { intent: "reconcile_now"; now: number }
  /// No `tag`: the row root with `root`, else no place, which lists every bookmark (D146).
  | { intent: "show_tree"; tag: TagPath | null; root?: boolean }
  | { intent: "show_inbox" }
  | { intent: "show_health" }
  | { intent: "show_pivot"; keyword: string; path: string[] }
  | { intent: "toggle_pivot"; path: string[] }
  | { intent: "toggle_open"; tag: TagPath }
  | { intent: "open_all"; on: boolean }
  | { intent: "set_keyword"; name: string; mark: Mark }
  | { intent: "drop_term"; term: string }
  | { intent: "set_text"; text: string; exact: boolean }
  | { intent: "clear_filters" }
  | { intent: "set_subtree"; on: boolean }
  | { intent: "set_query"; query: string }
  | { intent: "set_collection"; id: CollectionId | null }
  | { intent: "select"; ids: BookmarkId[] }
  | { intent: "set_max_depth"; depth: number }
  | { intent: "locale"; languages: string[] };

export type RequestEffect = {
  effect: "request";
  id: EffectId;
  base_url: string;
  method: Method;
  path: string;
  query: [string, string][];
  body: unknown;
};
export type PersistEffect = {
  effect: "persist";
  id: EffectId;
  upserts: Bookmark[];
  deletes: BookmarkId[];
  collections: Collection[] | null;
  catalog: CatalogStore | null;
  sync_state: SyncState | null;
};
/// A toast's 復原 or 重做 button (D46): dispatch `undo` (or `redo`) with `record`.
export type ToastAction = { undo: boolean; record: number; label: string };
export type ToastEffect = { effect: "toast"; id: EffectId; text: string; tone: Tone; action?: ToastAction };
export type ConfirmEffect = {
  effect: "confirm";
  id: EffectId;
  title: string;
  tags: string[];
  lines: string[];
  note: string | null;
  confirm: string;
  cancel: string;
  danger: boolean;
  /// Opened without the owner asking (a stopped batch, a lost catalog): it takes the focus itself.
  unasked: boolean;
};
/// `session::Effect`, each emitted once.
export type Effect = RequestEffect | PersistEffect | ToastEffect | ConfirmEffect;

export type View = {
  mode: Mode;
  tag: TagPath | null;
  /// The row root is selected; with no `tag` either, no place is (D146).
  root: boolean;
  query: string;
  text: string;
  exact: boolean;
  collection: CollectionId | null;
  open: TagPath[];
  selection: BookmarkId[];
  max_depth: number;
  subtree: boolean;
  /// The pivot shown in pivot mode: its keyword, row and the rows closed in its tree.
  pivot: { keyword: string; path: string[]; closed: string[][] } | null;
};

/// The merged tree of one keyword (view.derived); `path` is case-folded, empty for the root.
export type Pivot = {
  name: string;
  path: string[];
  rows: { path: string[]; name: string; depth: number; count: number; has_children: boolean; expanded: boolean }[];
  contexts: { tag: TagPath; parent: TagPath | null; count: number }[];
};
export type Line = { text: string; tone: Tone; action: string | null; meter: number | null };
export type BatchView = { text: string; done: number; total: number; failed: boolean };
export type Warning = { warning: "catalog_lost" } | { warning: "catalog_unreadable"; detail: string };

export type TreeRow = {
  path: TagPath;
  name: string;
  depth: number;
  count: number;
  direct: number;
  has_children: boolean;
  expanded: boolean;
  description: string | null;
};
/// `views::Completion`, from `Session.complete` (the tag picker), or a keyword from `Session.suggest`.
export type Completion = { path: TagPath; count: number };
/// `query::Mark`: how the query names a keyword (spec §8.2).
export type Mark = "none" | "include" | "any" | "exclude";
/// `query::Chip`: one term of the query; `plain` ones are keywords.
export type Chip = { name: string; mark: Mark; plain: boolean };
/// `views::KeywordLevel`: how a keyword shows against the query (spec §8.2).
export type KeywordLevel = "include" | "exclude" | "related" | "normal" | "dim";
export type KeywordRow = {
  key: string;
  name: string;
  count: number;
  term: string;
  mark: Mark;
  /// Section: the shallowest level the keyword sits at, 1 for a first segment, 0 for a plain tag.
  tier: number;
  /// The plain tag of this name, with its description.
  plain: TagPath | null;
  description: string | null;
  /// Whether the name is in the tree too.
  placed: boolean;
  /// How many tags carry the name.
  tags: number;
  level: KeywordLevel;
};
export type CollectionRow = { id: CollectionId; title: string; count: number };

export type Check =
  | "single_member"
  | "near_duplicate"
  | "identical_members"
  | "over_deep"
  | "keyword_reuse"
  | "duplicate_url"
  | "empty_tag"
  | "prefix_tag"
  | "case_variant"
  | "bad_name"
  | "plain_only"
  | "both_kinds"
  | "unrooted";
/// `ops::PathErrorKind`.
export type PathErrorKind =
  | "empty"
  | "empty_segment"
  | "bad_escape"
  | "reserved"
  | "unrooted"
  | "control"
  | "sign"
  | "wildcard";
export type Offer =
  | { offer: "merge_into_parent"; tag: TagPath }
  | { offer: "merge"; tags: TagPath[] }
  | { offer: "move"; tag: TagPath }
  | { offer: "delete_tag"; tag: TagPath }
  | { offer: "remove_tag"; ids: BookmarkId[]; tag: TagPath }
  | { offer: "rename"; tag: TagPath; problem: PathErrorKind }
  | { offer: "normalize"; tag: TagPath; name: string }
  | { offer: "view"; ids: BookmarkId[]; query: string | null };
export type Finding = { check: Check; label: string; tags: TagPath[]; bookmarks: BookmarkId[]; offer: Offer };
export type FindingRow = { check: string; action: string; note: string | null; finding: Finding };
export type Numbers = {
  bookmarks: number;
  untagged: number;
  tags: number;
  leaves: number;
  keywords: number;
  facet_roots: number;
  max_leaf_depth: number;
};
export type HealthView = { numbers: Numbers; findings: FindingRow[] };

/// `session::Snapshot`: everything the host renders.
export type Snapshot = {
  effects: Effect[];
  auth: Auth;
  online: boolean;
  can_edit: boolean;
  status: Line | null;
  banner: Line | null;
  batch: BatchView | null;
  warning: Warning | null;
  view: View;
  query_error: string | null;
  chips: Chip[];
  root_count: number;
  /// Bookmarks in the shown place's subtree that pass the filters, listed or not.
  matches: number;
  tree: TreeRow[];
  /// The child tags of the shown tag or the row root under 只列這層 (D42).
  folders: TreeRow[];
  keywords: KeywordRow[];
  list: Bookmark[];
  /// Subtree mode: per `list` entry, its tags below the shown tag; empty for a direct entry.
  under: string[][];
  total: number;
  inbox_count: number;
  collections: CollectionRow[];
  saved: SavedQuery[];
  pivot: Pivot | null;
  health: HealthView | null;
  catalog_used: number;
  catalog_limit: number;
  sync: SyncState;
  reconcile_calls: number;
  settings: Settings;
  lang: Lang;
};

/// Every `Snapshot` key, checked against the type by the compiler and against the core's real
/// snapshot by the Bun smoke test, so this mirror cannot drift silently.
export const SNAPSHOT_KEYS = {
  pivot: true,
  effects: true,
  auth: true,
  online: true,
  can_edit: true,
  status: true,
  banner: true,
  batch: true,
  warning: true,
  view: true,
  query_error: true,
  chips: true,
  root_count: true,
  matches: true,
  tree: true,
  folders: true,
  keywords: true,
  list: true,
  under: true,
  total: true,
  inbox_count: true,
  collections: true,
  saved: true,
  health: true,
  catalog_used: true,
  catalog_limit: true,
  sync: true,
  reconcile_calls: true,
  settings: true,
  lang: true,
} as const satisfies Record<keyof Snapshot, true>;
