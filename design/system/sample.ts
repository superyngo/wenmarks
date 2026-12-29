// Invented sample data shared by every mock-up. Not the owner's real bookmarks.

export type Bookmark = { title: string; domain: string; tags: string[]; date: string; collection: string };

export type TreeNode = { name: string; count: number; depth: number; open?: boolean; leaf?: boolean };

export const TREE: TreeNode[] = [
  { name: "開發", count: 412, depth: 0, open: true },
  { name: "rust", count: 128, depth: 1, open: true },
  { name: "wasm", count: 34, depth: 2, leaf: true },
  { name: "async", count: 21, depth: 2, leaf: true },
  { name: "web", count: 197, depth: 1 },
  { name: "工具", count: 88, depth: 1 },
  { name: "閱讀", count: 305, depth: 0 },
  { name: "工作", count: 156, depth: 0 },
  { name: "生活", count: 240, depth: 0, open: true },
  { name: "食譜", count: 73, depth: 1, leaf: true },
  { name: "旅行", count: 0, depth: 1, leaf: true },
];

export const BOOKMARKS: Bookmark[] = [
  {
    title: "wasm-bindgen 使用指南",
    domain: "rustwasm.github.io",
    tags: ["開發/rust/wasm"],
    date: "12/16",
    collection: "Unsorted",
  },
  {
    title: "Raindrop.io REST API 文件",
    domain: "developer.raindrop.io",
    tags: ["開發/web", "工具/書籤"],
    date: "12/15",
    collection: "Unsorted",
  },
  {
    title: "Tailwind CSS v4.0 發布說明",
    domain: "tailwindcss.com",
    tags: ["開發/web/css"],
    date: "12/12",
    collection: "開發",
  },
  {
    title: "The Rust Programming Language",
    domain: "doc.rust-lang.org",
    tags: ["開發/rust", "閱讀/書"],
    date: "12/10",
    collection: "開發",
  },
  {
    title: "Tokio 教學：非同步 Rust",
    domain: "tokio.rs",
    tags: ["開發/rust/async"],
    date: "12/08",
    collection: "開發",
  },
  {
    title: "台南牛肉湯地圖",
    domain: "www.instagram.com",
    tags: ["生活/食譜"],
    date: "12/05",
    collection: "Unsorted",
  },
  {
    title: "Rust 設計模式",
    domain: "rust-unofficial.github.io",
    tags: ["開發/rust"],
    date: "12/02",
    collection: "開發",
  },
];

/// The same bookmarks in the other orders (D79); titles as `Intl.Collator` puts them for 繁體中文.
const TITLES = new Intl.Collator("zh-Hant", { numeric: true });
export const BY_TITLE = [...BOOKMARKS].sort((a, b) => TITLES.compare(a.title, b.title));
export const OLDEST = [...BOOKMARKS].reverse();

/// Bookmarks with no path tag (the Inbox), newest first.
export const INBOX: Bookmark[] = [
  {
    title: "Designing Data-Intensive Applications 筆記",
    domain: "github.com",
    tags: [],
    date: "今天",
    collection: "Unsorted",
  },
  { title: "IndexedDB 在 Safari 的儲存限制", domain: "webkit.org", tags: [], date: "今天", collection: "Unsorted" },
  { title: "番茄燉牛肉做法", domain: "icook.tw", tags: [], date: "昨天", collection: "Unsorted" },
  { title: "Fetch API 使用說明", domain: "developer.mozilla.org", tags: [], date: "12/14", collection: "Unsorted" },
  { title: "CSS grid 版面指南", domain: "developer.mozilla.org", tags: [], date: "12/13", collection: "Unsorted" },
  { title: "京都紅葉季住宿整理", domain: "www.ptt.cc", tags: [], date: "12/11", collection: "Unsorted" },
  { title: "Deno 2.9 發布", domain: "deno.com", tags: [], date: "12/09", collection: "Unsorted" },
];

/// Every keyword (path segment) with its distinct count, for the flat view (spec §8.2).
export const KEYWORDS = [
  { name: "開發", count: 412 },
  { name: "閱讀", count: 305 },
  { name: "生活", count: 240 },
  { name: "web", count: 197 },
  { name: "rust", count: 128 },
  { name: "工具", count: 88 },
  { name: "食譜", count: 73 },
  { name: "書", count: 44 },
  { name: "wasm", count: 34 },
  { name: "待讀", count: 29 },
  { name: "async", count: 21 },
  { name: "旅行", count: 0 },
] as const;

