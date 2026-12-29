// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Banner } from "../components/status.tsx";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame, Stage } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneRoot } from "../components/phone-filter.tsx";
import { Icon } from "../components/icon.tsx";
import { APP, TREE } from "../sample.ts";

/// The wenmarks Home Screen icon: the tree glyph on the accent colour. `size` is a Tailwind size class.
function AppIcon(props: { size: string; glyph: string }): Markup {
  return (
    <span
      class={`flex shrink-0 items-center justify-center rounded-panel bg-accent-fill text-accent-ink ${props.size}`}
    >
      <Icon name="tree" size={props.glyph} />
    </span>
  );
}

const OTHER_APPS = ["Safari", "郵件", "照片", "相機", "地圖", "天氣", "備忘錄", "設定", "時鐘", "日曆", "音樂"];

function SpringboardApp(props: { label: string; self?: boolean }): Markup {
  return (
    <span class="flex flex-col items-center gap-1 text-micro">
      {props.self ? <AppIcon size="size-15" glyph="size-8" /> : <span class="size-15 rounded-panel bg-frame" />}
      {props.label}
    </span>
  );
}

export default function PhoneHomeScreen(): Markup {
  return (
    <Page
      title="iPhone · 主畫面 Web App"
      subtitle="spec §2：iPhone 透過 HTTPS 開，加到主畫面才不受 Safari 7 天清除儲存的限制。"
    >
      <Section
        title="從 Safari 到主畫面"
        description="在 Safari 分頁裡開時，頂端提醒一次；從主畫面開時沒有 Safari 的網址列，就是其他頁面的樣子。"
      >
        <Row columns={3}>
          <Figure title="Safari 分頁裡" caption="只在不是主畫面模式時出現；可以關掉，下次在 Safari 開還會再出現。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="書籤" large />} tabs={0}>
                <PhoneRoot
                  tags={TREE.filter((node) => node.depth === 0)}
                  banner={
                    <Banner tone="warn" size="phone" dismiss>
                      在 Safari 分頁裡，7 天沒打開，iOS 會清掉這裡的快取與 token。按分享 → 「加入主畫面」就不會。
                    </Banner>
                  }
                />
              </PhoneScreen>
              <div class="flex shrink-0 flex-col gap-2 border-t border-border bg-pane px-4 pb-1 pt-2">
                <span class="flex h-10 items-center justify-center rounded-panel bg-canvas text-phone-caption text-text shadow-frame">
                  wenmarks.turkeyang.net
                </span>
                <span class="flex justify-between px-2 text-accent">
                  <Icon name="chevronLeft" size="size-6" />
                  <Icon name="chevronRight" size="size-6" />
                  <Icon name="share" size="size-6" />
                  <Icon name="folder" size="size-6" />
                </span>
              </div>
            </PhoneFrame>
          </Figure>
          <Figure title="主畫面" caption="名稱用 wenmarks，圖示是 Tag tree 圖形；其他圖示只是示意。">
            <PhoneFrame>
              <div class="flex flex-1 flex-col justify-between bg-accent-soft px-6 pb-3 pt-6">
                <div class="grid grid-cols-4 gap-x-4 gap-y-6">
                  {OTHER_APPS.slice(0, 7).map((label) => <SpringboardApp label={label} />)}
                  <SpringboardApp label={APP.name} self />
                  {OTHER_APPS.slice(7).map((label) => <SpringboardApp label={label} />)}
                </div>
                <div class="grid grid-cols-4 gap-x-4 rounded-device bg-canvas/60 p-3">
                  {[0, 1, 2, 3].map(() => <span class="size-15 rounded-panel bg-frame" />)}
                </div>
              </div>
            </PhoneFrame>
          </Figure>
          <Figure title="圖示" caption="apple-touch-icon 180×180，主畫面顯示 60×60；圖檔是方的，圓角由 iOS 加。">
            <Stage tone="pane">
              <div class="flex items-end gap-6 p-4">
                <AppIcon size="size-45" glyph="size-24" />
                <AppIcon size="size-15" glyph="size-8" />
              </div>
            </Stage>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
