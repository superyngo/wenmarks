// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { QueryField } from "../components/field.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button, Segmented } from "../components/button.tsx";
import { CallNote, Dialog } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { BOOKMARKS, RUST_ROOT, RUST_SUBTREE } from "../sample.ts";

const segments = (tags: string[]) => new Set(tags.flatMap((tag) => tag.split("/")));
const RUST_NOT_ASYNC = BOOKMARKS.filter((bookmark) => {
  const keys = segments(bookmark.tags);
  return keys.has("rust") && !keys.has("async");
});
const KEYWORD_HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "加入/拿掉"], ["⇧Enter", "排除"], [
  "Esc",
  "清除查詢",
]];
/// With the cursor on the heading of a level (D133).
const LEVEL_HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "開闔"], ["Esc", "清除查詢"]];
const TREE_HINTS: [string, string][] = [["↑↓", "瀏覽"], ["Enter", "開啟"], ["⌘X ⌘V", "移動"], ["Del", "移除標籤"]];

const AT_ROOT = RUST_SUBTREE.filter((entry) => entry.under === undefined);
const MULTI = RUST_SUBTREE.find((entry) => entry.inside.length > 1)!;
const TAGS_INSIDE = RUST_SUBTREE.reduce((sum, entry) => sum + entry.inside.length, 0);
const TO_INBOX = RUST_SUBTREE.filter((entry) => entry.bookmark.tags.length === entry.inside.length).length;

/// The tree view at 開發/rust with the 只列這層 / 含子標籤 switch in the list header.
function RustView(props: { subtree: boolean; layer?: Child; checked?: boolean }): Markup {
  const entries = props.subtree ? RUST_SUBTREE : AT_ROOT;
  return (
    <DesktopShell
      query={<QueryField state="empty" width="w-96" />}
      sidebar={<Sidebar active="tree" states={{ 1: "selected" }} />}
      detail={props.layer ? undefined : <DetailPanel bookmark={entries[0].bookmark} />}
      hints={props.layer ? [["Tab", "切換按鈕"], ["Enter", "執行焦點按鈕"], ["Esc", "取消"]] : TREE_HINTS}
      layer={props.layer}
    >
      <ListHeader
        path={["標籤樹", ...RUST_ROOT.split("/")]}
        count={entries.length}
        trailing={<Segmented options={["只列這層", "含子標籤"]} active={props.subtree ? 1 : 0} />}
      />
      {entries.map((entry, index) => (
        <BookmarkRow
          bookmark={entry.bookmark}
          under={entry.under}
          state={props.checked ? "checked" : index === 0 && !props.layer ? "focus" : "default"}
          checkbox={props.checked}
        />
      ))}
    </DesktopShell>
  );
}

