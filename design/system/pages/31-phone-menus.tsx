import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneLevel } from "../components/phone-filter.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { Menu, type MenuItem, TagPicker } from "../components/menu.tsx";
import { PhoneSheet } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { AT_RUST, RUST_CHILDREN } from "../sample.ts";

const TARGET = AT_RUST[1];

/// The bookmark menu: `⋯` and long-press open the same items (spec §8.8).
const BOOKMARK_ITEMS: MenuItem[] = [
  { label: "編輯…" },
  { label: "移動到…" },
  { label: "加 tag…" },
  { label: "移除「/開發/rust」" },
  "separator",
  { label: "刪除書籤…", tone: "danger" },
];

function RustScreen(props: { children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
        <PhoneLevel tags={RUST_CHILDREN} bookmarks={AT_RUST} />
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

export default function PhoneMenus(): Markup {
  return (
    <Page
      title="iPhone · 選單與長按"
      subtitle="spec §8.8。手機沒有拖曳與剪下貼上：每個書籤列與 tag 列都有 ⋯，選單裡的「移動到…」「加 tag…」（tag 列是「連結到…」）取代它們。"
    >
      <Section
        title="書籤選單"
        description="⋯ 與長按列的空白處開同一個選單；長按標題留給 iOS 的連結預覽，wenmarks 不攔截。"
      >
        <Row columns={3}>
          <Figure title="點 ⋯" caption="選單從按鈕往下長，不蓋住畫面。移除只移除目前這層的 tag，不刪書籤。">
            <RustScreen>
              <div class="absolute right-3 top-122">
                <Menu items={BOOKMARK_ITEMS} size="phone" title={TARGET.title} width="w-64" />
              </div>
            </RustScreen>
          </Figure>
          <Figure title="長按列的空白處" caption="列浮起、背景變暗，選單和 ⋯ 完全相同；只是捷徑。">
            <RustScreen>
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute inset-x-3 top-110 overflow-hidden rounded-panel shadow-menu">
                <PhoneBookmarkRow bookmark={TARGET} state="pressed" />
              </div>
              <div class="absolute left-3 top-140">
                <Menu items={BOOKMARK_ITEMS} size="phone" width="w-64" />
              </div>
            </RustScreen>
          </Figure>
          <Figure
            title="長按標題（iOS 系統）"
            caption="標題是一般連結：點一下開網址，長按是 Safari 自己的預覽與選單。"
          >
            <RustScreen>
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute inset-x-6 top-20 flex h-80 flex-col overflow-hidden rounded-panel bg-canvas shadow-menu">
                <span class="flex h-9 items-center gap-1.5 border-b border-border bg-pane px-3 text-phone-caption text-muted">
                  <Icon name="link" size="size-3.5" />
                  {TARGET.domain}
                </span>
                <div class="flex flex-col gap-2 p-4">
                  <span class="text-phone-title font-semibold">{TARGET.title}</span>
                  <span class="h-2 w-full rounded-full bg-hover" />
                  <span class="h-2 w-5/6 rounded-full bg-hover" />
                  <span class="h-2 w-2/3 rounded-full bg-hover" />
                </div>
              </div>
              <div class="absolute left-6 top-104">
                <Menu
                  items={[{ label: "打開" }, { label: "加入閱讀列表" }, { label: "拷貝連結" }, { label: "分享…" }]}
                  size="phone"
                  width="w-60"
                />
              </div>
            </RustScreen>
          </Figure>
        </Row>
      </Section>
      <Section
        title="tag 選單與「移動到…」"
        description="tag 的 ⋯ 和桌面右鍵選單同一組操作，剪下／複製／貼上換成「移動到…」「連結到…」（連結＝書籤加上對應的路徑，原 tag 保留）。"
      >
        <Row columns={2}>
          <Figure title="tag 列的 ⋯" caption="長按 tag 列的空白處也開這個選單。">
            <RustScreen>
              <div class="absolute right-12 top-70">
                <Menu
                  items={[
                    { label: "重新命名…" },
                    { label: "移動到…" },
                    { label: "連結到…" },
                    { label: "合併到…" },
                    { label: "描述…" },
                    "separator",
                    { label: "刪除 tag…", tone: "danger" },
                  ]}
                  size="phone"
                  title="/開發/rust/wasm"
                  width="w-60"
                />
              </div>
            </RustScreen>
          </Figure>
          <Figure
            title="移動到…"
            caption="同一個 tag 選擇器，填滿底部面板。「移動」把 /開發/rust 換成選的 tag；「加 tag…」則是加上它。"
          >
            <RustScreen>
              <PhoneSheet title="移動到" confirm="移動">
                <TagPicker
                  target={`「${TARGET.title}」從 /開發/rust 移到`}
                  selected={[]}
                  typed="閱讀/"
                  options={[
                    { path: "/閱讀/書", count: 44, highlighted: true },
                    { path: "/閱讀/待讀", count: 29 },
                    { path: "/閱讀/待讀/論文", count: 3 },
                  ]}
                  size="phone"
                />
              </PhoneSheet>
            </RustScreen>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
