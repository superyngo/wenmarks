// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { QueryField, TextField } from "../components/field.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import { CallNote, Dialog } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { HealthView } from "../components/health.tsx";
import {
  BOOKMARKS,
  FILTERED_TREE,
  PIVOT_BOOKMARKS,
  PIVOT_CONTEXTS,
  PIVOT_ROWS,
  SAVED,
  STALE_SAVED,
  TREE,
} from "../sample.ts";

const QUERY = "rust -async";
const RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => tag.split("/").includes("rust")));
const RESULT = BOOKMARKS.filter((bookmark) =>
  bookmark.tags.some((tag) => tag.split("/").includes("rust")) &&
  !bookmark.tags.some((tag) => tag.split("/").includes("async"))
);

/// The tree filtered by the query, with the saved queries under it. `selected` marks a saved row.
function QueryView(props: { selected?: string; layer?: Markup }): Markup {
  return (
    <DesktopShell
      query={<QueryField state="filled" query={QUERY} width="w-96" />}
      sidebar={
        <Sidebar
          active="tree"
          tree={FILTERED_TREE}
          filtered
          saved={SAVED}
          savedStates={props.selected ? { [props.selected]: "selected" } : undefined}
        />
      }
      detail={props.layer ? undefined : <DetailPanel bookmark={RESULT[0]} />}
      hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"], ["Esc", "清除查詢"]]}
      layer={props.layer}
    >
      <ListHeader path={["查詢結果"]} count={RESULT.length} trailing={<Button label="儲存查詢…" tone="secondary" />} />
      {RESULT.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
    </DesktopShell>
  );
}

function SaveDialog(props: { name: string; taken?: boolean }): Markup {
  return (
    <Dialog
      title="儲存查詢"
      actions={
        <>
          <Button label="取消" tone="secondary" />
          <Button label={props.taken ? "覆蓋" : "儲存"} tone="primary" />
        </>
      }
    >
      <TextField
        label="名稱"
        state="focus"
        value={props.name}
        width="w-full"
        message={props.taken ? "已有同名查詢（食譜 湯），覆蓋後換成目前的查詢。" : undefined}
      />
      <span class="text-muted">查詢：{QUERY}</span>
      <CallNote>Raindrop 呼叫 2 次：標籤目錄</CallNote>
    </Dialog>
  );
}

/// The pivot on rust; `row` is the selected row of the merged tree.
function PivotView(props: { row: number; path: string[]; bookmarks: typeof PIVOT_BOOKMARKS }): Markup {
  return (
    <DesktopShell
      query={<QueryField state="empty" width="w-96" />}
      sidebar={
        <Sidebar active="flat" pivot={{ keyword: "rust", rows: PIVOT_ROWS }} states={{ [props.row]: "selected" }} />
      }
      detail={<DetailPanel bookmark={props.bookmarks[0]} />}
      hints={[["↑↓", "瀏覽"], ["→←", "展開/收合"], ["Enter", "開啟"], ["Esc", "回關鍵字"]]}
    >
      <ListHeader path={["關鍵字", ...props.path]} count={props.bookmarks.length} />
      <div class="flex h-9 shrink-0 items-center gap-2 border-b border-border bg-pane px-3 text-caption">
        <span class="text-muted">rust 出現在</span>
        {PIVOT_CONTEXTS.map((context) => <Button label={`${context.name} · ${context.count}`} tone="secondary" />)}
      </div>
      {props.bookmarks.map((bookmark, index) => (
        <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
      ))}
    </DesktopShell>
  );
}

const EMPTY = ["生活/旅行", "工作/舊專案", "工作/舊專案/草稿"];

export default function DesktopDerived(): Markup {
  return (
    <Page
      title="桌面 · 已存查詢、彙整、清除空標籤"
      subtitle="taganize-design 的 view.derived（Saved query、Pivot）與 op.cleanup-empty。BACKLOG D64–D66。"
    >
      <Section
        title="已存查詢"
        description="替目前的查詢取名字，固定在側欄收藏集上方，標籤樹和關鍵字兩個畫面都有；點一下在原畫面套用。沒有已存查詢時不顯示這一組。"
      >
        <Row columns={1}>
          <Figure
            title="關鍵字畫面也列出"
            caption="清單很長時，這一組固定在下方不跟著捲。點一下留在關鍵字畫面：清單列出結果，關鍵字標出包含與排除。↑↓ 走過最後一個關鍵字進到這一組，Enter 開啟。"
          >
            <DesktopShell
              query={<QueryField state="filled" query={QUERY} width="w-96" />}
              sidebar={
                <Sidebar active="flat" query={QUERY} saved={SAVED} savedStates={{ [SAVED[0].name]: "selected" }} />
              }
              detail={<DetailPanel bookmark={RESULT[0]} />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"], ["Esc", "清除查詢"]]}
            >
              <ListHeader
                path={["查詢結果"]}
                count={RESULT.length}
                trailing={<Button label="儲存查詢…" tone="secondary" />}
              />
              {RESULT.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="有查詢時可以儲存"
            caption="列表標題右邊多一個「儲存查詢…」。已存查詢的數字是現在符合的書籤數，不受目前查詢影響；0 的變淡。"
          >
            <QueryView />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure title="命名" caption="同名時按鈕變成「覆蓋」。只存查詢文字，不含收藏集篩選。">
            <QueryView layer={<SaveDialog name="rust 不含 async" />} />
          </Figure>
          <Figure title="同名" caption="覆蓋可以復原。">
            <QueryView layer={<SaveDialog name="舊食譜" taken />} />
          </Figure>
          <Figure
            title="開啟後的選單（右鍵、⇧F10）"
            caption="開啟＝把查詢填進查詢列，停在標籤樹頂層。三個操作都可以復原；離線時變灰，開啟仍可用。"
          >
            <QueryView
              selected="rust 不含 async"
              layer={
                <div class="absolute left-32 top-115">
                  <Menu
                    items={[{ label: "重新命名…" }, { label: "以目前查詢更新" }, "separator", {
                      label: "刪除",
                      tone: "danger",
                    }]}
                  />
                </div>
              }
            />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="查詢裡的標籤不見了 · 標籤樹（D115）"
            caption="標籤改名或刪除後，對不到標籤的詞寫在名稱下面，放大鏡換成警告。第一列：排除的標籤不見了，數字反而變多。第三列：路徑不見了，數字是 0。第四列：寫不下時截斷，滑鼠停留顯示全部。沒問題的第二列不變。"
          >
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              sidebar={<Sidebar active="tree" tree={TREE.filter((node) => node.depth === 0)} saved={STALE_SAVED} />}
              detail={<DetailPanel bookmark={BOOKMARKS[0]} />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"]]}
            >
              <ListHeader path={["全部書籤"]} count={BOOKMARKS.length} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
          <Figure
            title="查詢裡的標籤不見了 · 關鍵字，開啟第一列"
            caption="仍可開啟、改名、更新、刪除；查詢文字不會自動改寫。修正方式：改好查詢列，再用選單的「以目前查詢更新」。"
          >
            <DesktopShell
              query={<QueryField state="filled" query={STALE_SAVED[0].query} width="w-96" />}
              sidebar={
                <Sidebar
                  active="flat"
                  query={STALE_SAVED[0].query}
                  saved={STALE_SAVED}
                  savedStates={{ [STALE_SAVED[0].name]: "selected" }}
                />
              }
              detail={<DetailPanel bookmark={RUST[0]} />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"], ["Esc", "清除查詢"]]}
            >
              <ListHeader path={["查詢結果"]} count={RUST.length} />
              {RUST.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section title="彙整（Pivot）" description="把所有含某個關鍵字的標籤，以它為根併成一棵樹。入口在關鍵字的選單。">
        <Row columns={1}>
          <Figure title="關鍵字選單" caption="原本的加入、排除、拿掉之後多一項。">
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              sidebar={<Sidebar active="flat" keywordStates={{ rust: "focus" }} />}
              hints={[["↑↓", "瀏覽"], ["⇧F10", "選單"]]}
              layer={
                <div class="absolute left-32 top-126">
                  <Menu
                    items={[
                      { label: "加入" },
                      { label: "排除" },
                      { label: "拿掉", state: "disabled" },
                      "separator",
                      { label: "彙整「rust」", state: "hover" },
                    ]}
                  />
                </div>
              }
            >
              <ListHeader path={["全部書籤"]} count={BOOKMARKS.length} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
          <Figure
            title="根：rust"
            caption="rust、開發/rust、閱讀/rust 併成一列；清單只列直接標在這三個標籤的書籤。上方寫出它原本在哪裡，點一下開啟真正的標籤。查詢照樣篩選這棵樹。"
          >
            <PivotView row={0} path={["rust"]} bookmarks={PIVOT_BOOKMARKS} />
          </Figure>
          <Figure
            title="子列：rust / wasm"
            caption="彙整的列不是真正的標籤：不能改名、移動、拖放。書籤仍可編輯、加拿標籤、刪除。"
          >
            <PivotView row={1} path={["rust", "wasm"]} bookmarks={[BOOKMARKS[0]]} />
          </Figure>
        </Row>
      </Section>

      <Section title="清除空標籤" description="健康檢查的空標籤，保留逐一刪除，另外可以一次清掉全部。">
        <Row columns={1}>
          <Figure title="清單" caption="按鈕在空標籤的第一列。括號裡是空標籤總數（含空的上層），不受目前查詢影響。">
            <HealthView selected="生活/旅行" bulk={EMPTY.length} />
          </Figure>
          <Figure title="確認" caption="整批算一步，⌘Z 連同描述一起還原。">
            <HealthView
              selected="生活/旅行"
              bulk={EMPTY.length}
              layer={
                <Dialog
                  title={`清除 ${EMPTY.length} 個空標籤？`}
                  actions={
                    <>
                      <Button label="取消" tone="secondary" state="focus" />
                      <Button label="清除" tone="danger" />
                    </>
                  }
                >
                  <div class="flex flex-wrap items-center gap-1">
                    {EMPTY.map((tag) => <TagChip path={tag} />)}
                  </div>
                  <span>其中 1 個有描述，描述會一起刪除。</span>
                  <CallNote>Raindrop 呼叫 2 次：標籤目錄</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
