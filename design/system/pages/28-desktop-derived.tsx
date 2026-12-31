// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { TextField } from "../components/field.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import { CallNote, Dialog } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { HealthView } from "../components/health.tsx";
import {
  BOOKMARKS,
  type FilterChip,
  FILTERED_TREE,
  PIVOT_BOOKMARKS,
  PIVOT_CONTEXTS,
  PIVOT_ROWS,
  RUST_TREE,
  SAVED,
  segments,
  STALE_SAVED,
  TREE,
} from "../sample.ts";

const QUERY = "rust -async";
const CHIPS: FilterChip[] = [{ mode: "must", name: "rust" }, { mode: "not", name: "async" }];
const RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => segments(tag).includes("rust")));
const RESULT = BOOKMARKS.filter((bookmark) =>
  bookmark.tags.some((tag) => segments(tag).includes("rust")) &&
  !bookmark.tags.some((tag) => segments(tag).includes("async"))
);

/// The tree filtered by the query, with the saved queries under it. `selected` marks a saved row.
function QueryView(props: { selected?: string; layer?: Markup }): Markup {
  return (
    <DesktopShell
      query={<SearchBar chips={CHIPS} />}
      sidebar={
        <Sidebar
          active="view"
          tree={FILTERED_TREE}
          filtered={RESULT.length}
          query={QUERY}
          closed={["collections"]}
          saved={SAVED}
          savedStates={props.selected ? { [props.selected]: "selected" } : undefined}
        />
      }
      detail={props.layer ? undefined : <DetailPanel bookmark={RESULT[0]} />}
      hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"], ["Esc", "清除篩選"]]}
      layer={props.layer}
    >
      <ListHeader path={[]} count={RESULT.length} trailing={<ViewTools subtree save />} />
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
      <CallNote>Raindrop 呼叫 2 次：tag 目錄</CallNote>
    </Dialog>
  );
}