/// The tree pruned and recounted for the query `rust -async` (spec §8.1 view.filtered-tree).
export const FILTERED_TREE: TreeNode[] = [
  { name: "開發", count: 3, depth: 0, open: true },
  { name: "rust", count: 3, depth: 1, open: true },
  { name: "wasm", count: 1, depth: 2, leaf: true },
  { name: "閱讀", count: 1, depth: 0, open: true },
  { name: "書", count: 1, depth: 1, leaf: true },
];

export const COLLECTIONS = [
  { name: "Unsorted", count: 1204 },
  { name: "開發", count: 512 },
  { name: "閱讀", count: 230 },
] as const;

export type Finding = { check?: string; tags: string[]; note?: string; action: string };

/// One row per finding; the check name shows on the first row of its group (spec §8.6, view.health).
export const FINDINGS: Finding[] = [
  { check: "只有一個書籤的葉標籤", tags: ["生活/食譜/湯"], action: "合併到上層…" },
  { tags: ["工作/面試"], action: "合併到上層…" },
  { check: "相近的路徑段", tags: ["閱讀/書", "閱讀/書籍"], action: "合併…" },
  { check: "成員相同", tags: ["工具/書籤", "開發/web/raindrop"], note: "9 個書籤", action: "合併…" },
  { check: "路徑過深（上限 4）", tags: ["開發/web/css/layout/grid"], action: "移動…" },
  { tags: ["閱讀/待讀/論文/ml/llm"], action: "移動…" },
  { check: "同一關鍵字在多處", tags: ["閱讀/待讀", "開發/待讀"], action: "檢視" },
  { check: "重複網址", tags: [], note: "developer.raindrop.io · 2 個書籤", action: "檢視" },
  { tags: [], note: "tokio.rs/tokio/tutorial · 2 個書籤", action: "檢視" },
  { check: "空標籤", tags: ["生活/旅行"], action: "刪除標籤…" },
  { check: "前綴與子標籤並存", tags: ["開發/rust", "開發/rust/wasm"], note: "1 個書籤", action: "移除 開發/rust" },
  { check: "只差大小寫", tags: ["開發/Rust", "開發/rust"], action: "合併…" },
  { check: "名稱不合規", tags: ["工具/-舊"], note: "以 - 開頭", action: "重新命名…" },
  { tags: ["生活/Cafe\u0301"], note: "不是 NFC", action: "轉成 NFC…" },
];

export const APP = { name: "wenmarks", version: "0.1.0" } as const;

/// The `開發/rust` level used across mock-ups: its child tags and the bookmarks tagged exactly there.
export const RUST_CHILDREN: TreeNode[] = TREE.filter((node) => node.depth === 2);
export const AT_RUST: Bookmark[] = BOOKMARKS.filter((bookmark) => bookmark.tags.includes("開發/rust"));

/// The tree part-way through the first pull (spec §7.1): counts still rising, and no empty tags
/// yet, since the Tag catalog arrives last.
export const FIRST_PULL_TREE: TreeNode[] = TREE.filter((node) => node.count > 0).map((node) => ({
  ...node,
  count: Math.ceil(node.count / 7),
}));

/// Subtree mode at 開發/rust (spec §8.1 view.subtree-mode): every bookmark of the subtree once,
/// plus one with two tags inside it, which only these pages use. `under` is the path below 開發/rust
/// for an entry not tagged at 開發/rust itself.
export const RUST_ROOT = "開發/rust";
const TWO_INSIDE: Bookmark = {
  title: "用 Rust 寫非同步的 wasm",
  domain: "blog.example.dev",
  tags: ["開發/rust/async", "開發/rust/wasm", "閱讀/待讀"],
  date: "12/15",
  collection: "Unsorted",
};
export const RUST_SUBTREE: { bookmark: Bookmark; inside: string[]; under?: string }[] = [TWO_INSIDE, ...BOOKMARKS]
  .map((bookmark) => {
    const inside = bookmark.tags.filter((tag) => tag === RUST_ROOT || tag.startsWith(`${RUST_ROOT}/`));
    const direct = inside.includes(RUST_ROOT);
    const under = direct ? undefined : inside.map((tag) => tag.slice(RUST_ROOT.length + 1)).join("、");
    return { bookmark, inside, under };
  })
  .filter((entry) => entry.inside.length > 0);

/// How a keyword shows while a query is on (spec §8.2, view.keyword-related).
export type KeywordLevel = "related" | "normal" | "dim";
export type KeywordEntry = { name: string; count: number; mark: "none" | "include" | "exclude"; level: KeywordLevel };

/// Every tag path the mock-ups know: the tree's nodes (empty ones included) and the bookmarks' tags.
const TAG_PATHS: string[][] = (() => {
  const stack: string[] = [];
  const paths = TREE.map((node) => {
    stack.length = node.depth;
    stack.push(node.name);
    return [...stack];
  });
  return [...paths, ...BOOKMARKS.flatMap((bookmark) => bookmark.tags.map((tag) => tag.split("/")))];
})();

