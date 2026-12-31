// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { CallNote, Dialog } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { BOOKMARKS, segments } from "../sample.ts";

/// The tree view with `tag` selected in the sidebar (row `row`) and its bookmarks listed.
function TreeView(props: { layer: Child; tag: string; row: number }): Markup {
  const listed = BOOKMARKS.filter((bookmark) => bookmark.tags.includes(props.tag));
  return (
    <DesktopShell
      query={<SearchBar />}
      sidebar={<Sidebar active="view" states={{ [props.row]: "selected" }} />}
      hints={[["Tab", "切換按鈕"], ["Enter", "執行焦點按鈕"], ["Esc", "取消"]]}
      layer={props.layer}
    >
      <ListHeader path={["root", ...segments(props.tag)]} count={listed.length} trailing={<ViewTools />} />
      {listed.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
    </DesktopShell>
  );
}

export default function DesktopTagConfirm(): Markup {
  return (
    <Page
      title="桌面 · tag 操作確認"
      subtitle="spec §7.6：刪除 tag 先列出數量與會落入收件匣的書籤；超過 20 次 Raindrop 呼叫的批次先寫出次數與時間。"
    >
      <Section title="刪除 tag" description="op.delete-tag：連子 tag 一起；書籤本身不刪，只移除 tag。">
        <Row columns={1}>
          <Figure
            title="刪除 /開發/rust"
            caption="落入收件匣的數量單獨寫出，因為那些書籤會失去唯一的分類。預設焦點在「取消」。"
          >
            <TreeView
              tag="/開發/rust"
              row={1}
              layer={
                <Dialog
                  title="刪除 tag /開發/rust？"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" state="focus" />
                      <Button label="刪除 tag" tone="danger" />
                    </>
                  }
                >
                  <div class="flex flex-wrap items-center gap-1">
                    <span class="text-muted">連同子 tag</span>
                    <TagChip path="/開發/rust/wasm" />
                    <TagChip path="/開發/rust/async" />
                  </div>
                  <span>128 個書籤會移除這些 tag；其中 9 個沒有其他 tag，會回到收件匣。</span>
                  <span class="text-muted">書籤本身不會被刪除。</span>
                  <CallNote>Raindrop 呼叫 3 次：刪除 tag 1 次＋tag 目錄 2 次</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>

      <Section title="大批次" description="超過 20 次呼叫先確認；每分鐘最多 120 次，執行中可以繼續瀏覽。">
        <Row columns={1}>
          <Figure
            title="移動 34 個書籤"
            caption="移動要逐筆寫入完整的 tag，所以 34 個書籤就是 34 次呼叫；開始後進度顯示在頂列的同步狀態。"
          >
            <TreeView
              tag="/開發/rust/wasm"
              row={2}
              layer={
                <Dialog
                  title="移動 34 個書籤？"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" />
                      <Button label="開始" tone="primary" state="focus" />
                    </>
                  }
                >
                  <div class="flex items-center gap-2">
                    <TagChip path="/開發/rust/wasm" />
                    <span class="text-muted">→</span>
                    <TagChip path="/開發/web/wasm" />
                  </div>
                  <CallNote>Raindrop 呼叫 36 次（書籤 34＋tag 目錄 2），約 20 秒</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
