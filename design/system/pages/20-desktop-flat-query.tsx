// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { BOOKMARKS, FILTERED_TREE, RUST_TREE, segments } from "../sample.ts";

const HAS_RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => segments(tag).includes("rust")));
const RUST_NOT_ASYNC = HAS_RUST.filter((bookmark) => !bookmark.tags.some((tag) => segments(tag).includes("async")));
const HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "開啟"], ["E", "編輯"], ["/", "搜尋"], [
  "Esc",
  "清除篩選",
]];

export default function DesktopFlatQuery(): Markup {
  return (
    <Page
      title="桌面 · 用關鍵字篩選"
      subtitle="spec §8.2 與單一 view（D134）：選了的關鍵字是搜尋列裡的 chip，同時篩選清單和 Tag tree。chip 的樣子、選單和文字搜尋見第 12 頁；這一頁取代原本的關鍵字畫面和查詢語法。"
    >
      <Section
        title="選一個關鍵字"
        description="點左欄的關鍵字，它就變成 chip：任何一層出現 rust 的書籤都符合。多選與排除見第 26 頁。"
      >
        <Row columns={1}>
          <Figure
            title="關鍵字 · rust"
            caption="圖中在 root，開關是「含子 tag」。關鍵字依最淺出現的層分區，區內依全部數量排序；位置不動，數字變成結果內的數量，和 rust 同一路徑的亮起、0 的變淡，可以接著點。框內右邊的 × 一次清掉關鍵字和文字。"
          >
            <DesktopShell
              query={<SearchBar chips={[{ mode: "must", name: "rust" }]} />}
              sidebar={
                <Sidebar
                  active="view"
                  query="rust"
                  tree={RUST_TREE}
                  filtered={HAS_RUST.length}
                />
              }
              detail={<DetailPanel bookmark={HAS_RUST[0]} url="https://rustwasm.github.io/docs/wasm-bindgen/" />}
              hints={HINTS}
            >
              <ListHeader path={[]} count={HAS_RUST.length} trailing={<ViewTools subtree save />} />
              {HAS_RUST.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="篩選後的 Tag tree"
        description="必須 rust、排除 async。樹剪成只剩符合的 tag 並重新計數（view.filtered-tree）。"
      >
        <Row columns={1}>
          <Figure
            title="rust，排除 async"
            caption="排除的 chip 是紅色加刪除線。樹只剩 開發 與 閱讀 兩支，數字是篩選後的數量；搜尋列的 × 或 Esc 回到完整的樹。"
          >
            <DesktopShell
              query={<SearchBar chips={[{ mode: "must", name: "rust" }, { mode: "not", name: "async" }]} />}
              sidebar={
                <Sidebar active="view" tree={FILTERED_TREE} filtered={RUST_NOT_ASYNC.length} query="rust -async" />
              }
              detail={<DetailPanel bookmark={RUST_NOT_ASYNC[0]} url="https://rustwasm.github.io/docs/wasm-bindgen/" />}
              hints={HINTS}
            >
              <ListHeader path={[]} count={RUST_NOT_ASYNC.length} trailing={<ViewTools subtree save />} />
              {RUST_NOT_ASYNC.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