export default function DesktopKeywordsSubtree(): Markup {
  return (
    <Page
      title="桌面 · 關鍵字多選與子樹模式"
      subtitle="spec §8.1、§8.2（taganize-design 2.1.0）：關鍵字清單與查詢列共用一個查詢，依層分區、篩選時標出相關；樹可以切到列出整棵子樹。"
    >
      <Section
        title="關鍵字與查詢共用"
        description="點加入、⇧-點排除，再點一次就拿掉。清單依最淺出現的層分區，篩選時位置不動，只有數字跟著結果。"
      >
        <Row columns={1}>
          <Figure
            title="沒有查詢 · 依層分區"
            caption="第 1 層是最上層標籤。同一個關鍵字在好幾層出現時只列一次，放在最淺的那層；空標籤（旅行）也列出，數字 0。區塊靠標題分開，不靠顏色。標題像標籤樹的分支一樣可以開闔，預設全部展開。"
          >
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              sidebar={<Sidebar active="flat" keywordStates={{ rust: "focus" }} />}
              detail={<DetailPanel bookmark={BOOKMARKS[0]} />}
              hints={KEYWORD_HINTS}
            >
              <ListHeader path={["全部書籤"]} count={BOOKMARKS.length} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="收合第 1 層 · 游標在標題上"
            caption="點整列標題，或游標停在標題上按 Enter、←、→，開闔這一層。↑↓ 會停在標題上，跳過收合的關鍵字。收合的層記在這台裝置上。標題不放數字：樹上的數字是書籤數，這裡會看錯。"
          >
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              sidebar={<Sidebar active="flat" foldedLevels={[1]} levelStates={{ 1: "focus", 2: "hover" }} />}
              detail={<DetailPanel bookmark={BOOKMARKS[0]} />}
              hints={LEVEL_HINTS}
            >
              <ListHeader path={["全部書籤"]} count={BOOKMARKS.length} />
              {BOOKMARKS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="關鍵字 · rust -async"
            caption="先點 rust，再 ⇧-點 async。四級（view.keyword-related）：選取的 rust 有底色、排除的 async 紅色刪除線；和 rust 在同一條路徑上的（開發、wasm）有藍點、字較粗；只在別的路徑上的（閱讀、書）照常；結果裡沒有的變淡，數字 0，仍可以點。每個關鍵字留在原來的區塊與位置。"
          >
            <DesktopShell
              query={<QueryField state="filled" query="rust -async" width="w-96" />}
              sidebar={
                <Sidebar
                  active="flat"
                  query="rust -async"
                  keywordStates={{ 閱讀: "hover" }}
                />
              }
              detail={<DetailPanel bookmark={RUST_NOT_ASYNC[0]} />}
              hints={KEYWORD_HINTS}
            >
              <ListHeader path={["查詢結果"]} count={RUST_NOT_ASYNC.length} />
              {RUST_NOT_ASYNC.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="查詢時收合第 2 層 · rust -async"
            caption="有查詢時，收合的層不會自己打開；選了哪些關鍵字看查詢列。"
          >
            <DesktopShell
              query={<QueryField state="filled" query="rust -async" width="w-96" />}
              sidebar={<Sidebar active="flat" query="rust -async" foldedLevels={[2]} />}
              detail={<DetailPanel bookmark={RUST_NOT_ASYNC[0]} />}
              hints={KEYWORD_HINTS}
            >
              <ListHeader path={["查詢結果"]} count={RUST_NOT_ASYNC.length} />
              {RUST_NOT_ASYNC.map((bookmark, index) => (
                <BookmarkRow bookmark={bookmark} state={index === 0 ? "focus" : "default"} />
              ))}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="子樹模式"
        description="列表標題右邊的開關。預設「只列這層」；「含子標籤」列出整棵子樹，每個書籤一次，不在這層的變淡並寫出它在哪個子標籤。"
      >
        <Row columns={1}>
          <Figure title="只列這層（預設）" caption="只有直接標在 開發/rust 的書籤（view.leaf-placement）。">
            <RustView subtree={false} />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="含子標籤"
            caption="數量和樹上 開發/rust 的數字是同一個集合。↳ 後面是相對路徑；同時在兩個子標籤的書籤只列一次，兩個都寫出來。"
          >
            <RustView subtree />
          </Figure>
        </Row>
      </Section>

      <Section
        title="子樹模式的移動與移除"
        description="這裡的移動與移除，作用在書籤在 開發/rust 底下的每個標籤，其他標籤保留。超過一個標籤就先確認，寫出數量與 Raindrop 呼叫。"
      >
        <Row columns={1}>
          <Figure
            title={`移動「${MULTI.bookmark.title}」到 閱讀/書`}
            caption="這個書籤在子樹裡有兩個標籤，兩個都換成目的地；閱讀/待讀 不動。每個書籤的新標籤不同，所以一個書籤一次呼叫。"
          >
            <RustView
              subtree
              layer={
                <Dialog
                  title="移動這個書籤的 2 個標籤？"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" />
                      <Button label="移動" tone="primary" state="focus" />
                    </>
                  }
                >
                  <div class="flex flex-wrap items-center gap-1">
                    {MULTI.inside.map((tag) => <TagChip path={tag} />)}
                    <span class="text-muted">→</span>
                    <TagChip path="閱讀/書" />
                  </div>
                  <span class="text-muted">其他標籤保留：閱讀/待讀</span>
                  <CallNote>Raindrop 呼叫 1 次</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
        <Row columns={1}>
          <Figure
            title="全選後移除"
            caption="移除的是子樹裡的全部標籤；只剩這些標籤的書籤回到收件匣，數量單獨寫出。書籤本身不刪。預設焦點在「取消」。"
          >
            <RustView
              subtree
              checked
              layer={
                <Dialog
                  title={`從 ${RUST_ROOT} 移除 ${RUST_SUBTREE.length} 個書籤？`}
                  actions={
                    <>
                      <Button label="取消" tone="secondary" state="focus" />
                      <Button label="移除" tone="danger" />
                    </>
                  }
                >
                  <span>
                    共 {TAGS_INSIDE} 個標籤；其中 {TO_INBOX} 個書籤沒有其他標籤，會回到收件匣。
                  </span>
                  <span class="text-muted">書籤本身不會被刪除。</span>
                  <CallNote>Raindrop 呼叫 {RUST_SUBTREE.length} 次：每個書籤 1 次</CallNote>
                </Dialog>
              }
            />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
