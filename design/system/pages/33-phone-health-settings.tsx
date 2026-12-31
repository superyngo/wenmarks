// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Meter } from "../components/status.tsx";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { CallNote } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { Icon } from "../components/icon.tsx";
import { APP, FINDINGS } from "../sample.ts";

/// An iOS inset group: a caption above white rows on the grey screen.
function Group(props: { title: string; children: Child }): Markup {
  return (
    <section class="flex flex-col gap-1.5 px-4">
      <span class="px-3 text-phone-caption text-muted">{props.title}</span>
      <div class="flex flex-col overflow-hidden rounded-panel bg-canvas">{props.children}</div>
    </section>
  );
}

function Item(
  props: { label: string; value?: string; tone?: "default" | "accent" | "danger"; more?: boolean; checked?: boolean },
): Markup {
  const tone = props.tone === "accent" ? "text-accent" : props.tone === "danger" ? "text-danger" : "text-text";
  return (
    <span class={`flex min-h-11 items-center justify-between border-b border-border px-3 text-phone-body ${tone}`}>
      <span>{props.label}</span>
      <span class="flex items-center gap-1">
        {props.value ? <span class="text-muted">{props.value}</span> : ""}
        {props.more
          ? (
            <span class="text-dim">
              <Icon name="chevronRight" size="size-4" />
            </span>
          )
          : ""}
        {props.checked
          ? (
            <span class="text-accent">
              <Icon name="check" size="size-5" />
            </span>
          )
          : ""}
      </span>
    </span>
  );
}

/// The settings list; `theme` and `sync` are the 主題 and 同步狀態 values shown.
function SettingsList(props: { theme: string; sync: string }): Markup {
  return (
    <div class="flex flex-1 flex-col gap-3 bg-pane pt-3">
      <Group title="語言與主題">
        <Item label="語言" value="跟瀏覽器（繁體中文）" more />
        <Item label="主題" value={props.theme} more />
      </Group>
      <Group title="RAINDROP">
        <Item label="個人 token" value="••••••••" />
        <Item label="更換 token…" tone="accent" />
      </Group>
      <Group title="快取與同步">
        <Item label="書籤" value="2,146" />
        <Item label="同步狀態" value={props.sync} />
        <Item label="上次同步" value="2 分鐘前" />
        <Item label="上次完整比對" value="8 小時前" />
        <Item label="立即同步" tone="accent" />
        <Item label="完整比對（約 45 次呼叫）" tone="accent" />
        <Item label="同步紀錄" more />
      </Group>
      <Group title="tag 目錄與健康">
        <span class="flex flex-col gap-1.5 border-b border-border px-3 py-2.5 text-phone-body">
          <span class="flex justify-between">
            備註空間<span class="text-muted">3,412 / 10,000</span>
          </span>
          <Meter fill="w-1/3" />
        </span>
        <Item label="路徑深度上限" value="4" />
      </Group>
      <Group title="其他">
        <Item label="匯出 JSON" tone="accent" />
        <Item label="關於" value={`${APP.name} ${APP.version}`} />
        <Item label="隱私說明" more />
        <Item label="登出並清除…" tone="danger" />
      </Group>
    </div>
  );
}

const LANGUAGES = ["跟瀏覽器（繁體中文）", "繁體中文", "简体中文", "English", "日本語"];

const RECORD = [
  "12-25 08:02:10 · GET /raindrops/0 search p0 · TimeoutError: timed out · 30.0 s",
  "12-25 08:01:40 · sync now",
  "12-25 08:01:05 · GET /raindrops/0 p0-42 · 200 · 1.2 s · left 196",
  "12-25 08:01:02 · start",
];

export default function PhoneHealthSettings(): Markup {
  return (
    <Page
      title="iPhone · 健康檢查與設定"
      subtitle="spec §8.6 與 §8.7，內容與桌面相同（見「桌面 · 健康檢查與設定」），換成手機的清單與下鑽。"
    >
      <Section title="健康與設定" description="健康是清單點進細節；設定是 iOS 的分組清單。">
        <Row columns={3}>
          <Figure title="健康 · 發現清單" caption="依檢查分組，一列一個發現；往下捲看其餘的。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="健康" large />} tabs={2}>
                {FINDINGS.map((finding) => (
                  <>
                    {finding.check ? <GroupLabel label={finding.check} size="phone" /> : ""}
                    <div class="flex min-h-11 items-center gap-2 border-b border-border py-2 pl-4 pr-3">
                      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                        {finding.tags.map((tag) => <TagChip path={tag} size="phone" />)}
                        {finding.note ? <span class="text-phone-caption text-muted">{finding.note}</span> : ""}
                      </div>
                      <span class="text-dim">
                        <Icon name="chevronRight" size="size-4" />
                      </span>
                    </div>
                  </>
                ))}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="健康 · 成員相同" caption="細節寫出建議的操作與它的呼叫次數；按了還會先確認。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="成員相同" back="健康" />} tabs={2}>
                <div class="flex flex-1 flex-col gap-4 p-4 text-phone-body">
                  <span>這兩個 tag 標在同一組 9 個書籤上，可以合併成一個。</span>
                  <div class="flex flex-wrap items-center gap-1">
                    <TagChip path="/工具/書籤" size="phone" />
                    <span class="text-muted">→</span>
                    <TagChip path="/開發/web/raindrop" size="phone" />
                  </div>
                  <div class="flex flex-col gap-1 text-phone-caption text-muted">
                    <span>Raindrop.io REST API 文件</span>
                    <span>Raindrop 瀏覽器擴充功能</span>
                    <span>還有 7 個…</span>
                  </div>
                  <CallNote>Raindrop 呼叫 3 次：重新命名 1 次＋tag 目錄 2 次</CallNote>
                  <span class="flex-1" />
                  <span class="flex h-12 items-center justify-center rounded-panel bg-accent-fill font-semibold text-accent-ink">
                    合併…
                  </span>
                </div>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="設定" caption="token 只顯示遮罩。登出會清掉這支 iPhone 上的 token 與快取。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="設定" />} tabs={3}>
                <SettingsList theme="跟系統" sync="已同步" />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
        <Row columns={3}>
          <Figure
            title="設定 · 語言"
            caption="點「語言」或「主題」進下一層，一列一個選項，打勾的是目前的。語言用它自己的寫法；改了馬上套用，跟著帳號同步。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="語言" back="設定" />} tabs={3}>
                <div class="flex flex-1 flex-col gap-3 bg-pane pt-3">
                  <Group title="跟著 Raindrop 帳號，每台裝置同步後一起換">
                    {LANGUAGES.map((label, index) => <Item label={label} checked={index === 0} />)}
                  </Group>
                </div>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure
            title="設定 · 同步紀錄"
            caption="最近 100 行，新的在上；連續的頁合成一行。重開 App 還在，登出就清掉。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="同步紀錄" back="設定" />} tabs={3}>
                <div class="flex flex-1 flex-col gap-3 bg-pane pt-3">
                  <Group title="最近的請求，不含 token 或書籤內容">
                    <Item label="複製紀錄" tone="accent" />
                    {RECORD.map((line) => (
                      <span class="break-words border-b border-border px-3 py-2 text-phone-caption tabular-nums">
                        {line}
                      </span>
                    ))}
                  </Group>
                </div>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure
            title="設定 · 深色"
            caption="深色用同一組角色 token 的深色值；狀態列跟著主題變深。同步中會顯示完整比對的進度。"
          >
            <PhoneFrame dark>
              <PhoneScreen nav={<PhoneNavBar title="設定" />} tabs={3}>
                <SettingsList theme="深色" sync="同步中 34%" />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
