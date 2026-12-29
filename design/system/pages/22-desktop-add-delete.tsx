// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { TagsField, TextField } from "../components/field.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { AT_RUST, BOOKMARKS } from "../sample.ts";

const EXISTING = BOOKMARKS[1];

function RustView(props: { layer: Markup }): Markup {
  return (
    <DesktopShell
      query={<SearchBar />}
      sidebar={<Sidebar active="view" states={{ 1: "selected" }} />}
      detail={<DetailPanel bookmark={AT_RUST[0]} url="https://doc.rust-lang.org/book/" />}
      hints={[["Tab", "下一個欄位"], ["Enter", "確認"], ["Esc", "取消"]]}
      layer={props.layer}
    >
      <ListHeader path={["root", "開發", "rust"]} count={AT_RUST.length} trailing={<ViewTools />} />
      {AT_RUST.map((bookmark, index) => <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />)}
    </DesktopShell>
  );
}

export default function DesktopAddDelete(): Markup {
  return (
    <Page
      title="桌面 · 新增與刪除"
      subtitle="spec §8.5：編輯就在右側面板（見版面頁），這裡是新增對話框與刪除確認。"
    >
      <Section
        title="新增"
        description="網址必填；標題留空由 Raindrop 解析；沒有 tag 就進收件匣；收藏集預設 Unsorted。"
      >
        <Row columns={1}>
          <Figure
            title="新增 · 網址已存在"
            caption="正規化後相同（http/https、主機大小寫、結尾斜線）的網址在儲存前列出；查詢參數不同就不算重複。"
          >
            <RustView
              layer={
                <Dialog
                  title="新增書籤"
                  width="w-130"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" />
                      <Button label="仍要新增" tone="primary" />
                    </>
                  }
                >
                  <TextField label="網址" state="filled" value="http://Developer.Raindrop.io/" width="w-full" />
                  <div class="flex flex-col gap-2 rounded-control bg-warn-soft p-3">
                    <span class="text-caption font-medium text-warn">已經有這個網址的書籤：</span>
                    <div class="overflow-hidden rounded-control border border-border bg-canvas">
                      <BookmarkRow bookmark={EXISTING} />
                    </div>
                  </div>
                  <TextField label="標題（選填）" state="empty" placeholder="留空由 Raindrop 解析" width="w-full" />
                  <TagsField tags={[]} />
                  <TextField label="收藏集" state="filled" value="Unsorted" select width="w-full" />
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>

      <Section
        title="刪除"
        description="一個指令，移到 Raindrop 的垃圾桶；執行前寫出要刪的是哪一個。移除 tag 永遠不會刪除書籤。"
      >
        <Row columns={1}>
          <Figure
            title="刪除確認"
            caption="預設焦點在「取消」，Enter 不會誤刪；要刪除得按 Tab 到「刪除」或點它。"
          >
            <RustView
              layer={
                <Dialog
                  title="刪除這個書籤？"
                  width="w-100"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" state="focus" />
                      <Button label="刪除" tone="danger" />
                    </>
                  }
                >
                  <div class="flex flex-col">
                    <span class="text-text">{AT_RUST[0].title}</span>
                    <span class="text-caption text-muted">{AT_RUST[0].domain}</span>
                  </div>
                  <span class="text-muted">會移到 Raindrop 的垃圾桶，可以在 Raindrop 裡還原。</span>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
