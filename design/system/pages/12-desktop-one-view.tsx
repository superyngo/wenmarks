// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { Stage, TopBar } from "../components/chrome.tsx";
import { DesktopShell, ListHeader } from "../components/shell.tsx";
import { BookmarkRow, FolderRow } from "../components/bookmark.tsx";
import { Button, Segmented } from "../components/button.tsx";
import { EmptyState } from "../components/status.tsx";
import { Menu } from "../components/menu.tsx";
import { KeywordRow } from "../components/tree.tsx";
import {
  BelowLine,
  CHIP_MODES,
  ChipRow,
  FILTER_CHIP_STATES,
  FilterSidebar,
  KeywordChip,
  SearchBar,
  Suggestions,
} from "../components/filter.tsx";
import { type ChipMode, type Filter, type FilterChip, oneView, type TextMode } from "../sample.ts";

const OPEN = ["開發", "開發/rust"];
const HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "開啟"], ["E", "編輯"], ["/", "搜尋"], ["Esc", "返回"]];
const chip = (mode: ChipMode, name: string): FilterChip => ({ mode, name });

const THREE_GROUPS = [chip("must", "rust"), chip("any", "wasm"), chip("any", "async"), chip("not", "待讀")];
const MANY = [
  chip("must", "開發"),
  chip("must", "rust"),
  chip("any", "wasm"),
  chip("any", "async"),
  chip("any", "web"),
  chip("not", "待讀"),
  chip("not", "工具"),
  chip("not", "食譜"),
];

/// The whole app for one filter: every number and row comes from it.
function OneView(
  props: { filter: Filter; subtree?: boolean; row?: boolean },
): Markup {
  const { filter } = props;
  const view = oneView(filter, OPEN);
  const listed = props.subtree ? view.subtree : view.direct;
  const chips = filter.chips ?? [];
  return (
    <DesktopShell
      query={<SearchBar text={filter.text} mode={filter.textMode} chips={props.row ? [] : chips} />}
      banner={props.row && chips.length > 0 ? <ChipRow chips={chips} /> : undefined}
      sidebar={<FilterSidebar view={view} place={filter.place} />}
      panels={{ side: true, detail: false }}
      hints={HINTS}
    >
      <ListHeader
        path={filter.place ? ["root", ...filter.place.split("/")] : []}
        count={filter.place || props.subtree ? listed.length : undefined}
        trailing={
          <>
            {view.filtered ? <Button label="儲存查詢…" tone="secondary" /> : ""}
            <Segmented options={["只列這層", "含子 tag"]} active={props.subtree ? 1 : 0} />
          </>
        }
      />
      {view.filtered && !props.subtree && view.subtree.length > listed.length
        ? <BelowLine count={view.subtree.length} />
        : ""}
      {props.subtree ? "" : view.folders.map((node) => <FolderRow name={node.name} count={node.count} />)}
      {view.subtree.length === 0
        ? (
          <EmptyState icon="search" title="沒有符合的書籤" action={<Button label="清除篩選" tone="secondary" />}>
            {filter.place} 裡沒有書籤符合搜尋列的條件。
          </EmptyState>
        )
        : listed.map((bookmark) => {
          const { place } = filter;
          const inside = place ? bookmark.tags.filter((tag) => tag.startsWith(`${place}/`)) : [];
          const under = place && !bookmark.tags.includes(place)
            ? inside.map((tag) => tag.slice(place.length + 1)).join("、")
            : undefined;
          return <BookmarkRow bookmark={bookmark} under={under} />;
        })}
    </DesktopShell>
  );
}

/// The top of the window only, to compare where the chips sit.
function Strip(props: { children: Child }): Markup {
  return (
    <div class="w-320 overflow-hidden rounded-panel border border-frame bg-canvas font-sans text-text shadow-frame">
      {props.children}
    </div>
  );
}

