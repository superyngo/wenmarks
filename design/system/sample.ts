// Invented sample data shared by every mock-up. Not the owner's real bookmarks.

export type Bookmark = { title: string; domain: string; tags: string[]; date: string; collection: string };

/// The names in a tag: a path tag starts with `/`, a plain tag is one name (D146).
export const placed = (tag: string) => tag.startsWith("/");
export const segments = (tag: string) => tag.replace(/^\//, "").split("/");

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
    tags: ["/開發/rust/wasm"],
    date: "12/16",
    collection: "Unsorted",
  },
  {
    title: "Raindrop.io REST API 文件",
    domain: "developer.raindrop.io",
    tags: ["/開發/web", "/工具/書籤"],
    date: "12/15",
    collection: "Unsorted",
  },
  {
    title: "Tailwind CSS v4.0 發布說明",
    domain: "tailwindcss.com",
    tags: ["/開發/web/css"],
    date: "12/12",
    collection: "開發",
  },
  {
    title: "The Rust Programming Language",
    domain: "doc.rust-lang.org",
    tags: ["/開發/rust", "/閱讀/書"],
    date: "12/10",
    collection: "開發",
  },
  {
    title: "Tokio 教學：非同步 Rust",
    domain: "tokio.rs",
    tags: ["/開發/rust/async"],
    date: "12/08",
    collection: "開發",
  },
  {
    title: "台南牛肉湯地圖",
    domain: "www.instagram.com",
    tags: ["/生活/食譜"],
    date: "12/05",
    collection: "Unsorted",
  },
  {
    title: "Rust 設計模式",
    domain: "rust-unofficial.github.io",
    tags: ["/開發/rust"],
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

/// Every bookmark, untagged ones too: the count of `root`.
export const ROOT_COUNT = 1113;

/// Every keyword (path segment) with its distinct count (spec §8.2).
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

/// The same for `rust` alone.
export const RUST_TREE: TreeNode[] = [
  { name: "開發", count: 4, depth: 0, open: true },
  { name: "rust", count: 4, depth: 1, open: true },
  { name: "wasm", count: 1, depth: 2, leaf: true },
  { name: "async", count: 1, depth: 2, leaf: true },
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
  { check: "只有一個書籤的葉 tag", tags: ["/生活/食譜/湯"], action: "合併到上層…" },
  { tags: ["/工作/面試"], action: "合併到上層…" },
  { check: "相近的路徑段", tags: ["/閱讀/書", "/閱讀/書籍"], action: "合併…" },
  { check: "成員相同", tags: ["/工具/書籤", "/開發/web/raindrop"], note: "9 個書籤", action: "合併…" },
  { check: "路徑過深（上限 4）", tags: ["/開發/web/css/layout/grid"], action: "移動…" },
  { tags: ["/閱讀/待讀/論文/ml/llm"], action: "移動…" },
  { check: "同一關鍵字在多處", tags: ["/閱讀/待讀", "/開發/待讀"], action: "檢視" },
  { check: "重複網址", tags: [], note: "developer.raindrop.io · 2 個書籤", action: "檢視" },
  { tags: [], note: "tokio.rs/tokio/tutorial · 2 個書籤", action: "檢視" },
  { check: "空 tag", tags: ["/生活/旅行"], action: "刪除 tag…" },
  { check: "前綴與子 tag 並存", tags: ["/開發/rust", "/開發/rust/wasm"], note: "1 個書籤", action: "移除 /開發/rust" },
  { check: "只差大小寫", tags: ["/開發/Rust", "/開發/rust"], action: "合併…" },
  { check: "名稱不合規", tags: ["/工具/-舊"], note: "以 - 開頭", action: "重新命名…" },
  { tags: ["/生活/Cafe\u0301"], note: "不是 NFC", action: "轉成 NFC…" },
];

export const APP = { name: "wenmarks", version: "0.1.0" } as const;

/// The `/開發/rust` level used across mock-ups: its child tags and the bookmarks tagged exactly there.
export const RUST_CHILDREN: TreeNode[] = TREE.filter((node) => node.depth === 2);
export const AT_RUST: Bookmark[] = BOOKMARKS.filter((bookmark) => bookmark.tags.includes("/開發/rust"));

/// The tree part-way through the first pull (spec §7.1): counts still rising, and no empty tags
/// yet, since the Tag catalog arrives last.
export const FIRST_PULL_TREE: TreeNode[] = TREE.filter((node) => node.count > 0).map((node) => ({
  ...node,
  count: Math.ceil(node.count / 7),
}));

/// Subtree mode at /開發/rust (spec §8.1 view.subtree-mode): every bookmark of the subtree once,
/// plus one with two tags inside it, which only these pages use. `under` is the path below /開發/rust
/// for an entry not tagged at /開發/rust itself.
export const RUST_ROOT = "/開發/rust";
const TWO_INSIDE: Bookmark = {
  title: "用 Rust 寫非同步的 wasm",
  domain: "blog.example.dev",
  tags: ["/開發/rust/async", "/開發/rust/wasm", "/閱讀/待讀"],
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
  return [...paths, ...BOOKMARKS.flatMap((bookmark) => bookmark.tags.map((tag) => segments(tag)))];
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
  const keys = (bookmark: Bookmark) => new Set(bookmark.tags.flatMap((tag) => segments(tag)));
  const result = BOOKMARKS.filter((bookmark) =>
    include.every((name) => keys(bookmark).has(name)) && !exclude.some((name) => keys(bookmark).has(name))
  );
  const related = new Set(
    result.flatMap((bookmark) =>
      bookmark.tags.map((tag) => segments(tag)).filter((path) => include.some((name) => path.includes(name))).flat()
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
  { name: "舊專案文件", query: "/工作/舊專案/文件", count: 0, missing: ["/工作/舊專案/文件"] },
  {
    name: "旅行與食譜",
    query: "/生活/旅行/日本|/生活/食譜/甜點|/生活/食譜",
    count: 73,
    missing: ["/生活/旅行/日本", "/生活/食譜/甜點"],
  },
];

/// The pivot on `rust`: `rust`, `/開發/rust` and `/閱讀/rust` merged at `rust`. These tags only the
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
    tags: ["/開發/rust", "/閱讀/書"],
    date: "12/10",
    collection: "開發",
  },
  { title: "Rust 週報 612", domain: "this-week-in-rust.org", tags: ["/閱讀/rust"], date: "12/07", collection: "開發" },
  { title: "Rust Playground", domain: "play.rust-lang.org", tags: ["/rust"], date: "12/03", collection: "Unsorted" },
];

/// The one view (D134): one small pool in which every count on the page is computed, so the numbers of
/// the tree, the keywords and the list can be checked against each other.
const own = (title: string, domain: string, tags: string[], date: string): Bookmark => ({
  title,
  domain,
  tags,
  date,
  collection: "Unsorted",
});
export const POOL: Bookmark[] = [
  ...BOOKMARKS,
  TWO_INSIDE,
  own("用 Rust 設計嵌入式系統", "blog.example.dev", [], "12/14"),
  own("京都紅葉季住宿整理", "www.ptt.cc", ["待讀"], "12/11"),
  own("Rust 與 WebAssembly 入門書", "rustwasm.github.io", ["/開發/rust/wasm", "/閱讀/書"], "12/09"),
  own("設計 Rust API 的原則", "rust-lang.github.io", ["/開發/rust"], "12/07"),
  own("HTTP 快取完整說明", "developer.mozilla.org", ["/開發/web"], "12/06"),
  own("開發環境設定清單", "github.com", ["/開發"], "12/04"),
  own("軟體設計的哲學：讀書筆記", "blog.example.dev", ["/閱讀/書"], "12/03"),
  own("ripgrep 使用手冊", "github.com", ["/開發/工具", "/工具/搜尋", "repo"], "12/01"),
  own("京都三日行程", "www.japan.travel", ["/生活/旅行"], "11/30"),
  own("番茄燉牛肉", "icook.tw", ["/生活/食譜"], "11/28"),
  own("會議記錄範本", "docs.example.com", ["/工作"], "11/25"),
].sort((a, b) => b.date.localeCompare(a.date));

export type ChipMode = "must" | "any" | "not";
export type FilterChip = { name: string; mode: ChipMode };
export type TextMode = "fuzzy" | "exact";
export type Filter = { place?: string; chips?: FilterChip[]; text?: string; textMode?: TextMode };

const within = (tag: string, place: string) => tag === place || tag.startsWith(`${place}/`);
const keywordsOf = (bookmark: Bookmark) => new Set(bookmark.tags.flatMap((tag) => segments(tag)));

/// Has all of 必須, at least one of 任一, none of 排除, and the text. 精確: the whole phrase in one
/// field; 模糊: every word somewhere in the bookmark, in any order.
function matches(bookmark: Bookmark, filter: Filter): boolean {
  const has = keywordsOf(bookmark);
  const names = (mode: ChipMode) => (filter.chips ?? []).filter((chip) => chip.mode === mode).map((chip) => chip.name);
  const any = names("any");
  const fields = [bookmark.title, bookmark.domain].map((field) => field.toLowerCase());
  const text = (filter.text ?? "").toLowerCase().trim();
  const found = filter.textMode === "exact"
    ? fields.some((field) => field.includes(text))
    : text.split(/\s+/).every((word) => fields.some((field) => field.includes(word)));
  return names("must").every((name) => has.has(name)) && (any.length === 0 || any.some((name) => has.has(name))) &&
    !names("not").some((name) => has.has(name)) && found;
}

export type PlaceRow = { path: string; node: TreeNode };

/// Everything the one view shows for a filter. The tree counts within the other filters, not the place;
/// the keywords count within the whole result. `rows` is the open tree, `folders` the child tags of the
/// place, `direct` the bookmarks tagged at the place itself (none at root), `subtree` all below it.
export function oneView(filter: Filter, open: string[]) {
  const filtered = (filter.chips ?? []).length > 0 || (filter.text ?? "") !== "";
  const place = filter.place;
  const result = POOL.filter((bookmark) => matches(bookmark, filter));
  const paths = [
    ...new Set(
      POOL.flatMap((bookmark) => bookmark.tags).filter(placed).flatMap((tag) =>
        segments(tag).map((_, index, parts) => `/${parts.slice(0, index + 1).join("/")}`)
      ),
    ),
  ];
  const count = (path: string) => result.filter((bookmark) => bookmark.tags.some((tag) => within(tag, path))).length;
  const children = (parent?: string) =>
    paths.filter((path) =>
      (parent === undefined || path.startsWith(`${parent}/`)) &&
      segments(path).length === (parent === undefined ? 0 : segments(parent).length) + 1 &&
      (count(path) > 0 || (place !== undefined && within(place, path)))
    ).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const row = (path: string): PlaceRow => ({
    path,
    node: {
      name: segments(path).at(-1)!,
      count: count(path),
      depth: segments(path).length,
      open: open.includes(path),
      leaf: children(path).length === 0,
    },
  });
  const walk = (parent?: string): PlaceRow[] =>
    children(parent).flatMap((path) => [row(path), ...(open.includes(path) ? walk(path) : [])]);
  const subtree = place === undefined
    ? result
    : result.filter((bookmark) => bookmark.tags.some((tag) => within(tag, place)));
  const tier = new Map<string, number>();
  for (const path of paths) {
    const depth = segments(path).length;
    const name = segments(path).at(-1)!;
    tier.set(name, Math.min(tier.get(name) ?? Infinity, depth));
  }
  const plain = new Set(POOL.flatMap((bookmark) => bookmark.tags).filter((tag) => !placed(tag)));
  const inTree = new Set(tier.keys());
  for (const name of plain) tier.set(name, 0);
  const holders = (list: Bookmark[], name: string) => list.filter((bookmark) => keywordsOf(bookmark).has(name)).length;
  const levels = [...new Set(tier.values())].sort((a, b) => a - b).map((level) => ({
    level,
    rows: [...tier].filter(([, at]) => at === level).map(([name]) => name)
      .sort((a, b) => holders(POOL, b) - holders(POOL, a) || a.localeCompare(b))
      .map((name) => ({
        name,
        count: holders(subtree, name),
        mode: (filter.chips ?? []).find((chip) => chip.name === name)?.mode,
        both: level === 0 && inTree.has(name),
      })),
  }));
  return {
    filtered,
    total: result.length,
    rows: walk(),
    folders: children(place).map((path) => row(path).node),
    direct: place === undefined ? [] : subtree.filter((bookmark) => bookmark.tags.includes(place)),
    subtree,
    levels,
  };
}
export const UNTAGGED = POOL.filter((bookmark) => bookmark.tags.length === 0).length;
