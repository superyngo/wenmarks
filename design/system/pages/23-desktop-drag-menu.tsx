// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Menu } from "../components/menu.tsx";
import { Icon } from "../components/icon.tsx";
import { AT_RUST } from "../sample.ts";

export default function DesktopDragMenu(): Markup {
  return (
    <Page
      title="桌面 · 拖曳與 tag 選單"
      subtitle="spec §8.8：直接拖曳是移動，按住 ⇧ 拖曳是加 tag（拖 tag 時是連結）；剪下＋貼上是移動，複製＋貼上是加 tag。"
    >
      <Section title="拖曳書籤到 tag" description="放開前目標列就寫出結果：移到這裡（藍）或 + 加 tag（綠，按住 ⇧）。">
        <Row columns={1}>
          <Figure
            title="拖曳 2 個書籤到 閱讀"
            caption="移動 = 把 /開發/rust 換成 閱讀；按住 ⇧ 改成加 tag，只加上 閱讀、保留 /開發/rust。"
          >
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="view" states={{ 1: "selected", 6: "dropMove" }} />}
              detail={<DetailPanel selection={2} />}
              hints={[["⇧", "按住保留原 tag"], ["Esc", "取消拖曳"]]}
              layer={
                <div class="absolute left-62 top-106 flex items-center gap-1.5 rounded-control border border-accent bg-canvas px-2 py-1 text-caption text-accent shadow-menu">
                  <Icon name="link" size="size-3.5" />
                  2 個書籤
                </div>
              }
            >
              <ListHeader path={["root", "開發", "rust"]} count={AT_RUST.length} trailing={<ViewTools />} />
              {AT_RUST.map((bookmark) => <BookmarkRow bookmark={bookmark} state="checked" />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="tag 的右鍵選單"
        description="對 tag 本身的操作；帶「…」的會先開對話框，不會直接執行。側欄「Tag tree」旁的 ＋ 新增最上層 tag。"
      >
        <Row columns={1}>
          <Figure
            title="右鍵 · /開發/rust"
            caption="重新命名、移動、合併都連子 tag 一起；目標已存在就合併（op.folder-merge）。新增的空 tag 記在 tag 目錄裡。刪除 tag 見下一頁。"
          >
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="view" states={{ 1: "focus" }} />}
              detail={<DetailPanel bookmark={AT_RUST[0]} url="https://doc.rust-lang.org/book/" />}
              hints={[["↑↓", "選項"], ["Enter", "執行"], ["Esc", "關閉"]]}
              layer={
                <div class="absolute left-52 top-64">
                  <Menu
                    title="/開發/rust · 128 個書籤"
                    items={[
                      { label: "重新命名…", shortcut: "F2", state: "hover" },
                      { label: "移動到…" },
                      { label: "合併到…" },
                      { label: "描述…" },
                      { label: "新增子 tag…" },
                      "separator",
                      { label: "剪下", shortcut: "⌘X" },
                      { label: "複製", shortcut: "⌘C" },
                      { label: "貼上", shortcut: "⌘V", state: "disabled" },
                      "separator",
                      { label: "刪除 tag…", shortcut: "⌫", tone: "danger" },
                    ]}
                  />
                </div>
              }
            >
              <ListHeader path={["root", "開發", "rust"]} count={AT_RUST.length} trailing={<ViewTools />} />
              {AT_RUST.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
