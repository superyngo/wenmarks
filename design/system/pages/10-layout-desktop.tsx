// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { QueryField } from "../components/field.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { BookmarkRow, FolderRow } from "../components/bookmark.tsx";
import { AT_RUST, SAVED } from "../sample.ts";

/// The sidebar alone, as high as in the 1280×800 frame, or in a short window.
function SidebarFrame(props: { children: Child; short?: boolean }): Markup {
  return (
    <div
      class={`flex w-60 overflow-hidden rounded-panel border border-frame bg-canvas font-sans text-text shadow-frame ${
        props.short ? "h-100" : "h-180"
      }`}
    >
      {props.children}
    </div>
  );
}

export default function LayoutDesktop(): Markup {
  return (
    <Page
      title="版面 · 桌面"
      subtitle="桌面版 Firefox，1280×800。三欄版面（2026-12-17 選定）：標籤樹選在 開發/rust，清單只列標在 開發/rust 本身的書籤（view.leaf-placement）。"
    >
      <Section title="三欄" description="側欄＋書籤清單＋右側詳細面板；選一列就能直接編輯。">
        <Row columns={1}>
          <Figure
            title="標籤樹 · 開發/rust"
            caption="選取即顯示、即編輯，收件匣分類時不必開關對話框。代價：清單變窄，標籤可能要截斷。"
          >
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              sidebar={<Sidebar active="tree" states={{ 1: "selected" }} />}
              detail={
                <DetailPanel
                  bookmark={AT_RUST[0]}
                  url="https://doc.rust-lang.org/book/"
                  excerpt="An introductory book about Rust, the programming language."
                />
              }
              hints={[["↑↓", "瀏覽"], ["←→", "收合/展開"], ["Enter", "開啟"], ["E", "編輯"], ["/", "搜尋"], [
                "Esc",
                "返回",
              ]]}
            >
              <ListHeader
                path={["標籤樹", "開發", "rust"]}
                count={AT_RUST.length}
                trailing={<span class="text-caption text-muted">只列這層 · 子標籤在前</span>}
              />
              <FolderRow name="async" count={21} />
              <FolderRow name="wasm" count={34} />
              {AT_RUST.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
      <Section
        title="側欄區塊"
        description="最上面是導覽區（標籤樹到設定），不開闔，高度可拖（D132）。標籤、已存查詢、收藏集各是一個可開闔的區塊；按標題列開闔，打開的占滿側欄。開闔與高度記在這台裝置（D121）。"
      >
        <Row columns={4}>
          <Figure
            title="預設：全部打開"
            caption="已存查詢和收藏集依內容高度，最多各約六列，再多就在區塊裡捲；標籤占滿其餘空間。"
          >
            <SidebarFrame>
              <Sidebar active="tree" states={{ 1: "selected" }} saved={SAVED} />
            </SidebarFrame>
          </Figure>
          <Figure title="只開標籤" caption="收起的區塊只留標題列，貼在底部；標籤占滿。">
            <SidebarFrame>
              <Sidebar active="tree" states={{ 1: "selected" }} saved={SAVED} closed={["saved", "collections"]} />
            </SidebarFrame>
          </Figure>
          <Figure title="收起標籤" caption="標籤收起時，最下面那個打開的區塊占滿。">
            <SidebarFrame>
              <Sidebar active="tree" saved={SAVED} closed={["tags"]} />
            </SidebarFrame>
          </Figure>
          <Figure title="全部收起" caption="標題列靠上，下方留白。">
            <SidebarFrame>
              <Sidebar active="tree" saved={SAVED} closed={["tags", "saved", "collections"]} />
            </SidebarFrame>
          </Figure>
        </Row>
        <Row columns={4}>
          <Figure
            title="拖曳分隔線"
            caption="兩個打開的區塊之間可以拖；滑過或拖曳時線變成強調色，雙擊恢復預設。旁邊的區塊收起時不能拖。"
          >
            <SidebarFrame>
              <Sidebar
                active="tree"
                states={{ 1: "selected" }}
                saved={SAVED}
                heights={{ saved: 250 }}
                grip="saved"
              />
            </SidebarFrame>
          </Figure>
          <Figure
            title="關鍵字檢視"
            caption="第一個區塊換成關鍵字，層級小標留在區塊裡；開闔狀態與標籤共用。彙整檢視也一樣。"
          >
            <SidebarFrame>
              <Sidebar active="flat" saved={SAVED} />
            </SidebarFrame>
          </Figure>
          <Figure
            title="矮視窗"
            caption="每個打開的區塊至少留標題加三列，各自可捲；還是放不下時，整個側欄一起捲（取代 D118）。圖中下方的收藏集要捲動才看得到。"
          >
            <SidebarFrame short>
              <Sidebar active="tree" saved={SAVED} heights={{ tags: 124, saved: 124, collections: 124 }} short />
            </SidebarFrame>
          </Figure>
        </Row>
        <Row columns={4}>
          <Figure
            title="拖矮導覽區"
            caption="拖標籤上方的線：最高五列全顯示（預設），最矮兩列半，露出半列表示下面還有。導覽區自己捲，空間讓給標籤；雙擊恢復五列。標籤收起時不能拖。"
          >
            <SidebarFrame>
              <Sidebar active="tree" states={{ 1: "selected" }} saved={SAVED} destinations={82} grip="tags" />
            </SidebarFrame>
          </Figure>
          <Figure
            title="矮視窗，導覽區已拖矮"
            caption="導覽區不會自己變矮，只有拖過才會；下面的區塊因此多露出一些，整個側欄仍一起捲。"
          >
            <SidebarFrame short>
              <Sidebar
                active="tree"
                saved={SAVED}
                heights={{ tags: 124, saved: 124, collections: 124 }}
                destinations={82}
                short
              />
            </SidebarFrame>
          </Figure>
        </Row>
      </Section>
      <Section
        title="面板按鈕"
        description="頂列兩端各一個：左邊開關標籤欄（⌘B），右邊開關詳細面板（⌥⌘B）。面板開著時圖示那一側填滿，收起時只剩一條線（D119）。"
      >
        <Row columns={1}>
          <Figure title="兩側都收起" caption="清單佔滿寬度；按鈕留在原位，再按一次就打開。">
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              panels={{ side: false, detail: false }}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["E", "編輯"], ["/", "搜尋"], ["Esc", "返回"]]}
            >
              <ListHeader
                path={["標籤樹", "開發", "rust"]}
                count={AT_RUST.length}
                trailing={<span class="text-caption text-muted">只列這層 · 子標籤在前</span>}
              />
              {AT_RUST.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