/// The pivot on rust; `row` is the selected row of the merged tree.
function PivotView(props: { row: number; path: string[]; bookmarks: typeof PIVOT_BOOKMARKS }): Markup {
  return (
    <DesktopShell
      query={<SearchBar />}
      sidebar={
        <Sidebar active="view" pivot={{ keyword: "rust", rows: PIVOT_ROWS }} states={{ [props.row]: "selected" }} />
      }
      detail={<DetailPanel bookmark={props.bookmarks[0]} />}
      hints={[["↑↓", "瀏覽"], ["→←", "展開/收合"], ["Enter", "開啟"], ["Esc", "回 root"]]}
    >
      <ListHeader path={["root", `彙整 · ${props.path[0]}`, ...props.path.slice(1)]} count={props.bookmarks.length} />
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

const EMPTY = ["/生活/旅行", "/工作/舊專案", "/工作/舊專案/草稿"];

export default function DesktopDerived(): Markup {
  return (
    <Page
      title="桌面 · 已存查詢、彙整、清除空 tag"
      subtitle="taganize-design 的 view.derived（Saved query、Pivot）與 op.cleanup-empty。BACKLOG D64–D66。"
    >
      <Section
        title="已存查詢"
        description="替目前的篩選取名字，放在左欄收藏集上方，預設收起，圖中打開。沒有已存查詢時不顯示這一組。"
      >
        <Row columns={1}>
          <Figure
            title="有篩選時可以儲存"
            caption="有關鍵字或文字時，列表標題右邊多一個「儲存查詢…」。已存查詢的數字是現在符合的書籤數，含位置底下的整棵子樹，不受目前篩選影響；0 的變淡。↑↓ 走過最後一個關鍵字進到這一組，Enter 開啟。"
          >
            <QueryView />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="命名"
            caption="同名時按鈕變成「覆蓋」。存位置、關鍵字、文字和模糊／精確；不含收藏集、排序和「只列這層／含子 tag」。"
          >
            <QueryView layer={<SaveDialog name="rust 不含 async" />} />
          </Figure>
          <Figure title="同名" caption="覆蓋可以復原。">
            <QueryView layer={<SaveDialog name="舊食譜" taken />} />
          </Figure>
          <Figure
            title="開啟後的選單（右鍵、⇧F10）"
            caption="開啟會換掉位置、關鍵字和文字，沒有存位置的停在 root。三個操作都可以復原；離線時變灰，開啟仍可用。"
          >
            <QueryView
              selected="rust 不含 async"
              layer={
                <div class="absolute left-32 top-165">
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
            title="查詢裡的 tag 不見了（D115）"
            caption="tag 改名或刪除後，對不到 tag 的詞寫在名稱下面，放大鏡換成警告。第一列：排除的 tag 不見了，數字反而變多。第三列：存的位置不見了，數字是 0，打開也不列出任何書籤。第四列：寫不下時截斷，滑鼠停留顯示全部。沒問題的第二列不變。"
          >
            <DesktopShell
              query={<SearchBar />}
              sidebar={
                <Sidebar
                  active="view"
                  tree={TREE.filter((node) => node.depth === 0)}
                  closed={["collections"]}
                  saved={STALE_SAVED}
                />
              }
              detail={<DetailPanel bookmark={BOOKMARKS[0]} />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"]]}
            >
              <ListHeader path={[]} count={BOOKMARKS.length} trailing={<ViewTools subtree />} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
          <Figure
            title="開啟第一列"
            caption="仍可開啟、改名、更新、刪除；查詢文字不會自動改寫。修正方式：改好搜尋列的條件，再用選單的「以目前查詢更新」。"
          >
            <DesktopShell
              query={<SearchBar chips={[{ mode: "must", name: "rust" }, { mode: "not", name: "tokio" }]} />}
              sidebar={
                <Sidebar
                  active="view"
                  query={STALE_SAVED[0].query}
                  tree={RUST_TREE}
                  filtered={RUST.length}
                  closed={["collections"]}
                  saved={STALE_SAVED}
                  savedStates={{ [STALE_SAVED[0].name]: "selected" }}
                />
              }
              detail={<DetailPanel bookmark={RUST[0]} />}
              hints={[["↑↓", "瀏覽"], ["Enter", "開啟"], ["⇧F10", "選單"], ["Esc", "清除篩選"]]}
            >
              <ListHeader path={[]} count={RUST.length} trailing={<ViewTools subtree save />} />
              {RUST.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="彙整（Pivot）"
        description="把所有含某個關鍵字的 tag，以它為根併成一棵樹。入口在關鍵字的選單。左欄的 Tag tree 換成這棵樹，關鍵字留在下面；標題的 root 或 Esc 離開。"
      >
        <Row columns={1}>
          <Figure title="關鍵字選單" caption="三個分組和拿掉之後多一項。">
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="view" keywordStates={{ rust: "focus" }} />}
              hints={[["↑↓", "瀏覽"], ["⇧F10", "選單"]]}
              layer={
                <div class="absolute left-32 top-138">
                  <Menu
                    items={[
                      { label: "必須（全都要有）" },
                      { label: "任一（至少有一個）" },
                      { label: "排除（都不能有）" },
                      "separator",
                      { label: "拿掉", state: "disabled" },
                      "separator",
                      { label: "彙整「rust」", state: "hover" },
                      "separator",
                      { label: "全部重新命名（3 個 tag）…" },
                      { label: "描述 tag…" },
                      { label: "只刪除 tag（不含 path tag）…", tone: "danger" },
                    ]}
                  />
                </div>
              }
            >
              <ListHeader path={[]} count={BOOKMARKS.length} trailing={<ViewTools subtree />} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
          <Figure
            title="根：rust"
            caption="rust、/開發/rust、/閱讀/rust 併成一列；清單只列直接標在這三個 tag 的書籤。上方寫出它原本在哪裡，點一下開啟真正的 tag。查詢照樣篩選這棵樹。"
          >
            <PivotView row={0} path={["rust"]} bookmarks={PIVOT_BOOKMARKS} />
          </Figure>
          <Figure
            title="子列：rust / wasm"
            caption="彙整的列不是真正的 tag：不能改名、移動、拖放。書籤仍可編輯、加拿 tag、刪除。"
          >
            <PivotView row={1} path={["rust", "wasm"]} bookmarks={[BOOKMARKS[0]]} />
          </Figure>
        </Row>
      </Section>

      <Section title="清除空 tag" description="健康檢查的空 tag，保留逐一刪除，另外可以一次清掉全部。">
        <Row columns={1}>
          <Figure title="清單" caption="按鈕在空 tag 的第一列。括號裡是空 tag 總數（含空的上層），不受目前篩選影響。">
            <HealthView selected="/生活/旅行" bulk={EMPTY.length} />
          </Figure>
          <Figure title="確認" caption="整批算一步，⌘Z 連同描述一起還原。">
            <HealthView
              selected="/生活/旅行"
              bulk={EMPTY.length}
              layer={
                <Dialog
                  title={`清除 ${EMPTY.length} 個空 tag？`}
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
                  <CallNote>Raindrop 呼叫 2 次：tag 目錄</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
