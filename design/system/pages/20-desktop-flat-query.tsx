// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { QueryField } from "../components/field.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { BOOKMARKS, FILTERED_TREE } from "../sample.ts";

const HAS_RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => tag.split("/").includes("rust")));
const RUST_NOT_ASYNC = HAS_RUST.filter((bookmark) => !bookmark.tags.some((tag) => tag.split("/").includes("async")));
const HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "開啟"], ["E", "編輯"], ["/", "搜尋"], [
  "Esc",
  "清除查詢",
]];

export default function DesktopFlatQuery(): Markup {
  return (
    <Page
      title="桌面 · 關鍵字與查詢"
      subtitle="spec §8.2：每個關鍵字（路徑段）與數量；查詢列用 taganize 語法，結果同時是清單與篩選後的樹。"
    >
      <Section
        title="關鍵字（平面）"
        description="點一個關鍵字把它加進查詢：任何一層出現 rust 的書籤都列出。多選與排除見「關鍵字多選與子樹模式」。"
      >
        <Row columns={1}>
          <Figure
            title="關鍵字 · rust"
            caption="側欄改列關鍵字，依最淺出現的層分區，區內依全部數量排序。查詢列同步成 rust；清單不縮，數字變成結果內的數量，和 rust 同一路徑的亮起、0 的變淡，可以接著點；查詢不是空的時候，框內右邊的 ✕ 一鍵清除，焦點留在框裡。"
          >
            <DesktopShell
              query={<QueryField state="filled" query="rust" width="w-96" />}
              sidebar={
                <Sidebar
                  active="flat"
                  query="rust"
                />
              }
              detail={<DetailPanel bookmark={HAS_RUST[0]} url="https://rustwasm.github.io/docs/wasm-bindgen/" />}
              hints={HINTS}
            >
              <ListHeader path={["rust"]} count={HAS_RUST.length} />
              {HAS_RUST.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="查詢與篩選後的樹"
        description="rust -async：排除 async。樹剪成只剩符合的標籤並重新計數（view.filtered-tree）。"
      >
        <Row columns={1}>
          <Figure
            title="查詢 · rust -async"
            caption="排除的詞是紅色。側欄的樹只剩 開發 與 閱讀 兩支，數字是篩選後的數量；「清除」回到完整的樹。"
          >
            <DesktopShell
              query={<QueryField state="focus" query="rust -async" width="w-96" />}
              sidebar={<Sidebar active="tree" tree={FILTERED_TREE} filtered />}
              detail={<DetailPanel bookmark={RUST_NOT_ASYNC[0]} url="https://rustwasm.github.io/docs/wasm-bindgen/" />}
              hints={HINTS}
            >
              <ListHeader path={["查詢結果"]} count={RUST_NOT_ASYNC.length} />
              {RUST_NOT_ASYNC.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
