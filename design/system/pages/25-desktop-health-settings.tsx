import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Meter } from "../components/status.tsx";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { TextField } from "../components/field.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, Sidebar } from "../components/shell.tsx";
import { Button, Segmented } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import { CallNote } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { HealthView } from "../components/health.tsx";
import { APP } from "../sample.ts";

function SettingsGroup(props: { title: string; children: Child }): Markup {
  return (
    <section class="flex flex-col gap-2 rounded-panel border border-border p-4">
      <span class="text-title font-semibold">{props.title}</span>
      {props.children}
    </section>
  );
}

/// A tag spelled with a combining accent (not NFC), as a macOS file name often arrives.
const DECOMPOSED = "/生活/Cafe\u0301";

/// The settings page body; `theme` is the active 主題 option.
function SettingsBody(props: { theme: number }): Markup {
  return (
    <div class="grid grid-cols-2 gap-4 p-6">
      <SettingsGroup title="語言與主題">
        <TextField label="語言" state="filled" value="跟瀏覽器（繁體中文）" select width="w-full" />
        <div class="flex flex-col gap-1">
          <span class="text-caption font-medium text-muted">主題</span>
          <Segmented options={["跟系統", "淺色", "深色"]} active={props.theme} />
        </div>
        <span class="text-caption text-muted">跟著 Raindrop 帳號，每台裝置下次同步後一起換。</span>
      </SettingsGroup>
      <SettingsGroup title="Raindrop 連線">
        <TextField
          label="個人 token"
          state="disabled"
          value="set"
          masked
          message="已儲存在這個瀏覽器，不會再顯示。"
          width="w-full"
        />
        <div>
          <Button label="更換 token…" tone="secondary" />
        </div>
      </SettingsGroup>
      <SettingsGroup title="快取與同步">
        <dl class="grid grid-cols-2 gap-y-1 text-body">
          <dt class="text-muted">書籤</dt>
          <dd class="tabular-nums">2,146</dd>
          <dt class="text-muted">上次完整下載</dt>
          <dd>12/10 21:04</dd>
          <dt class="text-muted">上次差異同步</dt>
          <dd>2 分鐘前</dd>
          <dt class="text-muted">上次 ID 比對</dt>
          <dd>今天 09:12</dd>
        </dl>
        <div class="flex gap-2">
          <Button label="立即同步" tone="secondary" />
          <Button label="完整比對（約 45 次呼叫）" tone="secondary" />
        </div>
      </SettingsGroup>
      <SettingsGroup title="tag 目錄">
        <span class="text-body">備註空間 3,412 / 10,000 字元</span>
        <Meter fill="w-1/3" />
        <span class="text-caption text-muted">存放空 tag 與 tag 描述；超過上限的修改會被拒絕。</span>
      </SettingsGroup>
      <SettingsGroup title="匯出">
        <span class="text-caption text-muted">
          下載 wenmarks-export-20261217.json：書籤、收藏集、tag 目錄。不含 token。
        </span>
        <div>
          <Button label="匯出 JSON" tone="secondary" />
        </div>
      </SettingsGroup>
      <SettingsGroup title="健康檢查">
        <TextField
          label="路徑深度上限"
          state="filled"
          value="4"
          message="比這更深的路徑列為「路徑過深」。"
          width="w-full"
        />
      </SettingsGroup>
      <SettingsGroup title="關於">
        <span class="text-body">{APP.name} {APP.version} · 後端 Raindrop.io</span>
        <span class="text-caption text-accent">隱私說明</span>
      </SettingsGroup>
      <SettingsGroup title="登出">
        <span class="text-caption text-muted">
          清除這台瀏覽器上的 token 與快取；Raindrop 上的書籤不受影響。
        </span>
        <div>
          <Button label="登出並清除…" tone="danger" />
        </div>
      </SettingsGroup>
    </div>
  );
}

/// The 語言 dropdown, open: 跟瀏覽器 names what it resolves to on this device.
const LANGUAGES = ["跟瀏覽器（繁體中文）", "繁體中文", "简体中文", "English", "日本語"];

