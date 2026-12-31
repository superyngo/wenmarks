import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneTagRow } from "../components/tree.tsx";
import { BOOKMARK_ROW_STATES, BookmarkRow, PhoneBookmarkRow } from "../components/bookmark.tsx";
import { FIELD_STATES, QueryField, TextField } from "../components/field.tsx";
import { Menu, TagPicker } from "../components/menu.tsx";
import { Stage } from "../components/chrome.tsx";
import { BOOKMARKS, INBOX } from "../sample.ts";

const ROW_NOTE: Record<string, string> = {
  focus: "鍵盤焦點：內框，永遠可見且唯一。",
  selected: "已選取但焦點在別處。",
  dropMove: "拖曳中，放開即移動。",
  dropCopy: "按住 ⇧ 拖曳書籤，放開即加 tag；拖的是 tag 時寫 + 連結。",
  checked: "Inbox 多選中的一列。",
};

export default function DesignComponents(): Markup {
  return (
    <Page
      title="wenmarks 設計系統 · 清單與輸入"
      subtitle="共用元件與各狀態。亮色主題、繁體中文介面；桌面為 Firefox，手機為 iPhone 12。"
    >
      <Section title="書籤列（桌面）" description="52px：標題、網域、tag、日期。多選框只在收件匣顯示。">
        {BOOKMARK_ROW_STATES.map((state) => (
          <Row columns={1}>
            <Figure title={state} caption={ROW_NOTE[state]}>
              <Stage width="w-200">
                <BookmarkRow
                  bookmark={state === "checked" ? INBOX[0] : BOOKMARKS[1]}
                  state={state}
                  checkbox={state === "checked"}
                />
              </Stage>
            </Figure>
          </Row>
        ))}
      </Section>

      <Section title="手機列" description="44px 以上觸控高度；每列都有 ⋯，長按標題以外的地方開同一個選單。">
        <Row columns={3}>
          <Figure title="tag 列">
            <Stage width="w-97.5">
              <PhoneTagRow name="rust" count={128} />
              <PhoneTagRow name="旅行" count={0} leaf />
            </Stage>
          </Figure>
          <Figure title="書籤列" caption="點標題開網址；長按連結保留 iOS 預覽。">
            <Stage width="w-97.5">
              <PhoneBookmarkRow bookmark={BOOKMARKS[0]} />
            </Stage>
          </Figure>
          <Figure title="書籤列 · 多選" caption="收件匣多選模式。">
            <Stage width="w-97.5">
              <PhoneBookmarkRow bookmark={INBOX[1]} checkbox state="checked" />
            </Stage>
          </Figure>
        </Row>
      </Section>

      <Section
        title="查詢列（手機）"
        description="taganize 語法；排除 -x 紅色、+x 綠色。桌面的搜尋列和 chip 見第 12 頁。"
      >
        <Row columns={FIELD_STATES.length - 2}>
          <Figure title="empty">
            <Stage>
              <QueryField state="empty" width="w-72" />
            </Stage>
          </Figure>
          <Figure title="focus">
            <Stage>
              <QueryField state="focus" query="/開發/rust -async" width="w-72" />
            </Stage>
          </Figure>
          <Figure title="error" caption="查詢無法解析時，結果維持上一次。">
            <Stage>
              <QueryField state="error" query="(開發|閱讀" width="w-72" message="括號沒有閉合" />
            </Stage>
          </Figure>
        </Row>
      </Section>

      <Section title="欄位" description="編輯、新增與設定共用。">
        <Row columns={FIELD_STATES.length}>
          {FIELD_STATES.map((state) => (
            <Figure title={state}>
              <Stage>
                <TextField
                  label="網址"
                  state={state}
                  width="w-48"
                  value={state === "empty" ? undefined : "https://tokio.rs/tokio/tutorial"}
                  placeholder="https://"
                  message={state === "error" ? "已有相同網址的書籤" : undefined}
                />
              </Stage>
            </Figure>
          ))}
        </Row>
      </Section>

      <Section title="選單與 tag 選擇器" description="同一個選單元件用於桌面右鍵與手機 ⋯。">
        <Row columns={3}>
          <Figure title="書籤選單（桌面）" caption="刪除進 Raindrop 垃圾桶，執行前會再確認。">
            <Menu
              items={[
                { label: "開啟", shortcut: "Enter" },
                { label: "編輯", shortcut: "E", state: "hover" },
                { label: "加 tag…", shortcut: "T" },
                "separator",
                { label: "剪下", shortcut: "⌘X" },
                { label: "複製", shortcut: "⌘C" },
                { label: "貼上", shortcut: "⌘V", state: "disabled" },
                "separator",
                { label: "刪除", shortcut: "⌫", tone: "danger" },
              ]}
            />
          </Figure>
          <Figure title="⋯ 選單（手機）" caption="移動到… / 加 tag… / 移除（spec §8.8）。">
            <Menu
              size="phone"
              width="w-64"
              title="wasm-bindgen 使用指南"
              items={[
                { label: "移動到…" },
                { label: "加 tag…" },
                { label: "編輯" },
                "separator",
                { label: "從「/開發/rust/wasm」移除", tone: "danger" },
              ]}
            />
          </Figure>
          <Figure title="tag 選擇器" caption="輸入即補全既有 tag；最後一列直接建立新 tag。">
            <TagPicker
              target="為 3 個書籤加 tag"
              selected={["/閱讀/待讀"]}
              typed="/開發/da"
              width="w-80"
              options={[
                { path: "/開發/database", count: 42, highlighted: true },
                { path: "/開發/data-viz", count: 7 },
                { path: "/開發/da", create: true },
              ]}
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
