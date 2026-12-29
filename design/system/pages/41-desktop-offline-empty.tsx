import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { Stage } from "../components/chrome.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { QueryField } from "../components/field.tsx";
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
              query={<QueryField state="empty" width="w-96" />}
              status={{ text: "離線 · 唯讀", icon: "offline", tone: "warn" }}
              readOnly
              sidebar={<Sidebar active="tree" states={{ 1: "selected" }} />}
              detail={<DetailPanel bookmark={AT_RUST[0]} url="https://doc.rust-lang.org/book/" readOnly />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["/", "搜尋"]]}
            >
              <ListHeader path={["開發", "rust"]} count={AT_RUST.length} />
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
              <EmptyState icon="check" title="收件匣是空的">每個書籤都有標籤了。</EmptyState>
            </ListPane>
          </Figure>
          <Figure title="空標籤" caption="計數 0 的標籤（pool.empty-tags）；刪除前照常確認。">
            <ListPane path={["生活", "旅行"]}>
              <EmptyState icon="tag" title="這個標籤沒有書籤" action={<Button label="刪除標籤…" tone="secondary" />}>
                空標籤留在標籤目錄裡，直到你刪除它。
              </EmptyState>
            </ListPane>
          </Figure>
          <Figure title="查詢沒有結果" caption="寫出是哪個條件讓結果變空。">
            <ListPane path={["查詢結果"]}>
              <EmptyState icon="search" title="沒有符合的書籤" action={<Button label="清除查詢" tone="secondary" />}>
                rust 食譜：沒有書籤同時有這兩個關鍵字。
              </EmptyState>
            </ListPane>
          </Figure>
          <Figure title="Raindrop 沒有書籤" caption="新帳號第一次拉取完的樣子；標籤樹也是空的。">
            <ListPane path={["收件匣"]}>
              <EmptyState
                icon="tree"
                title="Raindrop 裡還沒有書籤"
                action={<Button label="新增" icon="plus" tone="primary" />}
              >
                用新增，或 Raindrop 的擴充功能與 app 存網頁；沒有標籤的會進收件匣。
              </EmptyState>
            </ListPane>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