export default function DesktopHealthSettings(): Markup {
  return (
    <Page
      title="桌面 · 健康檢查與設定"
      subtitle="spec §8.6 與 §8.7。每個發現只提供對應的單一操作，什麼都不會自動執行。"
    >
      <Section title="健康檢查" description="一列一個發現，依檢查分組；選一列在右側看細節與操作的代價。">
        <Row columns={1}>
          <Figure
            title="14 個發現 · 選取「成員相同」"
            caption="未分類不在這裡重複計算：它就是收件匣（37）。按鈕帶「…」的會先開確認。"
          >
            <HealthView
              selected="成員相同"
              detail={
                <DetailPanel>
                  <span class="text-title font-semibold">成員相同</span>
                  <span class="text-body">這兩個 tag 標在同一組 9 個書籤上，可以合併成一個。</span>
                  <div class="flex flex-wrap items-center gap-1">
                    <TagChip path="/工具/書籤" />
                    <span class="text-muted">→</span>
                    <TagChip path="/開發/web/raindrop" />
                  </div>
                  <div class="flex flex-col gap-1 text-caption text-muted">
                    <span>Raindrop.io REST API 文件</span>
                    <span>Raindrop 瀏覽器擴充功能</span>
                    <span>還有 7 個…</span>
                  </div>
                  <CallNote>Raindrop 呼叫 3 次：重新命名 1 次＋tag 目錄 2 次</CallNote>
                  <span class="flex-1" />
                  <div class="flex gap-2">
                    <Button label="合併…" tone="primary" />
                  </div>
                </DetailPanel>
              }
            />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="選取「名稱不合規 · /生活/Café」"
            caption="這個 tag 的 é 是 e 加上重音符號兩個字元（常見於 macOS），看起來一樣，比對時卻不同。轉成 NFC 就是重新命名成單一字元的寫法；那個寫法已經有 tag 時合併過去。按了先確認，不會自動改。"
          >
            <HealthView
              selected={DECOMPOSED}
              detail={
                <DetailPanel>
                  <span class="text-title font-semibold">名稱不合規 · 不是 NFC</span>
                  <span class="text-body">名稱看起來一樣，但用了另一種字元寫法，會和同名的 tag 分成兩個。</span>
                  <div class="flex flex-wrap items-center gap-1">
                    <TagChip path={DECOMPOSED} />
                    <span class="text-muted">→</span>
                    <TagChip path="/生活/Café" />
                  </div>
                  <span class="text-caption text-muted">é 寫成 e＋重音符號（2 個字元）→ é（1 個字元）· 3 個書籤</span>
                  <CallNote>Raindrop 呼叫 3 次：重新命名 1 次＋tag 目錄 2 次</CallNote>
                  <span class="flex-1" />
                  <div class="flex gap-2">
                    <Button label="轉成 NFC…" tone="primary" />
                  </div>
                </DetailPanel>
              }
            />
          </Figure>
        </Row>
      </Section>

      <Section title="設定" description="語言與主題、token、快取與同步、tag 目錄空間、匯出、登出；版本號在頂列與這裡。">
        <Row columns={1}>
          <Figure
            title="設定"
            caption="token 只顯示「已設定」，存好就不再顯示。登出清掉這台瀏覽器的 token 與快取，不動 Raindrop 上的資料。"
          >
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="settings" />}
              hints={[["Tab", "下一個"], ["Enter", "執行"]]}
            >
              <SettingsBody theme={0} />
            </DesktopShell>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="設定 · 深色，語言選單打開"
            caption="深色用同一組角色 token 的深色值。語言選單每個語言用它自己的寫法；跟瀏覽器後面寫出這台裝置判斷出的語言。"
          >
            <div class="theme-dark">
              <DesktopShell
                query={<SearchBar />}
                sidebar={<Sidebar active="settings" />}
                hints={[["↑↓", "瀏覽"], ["Enter", "選擇"], ["Esc", "關閉"]]}
                layer={
                  <div class="absolute left-[282px] top-[176px]">
                    <Menu
                      width="w-[453px]"
                      items={LANGUAGES.map((label, index) => ({ label, state: index === 3 ? "hover" : "default" }))}
                    />
                  </div>
                }
              >
                <SettingsBody theme={2} />
              </DesktopShell>
            </div>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