function TextResult(props: { mode: TextMode }): Markup {
  const text = "rust 設計";
  const { subtree } = oneView({ text, textMode: props.mode }, []);
  return (
    <Stage width="w-190">
      <SearchBar text={text} mode={props.mode} />
      <div class="mt-3 flex h-40 flex-col">
        {subtree.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
      </div>
    </Stage>
  );
}

const MODE_TITLE: Record<ChipMode, string> = { must: "必須", any: "任一", not: "排除" };
const STATE_TITLE = { default: "平常", hover: "滑過", focus: "鍵盤焦點", open: "選單打開" } as const;

export default function DesktopOneView(): Markup {
  const typed = oneView({}, []).levels.flatMap((section) => section.rows).filter((row) => /^w/.test(row.name));
  return (
    <Page
      title="桌面 · 單一 view"
      subtitle="D134：Tag tree 和關鍵字是同一份結果的兩種篩選，同時放在左欄。頁上的數字都由同一組範例書籤算出。右側詳細面板不變，圖中收起。"
    >
      <Section
        title="瀏覽"
        description="導覽區只剩三項。左欄同時打開 Tag tree 和關鍵字，已存查詢和收藏集預設收起；四個區塊照舊可以開闔和拖曳高度。"
      >
        <Row columns={1}>
          <Figure
            title="root（預設）"
            caption="沒有選節點就停在 root：只列首層 folder，沒有 breadcrumbs。root 的數字是全部書籤，包括沒有 tag 的。"
          >
            <OneView filter={{}} />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="選了 開發/rust"
            caption="選了節點才出現 breadcrumbs。點 root（樹上或 breadcrumbs 的）取消選取。關鍵字的數字變成 開發/rust 底下的數量，0 的變淡，位置不動。"
          >
            <OneView filter={{ place: "開發/rust" }} />
          </Figure>
        </Row>
      </Section>

      <Section
        title="關鍵字 chip 的位置"
        description="同一組條件的兩種放法：必須 rust、wasm 或 async 任一、排除 待讀。"
      >
        <Row columns={1}>
          <Figure
            title="A · 搜尋列裡的右邊（你的提案）"
            caption="條件都在一個框裡，清單不會上下移動。放不下的收進 +N，要點開才看得到。"
          >
            <OneView filter={{ chips: THREE_GROUPS }} subtree />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="B · 搜尋列下面一行"
            caption="全部條件都看得到，再多就換行。代價：加第一個 chip 時，下面整個畫面往下移一行。"
          >
            <OneView filter={{ chips: THREE_GROUPS }} subtree row />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="A · 8 個 chip"
            caption="輸入框保留最小寬度，其餘 chip 收進 +N；點 +N 列出來，一樣可以改和清除。"
          >
            <Strip>
              <TopBar
                query={<SearchBar text="教學" chips={MANY} fits={4} moreOpen />}
                panels={{ side: true, detail: false }}
              />
              <div class="flex h-14 justify-center">
                <div class="mt-1 flex h-10 items-center gap-2 rounded-panel border border-border bg-canvas px-2 shadow-menu">
                  {MANY.slice(4).map((item) => <KeywordChip chip={item} />)}
                </div>
              </div>
            </Strip>
          </Figure>
          <Figure title="B · 8 個 chip" caption="一行放得下。">
            <Strip>
              <TopBar query={<SearchBar text="教學" />} panels={{ side: true, detail: false }} />
              <ChipRow chips={MANY} />
            </Strip>
          </Figure>
        </Row>
      </Section>

      <Section
        title="chip 的狀態與選單"
        description="點箭頭或名稱開選單，點 × 清除。箭頭和 × 一直都在，滑過時寬度不變。必須是預設，不寫字；任一和排除直接寫在 chip 上。"
      >
        <Row columns={4}>
          {FILTER_CHIP_STATES.map((state) => (
            <Figure title={STATE_TITLE[state]}>
              <Stage>
                <div class="flex gap-2">
                  {CHIP_MODES.map((mode) => (
                    <KeywordChip chip={chip(mode, { must: "rust", any: "wasm", not: "待讀" }[mode])} state={state} />
                  ))}
                </div>
              </Stage>
            </Figure>
          ))}
        </Row>
        <Row columns={4}>
          <Figure
            title="左欄的關鍵字"
            caption="點一下加入必須或拿掉，⇧-點排除，和現在一樣；任一從 chip 的選單選。左欄和 chip 永遠一致。"
          >
            <Stage width="w-60" tone="pane">
              <KeywordRow name="rust" count={3} mark="include" />
              <KeywordRow name="wasm" count={2} mark="any" />
              <KeywordRow name="待讀" count={0} mark="exclude" />
              <KeywordRow name="書" count={1} />
              <KeywordRow name="css" count={0} level="dim" />
            </Stage>
          </Figure>
          {CHIP_MODES.map((mode) => (
            <Figure title={`選單 · 目前是${MODE_TITLE[mode]}`}>
              <Stage>
                <div class="flex flex-col items-start gap-1">
                  <KeywordChip chip={chip(mode, "rust")} state="open" />
                  <Menu
                    items={[
                      { label: "必須（全都要有）", checked: mode === "must" },
                      { label: "任一（至少有一個）", checked: mode === "any" },
                      { label: "排除（都不能有）", checked: mode === "not" },
                    ]}
                  />
                </div>
              </Stage>
            </Figure>
          ))}
        </Row>
      </Section>

      <Section
        title="文字搜尋"
        description="找標題、網址、描述和備註。模糊／精確只管文字，不管 chip。"
      >
        <Row columns={2}>
          <Figure title="模糊（預設）· rust 設計" caption="每個詞都要出現，順序不拘。">
            <TextResult mode="fuzzy" />
          </Figure>
          <Figure title="精確 · rust 設計" caption="整句連續出現，大小寫不分。">
            <TextResult mode="exact" />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="打字時列出相符的關鍵字"
            caption="圖中打了 w。↓ 選、Enter 變成 chip，打的字清掉；不選就照文字搜尋。"
          >
            <Stage width="w-190">
              <SearchBar text="w" focus />
              <div class="mt-1 pl-8">
                <Suggestions rows={typed} active={0} />
              </div>
            </Stage>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="在 root 搜尋 rust · 只列這層"
            caption="開關不會自己變。folder 列出各自符合的數量；上面一行寫出含子 tag 共幾個，按「全部列出」才切換。只在有篩選、而且底下還有沒列出的書籤時出現。"
          >
            <OneView filter={{ text: "rust" }} />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="按了「全部列出」"
            caption="等於把開關切到「含子 tag」，並記在這台裝置，之後都這樣，直到你切回來。沒有 tag 的書籤也列出。"
          >
            <OneView filter={{ text: "rust" }} subtree />
          </Figure>
        </Row>
      </Section>

      <Section
        title="三種條件疊加"
        description="位置、關鍵字、文字同時成立才列出。"
      >
        <Row columns={1}>
          <Figure
            title="開發 ＋ rust ＋「設計」"
            caption="書籤都在 開發/rust，所以這一層只有 folder rust。樹的數字算進關鍵字和文字，但不受選了哪個節點影響，所以還是看得到別處有沒有。"
          >
            <OneView filter={{ place: "開發", chips: [chip("must", "rust")], text: "設計" }} />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="生活 ＋ rust：沒有結果"
            caption="選到的節點留在樹上，數字是 0。「清除篩選」清掉搜尋列，位置留著。"
          >
            <OneView filter={{ place: "生活", chips: [chip("must", "rust")] }} />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
