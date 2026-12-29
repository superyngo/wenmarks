// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { TextField } from "../components/field.tsx";
import { SearchBar } from "../components/filter.tsx";
import { DesktopShell, ListHeader, Sidebar, ViewTools } from "../components/shell.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { Dialog } from "../components/dialog.tsx";
import { BOOKMARKS } from "../sample.ts";

const AT_TOOLS = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => tag.startsWith("工具")));

export default function DesktopTagNames(): Markup {
  return (
    <Page
      title="桌面 · tag 名稱檢查"
      subtitle="spec §8.9（path.valid）：輸入的 tag 先轉成 NFC、每段去掉前後空白，再逐段檢查；不合規就留在對話框，指出是哪一段。"
    >
      <Section
        title="新名稱被拒絕"
        description="新增 tag、重新命名、移動或連結到新路徑、新增書籤的 tag，都用同一套檢查。已經存在的 tag 照常可用，由健康檢查列出。"
      >
        <Row columns={1}>
          <Figure
            title="在 工具 底下新增「-舊」"
            caption="開頭的 - 或 + 會被查詢當成排除或必含，所以拒絕；名稱中間的 -、+ 和逗號可以（e-commerce、C++）。其他會拒絕的：空的一段（a//b）、控制字元或換行、單獨一個 *、以 (untagged) 開頭。輸入的字留在框裡，改好再按新增。"
          >
            <DesktopShell
              query={<SearchBar />}
              sidebar={<Sidebar active="view" states={{ 5: "selected" }} />}
              hints={[["Tab", "切換按鈕"], ["Enter", "執行焦點按鈕"], ["Esc", "取消"]]}
              layer={
                <Dialog
                  title="在 工具 底下新增 tag"
                  actions={
                    <>
                      <Button label="取消" tone="secondary" />
                      <Button label="新增" tone="primary" />
                    </>
                  }
                >
                  <TextField
                    label="名稱"
                    state="error"
                    value="-舊"
                    width="w-full"
                    message="「-舊」不能用 - 或 + 開頭：查詢會把它當成排除或必含"
                  />
                </Dialog>
              }
            >
              <ListHeader path={["root", "開發", "工具"]} count={AT_TOOLS.length} trailing={<ViewTools />} />
              {AT_TOOLS.map((bookmark) => <BookmarkRow bookmark={bookmark} />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
