// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { Button, BUTTON_TONES, CONTROL_STATES } from "../components/button.tsx";
import { CHIP_STATES, TagChip } from "../components/tag.tsx";
import { ROW_STATES, TreeRow } from "../components/tree.tsx";
import { KeyHints, NavItem, Stage } from "../components/chrome.tsx";
import { TREE } from "../sample.ts";
import { COLOR, COLOR_DARK } from "../theme.ts";

const TONE_LABEL = { primary: "主要", secondary: "次要", danger: "危險", ghost: "無框" } as const;
const ROW_NOTE: Record<string, string> = {
  focus: "鍵盤焦點：內框，永遠可見且唯一。",
  selected: "已選取但焦點在別處。",
  dropMove: "拖曳中，放開即移動。",
  dropCopy: "按住 ⇧ 拖曳書籤，放開即加 tag；拖的是 tag 時寫 + 連結。",
  checked: "Inbox 多選中的一列。",
};

export default function DesignSystem(): Markup {
  const appColors = Object.entries(COLOR).filter(([name]) => !["sheet", "ink", "rule", "note"].includes(name));
  return (
    <Page
      title="wenmarks 設計系統 · 基礎"
      subtitle="共用元件與各狀態。淺色與深色主題、繁體中文介面；桌面為 Firefox，手機為 iPhone 12。"
    >
      <Section
        title="色彩"
        description="App 主題的色票：淺色，以及深色（spec §8.10，同名角色的深色值）；頁面底色不屬於 App。"
      >
        {[["淺色", appColors], ["深色", Object.entries(COLOR_DARK)]].map(([label, colors]) => (
          <>
            <h3 class="mt-4 text-label font-semibold text-note">{label as string}</h3>
            <div class="mt-2 grid grid-cols-8 gap-3">
              {(colors as [string, string][]).map(([name, value]) => (
                <div class="flex flex-col gap-1">
                  <span class="h-10 rounded-control border border-rule" style={`background:${value}`} />
                  <span class="text-label font-semibold">{name}</span>
                  <span class="font-mono text-label text-note">{value}</span>
                </div>
              ))}
            </div>
          </>
        ))}
      </Section>

      <Section title="按鈕" description="桌面 32px；手機 44px 觸控高度。樣式只隨色調與狀態改變。">
        {BUTTON_TONES.map((tone) => (
          <Row columns={CONTROL_STATES.length}>
            {CONTROL_STATES.map((state) => (
              <Figure title={`${TONE_LABEL[tone]} · ${state}`}>
                <Stage>
                  <Button label={tone === "danger" ? "刪除" : "儲存"} tone={tone} state={state} />
                </Stage>
              </Figure>
            ))}
          </Row>
        ))}
      </Section>

      <Section title="tag" description="完整路徑，分隔線變淡。選取時反白；在選擇器中可移除。">
        <Row columns={CHIP_STATES.length + 1}>
          {CHIP_STATES.map((state) => (
            <Figure title={state}>
              <Stage>
                <TagChip path="/開發/rust/wasm" state={state} />
              </Stage>
            </Figure>
          ))}
          <Figure title="phone" caption="手機上 28px 高，可換行。">
            <Stage>
              <TagChip path="/開發/rust/wasm" size="phone" />
            </Stage>
          </Figure>
        </Row>
      </Section>

      <Section title="樹狀列" description="每層縮排 16px；數字是不重複計數，0 也顯示（變淡）。">
        <Row columns={3}>
          {ROW_STATES.map((state) => (
            <Figure title={state} caption={ROW_NOTE[state]}>
              <Stage width="w-64">
                <TreeRow node={TREE[1]} state={state} />
              </Stage>
            </Figure>
          ))}
        </Row>
        <Row columns={2}>
          <Figure title="整棵樹" caption="展開、收合、葉節點、零計數。">
            <Stage width="w-64" tone="pane">
              {TREE.map((node, index) => <TreeRow node={node} state={index === 2 ? "focus" : "default"} />)}
            </Stage>
          </Figure>
          <Figure title="側欄目的地" caption="目前所在處以底色標示。">
            <Stage width="w-64" tone="pane">
              <NavItem icon="tree" label="Tag tree" state="active" />
              <NavItem icon="inbox" label="收件匣" count={37} />
              <NavItem icon="health" label="健康檢查" count={12} />
              <NavItem icon="settings" label="設定" />
            </Stage>
          </Figure>
        </Row>
      </Section>

      <Section title="快捷鍵提示列" description="桌面底部；內容隨焦點所在的窗格改變。">
        <Row columns={1}>
          <Figure title="收件匣有焦點">
            <Stage width="w-200">
              <KeyHints
                hints={[["↑↓", "瀏覽"], ["Space", "選取"], ["T", "加 tag"], ["N", "下一個"], ["/", "搜尋"], [
                  "Esc",
                  "取消",
                ]]}
              />
            </Stage>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
