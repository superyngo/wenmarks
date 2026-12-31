import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { DesktopFrame, TopBar } from "../components/chrome.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { TextField } from "../components/field.tsx";
import { SearchBar } from "../components/filter.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { Banner, Meter } from "../components/status.tsx";
import { AT_RUST, FIRST_PULL_TREE } from "../sample.ts";

export default function DesktopFirstRun(): Markup {
  return (
    <Page
      title="桌面 · 第一次開啟與首次拉取"
      subtitle="spec §7.1 與 §9：還沒有 token 時只有連接畫面；連上後先拉收藏集，再由新到舊一頁頁拉書籤，最後拉 tag 目錄。"
    >
      <Section title="沒有 token" description="這個瀏覽器還沒連接 Raindrop：只有連接畫面，沒有側欄與列表。">
        <Row columns={1}>
          <Figure
            title="連接 Raindrop"
            caption="token 只存在這個瀏覽器的 localStorage，只送到 api.raindrop.io；連上後遮住，不再顯示。每個瀏覽器各自連接一次。"
          >
            <DesktopFrame>
              <TopBar
                query={<SearchBar disabled />}
                status={{ text: "未連接", icon: "key" }}
                readOnly
              />
              <div class="flex flex-1 items-center justify-center bg-pane">
                <div class="flex w-120 flex-col gap-4 rounded-panel border border-border bg-canvas p-6 shadow-frame">
                  <span class="flex items-center gap-2 text-title font-semibold">
                    <span class="text-accent">
                      <Icon name="key" size="size-5" />
                    </span>
                    連接 Raindrop
                  </span>
                  <span class="text-body text-muted">
                    wenmarks 直接讀寫你的 Raindrop 書籤。到 Raindrop 的 設定 › 整合 建立一個 app，按「Create test
                    token」，把 token 貼到這裡。
                  </span>
                  <TextField label="個人 token" state="focus" placeholder="貼上 token" width="w-full" />
                  <div class="flex items-center gap-3">
                    <Button label="連接" tone="primary" />
                    <span class="text-caption text-muted">
                      第一次會拉下全部書籤：10,000 個約 200 次呼叫、2 分鐘。
                    </span>
                  </div>
                </div>
              </div>
            </DesktopFrame>
          </Figure>
        </Row>
      </Section>

      <Section
        title="首次拉取"
        description="進度在頂端；已到的書籤立刻可以瀏覽、搜尋與編輯，計數隨著增加。"
      >
        <Row columns={1}>
          <Figure
            title="拉取中"
            caption="書籤由新到舊到達，所以最近存的先出現。tag 目錄最後才到，空 tag（例如 /生活/旅行）要等它到了才出現。拉取中可以編輯：寫入排在背景讀取之前。"
          >
            <DesktopShell
              query={<SearchBar />}
              status={{ text: "首次拉取中" }}
              banner={
                <Banner tone="info" icon="sync">
                  <span>已收到 1,250 個書籤（約 13%），約 1 分 45 秒後完成。</span>
                  <span class="w-96">
                    <Meter fill="w-1/8" />
                  </span>
                </Banner>
              }
              sidebar={<Sidebar active="view" tree={FIRST_PULL_TREE} states={{ 1: "selected" }} />}
              detail={<DetailPanel bookmark={AT_RUST[0]} url="https://doc.rust-lang.org/book/" />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["/", "搜尋"]]}
            >
              <ListHeader path={["root", "開發", "rust"]} count={1} trailing={<ViewTools />} />
              <BookmarkRow bookmark={AT_RUST[0]} state="selected" />
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
