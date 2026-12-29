import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { Stage } from "../components/chrome.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { SearchBar } from "../components/filter.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { EmptyState } from "../components/status.tsx";
import { AT_RUST } from "../sample.ts";

/// The list pane alone, as it sits between the sidebar and the detail panel.
function ListPane(props: { path: string[]; children: Child }): Markup {
  return (
    <Stage width="w-150">
      <div class="flex h-72 flex-col">
        <ListHeader path={props.path} count={0} />
        {props.children}
      </div>
    </Stage>
  );
}

export default function DesktopOfflineEmpty(): Markup {
  return (
    <Page
      title="桌面 · 離線與空白"
      subtitle="spec §7.5：只在連線時寫入；離線時唯讀。列表沒有東西時說明原因與下一步。"
    >
      <Section title="離線（唯讀）" description="所有編輯控制停用；瀏覽、搜尋與篩選照常，資料來自這個瀏覽器的快取。">
        <Row columns={1}>
          <Figure
            title="離線"
            caption="頂端標示離線；新增、右側面板的欄位與按鈕、右鍵選單的編輯項目和拖曳都停用。連線恢復就能編輯；寫入前照常先做增量同步。"
          >
            <DesktopShell
              query={<SearchBar />}
              status={{ text: "離線 · 唯讀", icon: "offline", tone: "warn" }}
              readOnly
              sidebar={<Sidebar active="view" states={{ 1: "selected" }} />}
              detail={<DetailPanel bookmark={AT_RUST[0]} url="https://doc.rust-lang.org/book/" readOnly />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["/", "搜尋"]]}
            >
              <ListHeader path={["root", "開發", "rust"]} count={AT_RUST.length} trailing={<ViewTools />} />
              {AT_RUST.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "selected" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section title="空白" description="只畫列表窗格；側欄與右側面板照常。">
        <Row columns={2}>
          <Figure title="收件匣清空" caption="分類做完的樣子。">
            <ListPane path={["收件匣"]}>
              <EmptyState icon="check" title="收件匣是空的">每個書籤都有 tag 了。</EmptyState>
            </ListPane>
          </Figure>
          <Figure title="空 tag" caption="計數 0 的 tag（pool.empty-tags）；刪除前照常確認。">
            <ListPane path={["root", "生活", "旅行"]}>
              <EmptyState icon="tag" title="這個 tag 沒有書籤" action={<Button label="刪除 tag…" tone="secondary" />}>
                空 tag 留在 tag 目錄裡，直到你刪除它。
              </EmptyState>
            </ListPane>
          </Figure>
          <Figure title="篩選沒有結果" caption="只清掉關鍵字和文字；選了節點時，也寫出是哪個節點。">
            <ListPane path={[]}>
              <EmptyState icon="search" title="沒有符合的書籤" action={<Button label="清除篩選" tone="secondary" />}>
                沒有書籤符合搜尋列的條件。
              </EmptyState>
            </ListPane>
          </Figure>
          <Figure title="Raindrop 沒有書籤" caption="新帳號第一次拉取完的樣子；Tag tree 也是空的。">
            <ListPane path={["收件匣"]}>
              <EmptyState
                icon="tree"
                title="Raindrop 裡還沒有書籤"
                action={<Button label="新增" icon="plus" tone="primary" />}
              >
                用新增，或 Raindrop 的擴充功能與 app 存網頁；沒有 tag 的會進收件匣。
              </EmptyState>
            </ListPane>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
