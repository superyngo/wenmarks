// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneLevel, PhoneRoot } from "../components/phone-filter.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { TextField } from "../components/field.tsx";
import { Button } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import { PhoneAlert, Toast } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { Banner, EmptyState, Meter } from "../components/status.tsx";
import { AT_RUST, FIRST_PULL_TREE, INBOX, RUST_CHILDREN } from "../sample.ts";

export default function PhoneStates(): Markup {
  return (
    <Page
      title="iPhone · 狀態"
      subtitle="意思與規則同桌面三頁（第一次開啟、離線與空白、限流與錯誤）；這裡只畫手機上放在哪裡。"
    >
      <Section
        title="連接與同步"
        description="手機沒有頂端狀態列：進度與限流放在導覽列下的橫幅或提示裡。"
      >
        <Row columns={3}>
          <Figure title="連接 Raindrop" caption="同桌面的連接畫面，沒有分頁列。從主畫面開，token 才不會被 iOS 清掉。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="wenmarks" />}>
                <div class="flex flex-1 flex-col gap-4 bg-pane px-4 pt-8">
                  <span class="flex items-center gap-2 text-phone-title font-semibold">
                    <span class="text-accent">
                      <Icon name="key" size="size-6" />
                    </span>
                    連接 Raindrop
                  </span>
                  <span class="text-phone-caption text-muted">
                    wenmarks 直接讀寫你的 Raindrop 書籤。到 Raindrop 的 設定 › 整合 建立一個 app，按「Create test
                    token」，把 token 貼到這裡。
                  </span>
                  <TextField label="個人 token" state="focus" placeholder="貼上 token" width="w-full" size="phone" />
                  <Button label="連接" tone="primary" size="phone" />
                </div>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="首次拉取" caption="橫幅在每個分頁頂端（書籤分頁在搜尋框下面），拉完自動消失。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="書籤" large />} tabs={0} inbox={5}>
                <PhoneRoot
                  tags={FIRST_PULL_TREE.filter((node) => node.depth === 0)}
                  banner={
                    <Banner tone="info" icon="sync" size="phone">
                      <span>已收到 1,250 個書籤，約 1 分 45 秒後完成。</span>
                      <Meter fill="w-1/8" />
                    </Banner>
                  }
                />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="批次等待限流" caption="進度與倒數都在提示裡，倒數結束自動繼續。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing="完成" large />}>
                {INBOX.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} checkbox state="checked" />)}
              </PhoneScreen>
              <Toast size="phone">加 tag /閱讀/書：18 / 40 · 限流，12 秒後繼續</Toast>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>

      <Section title="離線、空白與錯誤" description="離線用橫幅；空白狀態是同一個元件的手機字級；錯誤用 iOS 警告框。">
        <Row columns={3}>
          <Figure
            title="離線"
            caption="⋯ 選單照樣打開，編輯項目全部停用；瀏覽與搜尋照常。token 被拒也是同樣的橫幅（紅色）。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
                <PhoneLevel
                  tags={RUST_CHILDREN}
                  bookmarks={AT_RUST}
                  banner={
                    <Banner tone="warn" icon="offline" size="phone">離線：可以瀏覽與搜尋，連線後才能編輯。</Banner>
                  }
                />
              </PhoneScreen>
              <div class="absolute right-3 top-132">
                <Menu
                  items={[
                    { label: "編輯…", state: "disabled" },
                    { label: "移動到…", state: "disabled" },
                    { label: "加 tag…", state: "disabled" },
                    { label: "移除「/開發/rust」", state: "disabled" },
                    "separator",
                    { label: "刪除書籤…", state: "disabled" },
                  ]}
                  size="phone"
                  title={AT_RUST[1].title}
                  width="w-64"
                />
              </div>
            </PhoneFrame>
          </Figure>
          <Figure title="收件匣清空" caption="分頁列的數字跟著消失。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" large />} tabs={1} inbox={0}>
                <EmptyState icon="check" title="收件匣是空的" size="phone">每個書籤都有 tag 了。</EmptyState>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="寫入失敗" caption="tag 目錄不見了也用警告框，按鈕是「稍後」與「重建」。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing="完成" large />}>
                {INBOX.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} checkbox state="checked" />)}
              </PhoneScreen>
              <PhoneAlert title="加 tag 停在第 19 個" actions={["稍後", "重試 22 個"]}>
                「CSS grid 版面指南」不確定有沒有寫入：連不上 api.raindrop.io。前 18 個已經加上 /閱讀/書，剩下 22
                個還沒確認。
              </PhoneAlert>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
