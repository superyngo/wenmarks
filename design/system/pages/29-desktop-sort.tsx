// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow, FolderRow } from "../components/bookmark.tsx";
import { type ControlState, type Sort, SortButton, SORTS } from "../components/button.tsx";
import { Stage } from "../components/chrome.tsx";
import { Menu } from "../components/menu.tsx";
import {
  AT_RUST,
  type Bookmark,
  BOOKMARKS,
  BY_TITLE,
  INBOX,
  OLDEST,
  RUST_CHILDREN,
  RUST_TREE,
  SAVED,
  segments,
} from "../sample.ts";

const CURSOR = BOOKMARKS[4];
const INBOX_OLDEST = [...INBOX].reverse();

function SortMenu(props: { sort: Sort; hover?: Sort }): Markup {
  return (
    <div class="absolute right-88 top-22">
      <Menu
        width="w-40"
        items={SORTS.map((sort) => ({
          label: sort,
          checked: sort === props.sort,
          state: sort === props.hover ? "hover" : "default",
        }))}
      />
    </div>
  );
}

const hasRust = (bookmark: Bookmark) => bookmark.tags.some((tag) => segments(tag).includes("rust"));

/// The one view at root with a keyword on; the cursor stays on the same bookmark in each order.
function Keywords(props: { sort: Sort; list: Bookmark[]; sortState?: ControlState; layer?: Child }): Markup {
  const list = props.list.filter(hasRust);
  return (
    <DesktopShell
      query={<SearchBar chips={[{ mode: "must", name: "rust" }]} />}
      sidebar={<Sidebar active="view" query="rust" tree={RUST_TREE} filtered={list.length} saved={SAVED} />}
      detail={<DetailPanel bookmark={CURSOR} />}
      hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["Esc", "清除篩選"]]}
      layer={props.layer}
    >
      <ListHeader
        path={[]}
        count={list.length}
        sort={props.sort}
        sortState={props.sortState}
        trailing={<ViewTools subtree save />}
      />
      {list.map((bookmark) => <BookmarkRow bookmark={bookmark} state={bookmark === CURSOR ? "focus" : "default"} />)}
    </DesktopShell>
  );
}

function AtTag(props: { sort: Sort; layer?: Child; sortState?: ControlState }): Markup {
  const list = props.sort === "標題" ? BY_TITLE.filter((bookmark) => AT_RUST.includes(bookmark)) : AT_RUST;
  return (
    <DesktopShell
      query={<SearchBar />}
      sidebar={<Sidebar active="view" states={{ 1: "selected" }} saved={SAVED} />}
      detail={<DetailPanel bookmark={list[0]} />}
      hints={[["↑↓", "瀏覽"], ["Space", "勾選"], ["⌘X ⌘V", "移動"], ["Del", "移除 tag"]]}
      layer={props.layer}
    >
      <ListHeader
        path={["root", "開發", "rust"]}
        count={list.length}
        sort={props.sort}
        sortState={props.sortState}
        trailing={<ViewTools />}
      />
      {RUST_CHILDREN.map((node) => <FolderRow name={node.name} count={node.count} />)}
      {list.map((bookmark, index) => <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />)}
    </DesktopShell>
  );
}

const STATES = [["預設", "default"], ["滑過", "hover"], ["鍵盤焦點", "focus"], ["選單打開", "pressed"]] as const;

export default function DesktopSort(): Markup {
  return (
    <Page
      title="桌面 · 排序書籤"
      subtitle="BACKLOG D79。單一 view、彙整、收件匣共用一個排序，每台裝置各記一個。"
    >
      <Section
        title="按鈕"
        description="取代列表標題右邊的「最新優先」文字。單獨出現時寫出目前的排序；旁邊有別的按鈕時只放圖示。"
      >
        <Row columns={4}>
          {STATES.map(([title, state]) => (
            <Figure title={title}>
              <Stage>
                <div class="flex items-center gap-4">
                  <SortButton label state={state} />
                  <SortButton state={state} />
                  <SortButton sort="標題" state={state} />
                </div>
              </Stage>
            </Figure>
          ))}
        </Row>
        <p class="mt-1 text-label text-note">
          每組由左到右：有文字、只有圖示、只有圖示而且不是「最新優先」（圖示變藍，提醒順序改過）。滑鼠停在圖示上會寫出目前的排序。
        </p>
      </Section>

      <Section
        title="篩選的結果"
        description="和「儲存查詢…」、「只列這層／含子 tag」並排，只放圖示。已存查詢不記排序。"
      >
        <Row columns={1}>
          <Figure title="打開選單" caption="三選一，打勾的是目前的。↑↓ 移動、Enter 選定、Esc 關閉。">
            <Keywords
              sort="最新優先"
              list={BOOKMARKS}
              sortState="pressed"
              layer={<SortMenu sort="最新優先" hover="標題" />}
            />
          </Figure>
          <Figure
            title="選了「標題」"
            caption="游標仍在 Tokio 那一筆，勾選也保留。英文不分大小寫；中文標題排在英文前面，按筆畫。"
          >
            <Keywords sort="標題" list={BY_TITLE} />
          </Figure>
          <Figure title="選了「最舊優先」" caption="按加入日期，舊的在前。">
            <Keywords sort="最舊優先" list={OLDEST} />
          </Figure>
        </Row>
      </Section>

      <Section title="在一個 tag 裡" description="按鈕在「只列這層 / 含子 tag」右邊，只放圖示。">
        <Row columns={1}>
          <Figure title="打開選單" caption="子 tag 列一律在前、按名稱排，不受這裡影響。">
            <AtTag sort="最新優先" sortState="pressed" layer={<SortMenu sort="最新優先" hover="標題" />} />
          </Figure>
          <Figure title="選了「標題」" caption="只有書籤換順序。圖示變藍。">
            <AtTag sort="標題" />
          </Figure>
        </Row>
      </Section>

      <Section title="收件匣、彙整" description="標題右邊沒有別的按鈕，所以寫出目前的排序。">
        <Row columns={1}>
          <Figure title="收件匣" caption="整理舊書籤時，可以從最舊的開始。">
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="inbox" />}
              detail={<DetailPanel bookmark={INBOX_OLDEST[0]} />}
              hints={[["↑↓", "瀏覽"], ["Space", "勾選"], ["T", "加 tag"]]}
            >
              <ListHeader path={["收件匣"]} count={INBOX_OLDEST.length} sort="最舊優先" />
              {INBOX_OLDEST.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} checkbox state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