/// The keyword list in depth sections (view.keyword-tiers): each keyword once, at its shallowest
/// level; inside a section by count over all bookmarks, then name, so places do not move with the
/// query. With a query (plain keywords and `-keyword` only, as in the mock-ups), counts follow the
/// result and each keyword gets its level (view.keyword-related).
export function keywordSections(query = ""): { level: number; rows: KeywordEntry[] }[] {
  const tier = new Map<string, number>();
  for (const path of TAG_PATHS) {
    path.forEach((name, index) => tier.set(name, Math.min(tier.get(name) ?? Infinity, index + 1)));
  }
  const total = (name: string) =>
    KEYWORDS.find((keyword) => keyword.name === name)?.count ??
      Math.max(0, ...TREE.filter((node) => node.name === name).map((node) => node.count));
  const terms = query.split(/[\s,]+/).filter((term) => term !== "");
  const include = terms.filter((term) => !term.startsWith("-"));
  const exclude = terms.filter((term) => term.startsWith("-")).map((term) => term.slice(1));
  const keys = (bookmark: Bookmark) => new Set(bookmark.tags.flatMap((tag) => tag.split("/")));
  const result = BOOKMARKS.filter((bookmark) =>
    include.every((name) => keys(bookmark).has(name)) && !exclude.some((name) => keys(bookmark).has(name))
  );
  const related = new Set(
    result.flatMap((bookmark) =>
      bookmark.tags.map((tag) => tag.split("/")).filter((path) => include.some((name) => path.includes(name))).flat()
    ),
  );
  const entry = (name: string): KeywordEntry => {
    const mark = include.includes(name) ? "include" : exclude.includes(name) ? "exclude" : "none";
    if (terms.length === 0) return { name, count: total(name), mark, level: "normal" };
    const count = result.filter((bookmark) => keys(bookmark).has(name)).length;
    return { name, count, mark, level: count === 0 ? "dim" : related.has(name) ? "related" : "normal" };
  };
  const levels = [...new Set(tier.values())].sort((a, b) => a - b);
  return levels.map((level) => ({
    level,
    rows: [...tier].filter(([, at]) => at === level).map(([name]) => name)
      .sort((a, b) => total(b) - total(a) || a.localeCompare(b))
      .map(entry),
  }));
}

/// Saved queries (view.derived): a name for a query, counted when shown. `missing` holds its terms
/// that name no tag or keyword (view.saved-query).
export type SavedQuery = { name: string; query: string; count: number; missing?: string[] };
export const SAVED: SavedQuery[] = [
  { name: "rust 不含 async", query: "rust -async", count: 3 },
  { name: "待讀的開發文章", query: "開發 待讀", count: 12 },
  { name: "舊食譜", query: "食譜 湯", count: 0 },
];
/// The same after renames: an exclude that now matches more, a path that matches nothing, and
/// more missing terms than the row has room for.
export const STALE_SAVED: SavedQuery[] = [
  { name: "rust 不含 tokio", query: "rust -tokio", count: 4, missing: ["tokio"] },
  { name: "待讀的開發文章", query: "開發 待讀", count: 12 },
  { name: "舊專案文件", query: "工作/舊專案/文件", count: 0, missing: ["工作/舊專案/文件"] },
  {
    name: "旅行與食譜",
    query: "生活/旅行/日本|生活/食譜/甜點|生活/食譜",
    count: 73,
    missing: ["生活/旅行/日本", "生活/食譜/甜點"],
  },
];

/// The pivot on `rust`: `rust`, `開發/rust` and `閱讀/rust` merged at `rust`. These tags only the
/// pivot pages use.
export const PIVOT_CONTEXTS = [{ name: "開發", count: 128 }, { name: "閱讀", count: 17 }, { name: "頂層", count: 4 }];
export const PIVOT_ROWS: TreeNode[] = [
  { name: "rust", count: 146, depth: 0, open: true },
  { name: "wasm", count: 34, depth: 1, leaf: true },
  { name: "async", count: 21, depth: 1, leaf: true },
  { name: "書", count: 9, depth: 1, leaf: true },
];
export const PIVOT_BOOKMARKS: Bookmark[] = [
  {
    title: "The Rust Programming Language",
    domain: "doc.rust-lang.org",
    tags: ["開發/rust", "閱讀/書"],
    date: "12/10",
    collection: "開發",
  },
  { title: "Rust 週報 612", domain: "this-week-in-rust.org", tags: ["閱讀/rust"], date: "12/07", collection: "開發" },
  { title: "Rust Playground", domain: "play.rust-lang.org", tags: ["rust"], date: "12/03", collection: "Unsorted" },
];
