import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { QueryField } from "../components/field.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { TagPicker } from "../components/menu.tsx";
import { Toast } from "../components/dialog.tsx";
import { INBOX } from "../sample.ts";

const QUERY = <QueryField state="filled" query="(untagged)" width="w-96" />;

export default function DesktopInbox(): Markup {
  return (
    <Page
      title="桌面 · 收件匣"
      subtitle="spec §8.3：沒有路徑標籤的書籤，最新優先。多選後用一個標籤選擇器分類，全程可以只用鍵盤。"
    >
      <Section title="多選＋標籤選擇器" description="Space 勾選，T 開選擇器；輸入時補全既有標籤，沒有就直接建立。">
        <Row columns={1}>
          <Figure
            title="已選 2 個 · 選擇器開啟"
            caption="選擇器浮在清單上，Enter 套用反白的那一列。右側面板改成多選摘要。"
          >
            <DesktopShell
              query={QUERY}
              sidebar={<Sidebar active="inbox" />}
              detail={<DetailPanel selection={2} />}
              hints={[["Space", "勾選"], ["↑↓", "選項"], ["Enter", "套用"], ["Tab", "再加一個"], ["Esc", "關閉"]]}
              layer={
                <div class="absolute left-90 top-50">
                  <TagPicker
                    target="為 2 個書籤加標籤"
                    selected={[]}
                    typed="閱讀/待"
                    options={[
                      { path: "閱讀/待讀", count: 29, highlighted: true },
                      { path: "閱讀/待讀/論文", count: 3 },
                      { path: "閱讀/待", create: true },
                    ]}
                  />
                </div>
              }
            >
              <ListHeader path={["收件匣"]} count={37} />
              {INBOX.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} checkbox state={index < 2 ? "checked" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section title="套用之後" description="加上第一個標籤的書籤離開收件匣；焦點移到下一列，可以接著 T。">
        <Row columns={1}>
          <Figure
            title="2 個已分類 · 焦點在下一列"
            caption="底部提示套用結果幾秒後消失。焦點列的詳細面板可以直接加標籤，不用開選擇器以外的東西。"
          >
            <DesktopShell
              query={QUERY}
              sidebar={<Sidebar active="inbox" />}
              detail={<DetailPanel bookmark={INBOX[2]} url="https://icook.tw/recipes/123456" />}
              hints={[["↑↓", "瀏覽"], ["Space", "勾選"], ["T", "加標籤"], ["E", "編輯"], ["Del", "刪除"]]}
              layer={<Toast>2 個書籤加上「閱讀/待讀」，已離開收件匣</Toast>}
            >
              <ListHeader path={["收件匣"]} count={35} />
              {INBOX.slice(2).map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} checkbox state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
