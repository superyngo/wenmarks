// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { Stage } from "../components/chrome.tsx";
import { DesktopShell, DetailPanel, ListHeader, Sidebar } from "../components/shell.tsx";
import { QueryField } from "../components/field.tsx";
import { BookmarkRow } from "../components/bookmark.tsx";
import { Button } from "../components/button.tsx";
import { CallNote, Dialog, Toast } from "../components/dialog.tsx";
import { Banner } from "../components/status.tsx";
import { INBOX } from "../sample.ts";

/// A dialog on its own, over a scrim the size of the stage.
function DialogStage(props: { children: Child }): Markup {
  return (
    <Stage width="w-105">
      <div class="relative h-80">{props.children}</div>
    </Stage>
  );
}

export default function DesktopErrors(): Markup {
  return (
    <Page
      title="桌面 · 限流與錯誤"
      subtitle="spec §7.4、§7.5、§4.1：限流只是等待；寫入失敗停在原處，由你決定重試；標籤目錄不見了要你確認才重建。"
    >
      <Section
        title="限流"
        description="一次一個請求，每分鐘約 120 個；遇到 429 等到 Raindrop 給的重設時間，再自動繼續。"
      >
        <Row columns={1}>
          <Figure
            title="批次等待限流"
            caption="429 不算失敗：批次停在原處，倒數結束就繼續。底部提示顯示批次進度，頂端顯示等待；背景讀取排在寫入之後。"
          >
            <DesktopShell
              query={<QueryField state="empty" width="w-96" />}
              status={{ text: "Raindrop 限流 · 12 秒後繼續", tone: "warn" }}
              sidebar={<Sidebar active="inbox" />}
              detail={<DetailPanel selection={40} />}
              hints={[["Space", "選取"], ["T", "加標籤"], ["Esc", "取消選取"]]}
              layer={<Toast>加標籤 閱讀/書：18 / 40</Toast>}
            >
              <ListHeader path={["收件匣"]} count={37} />
              {INBOX.map((bookmark) => <BookmarkRow bookmark={bookmark} checkbox state="checked" />)}
            </DesktopShell>
          </Figure>
        </Row>
      </Section>

      <Section
        title="錯誤"
        description="需要決定的錯誤用對話框，其餘在頂端說明；寫入失敗不會自己重試。"
      >
        <Row columns={3}>
          <Figure
            title="寫入失敗"
            caption="批次在第一個失敗停下（§7.5）。每個請求都設定最終狀態，所以重試剩下的部分是安全的。只有一個書籤的寫入也用這個對話框。"
          >
            <DialogStage>
              <Dialog
                title="加標籤停在第 19 個"
                width="w-96"
                actions={
                  <>
                    <Button label="稍後" tone="secondary" />
                    <Button label="重試剩下 22 個" tone="primary" />
                  </>
                }
              >
                <span>「CSS grid 版面指南」不確定有沒有寫入：連不上 api.raindrop.io。</span>
                <span>前 18 個已經加上 閱讀/書，剩下 22 個還沒確認。</span>
                <CallNote>Raindrop 呼叫約 22 次</CallNote>
              </Dialog>
            </DialogStage>
          </Figure>
          <Figure
            title="標籤目錄不見了"
            caption="增量同步或完整比對發現它進了垃圾桶或已刪除（§4.1）。不會自己重建；稍後的話，下次同步會再問。"
          >
            <DialogStage>
              <Dialog
                title="標籤目錄不見了"
                width="w-96"
                actions={
                  <>
                    <Button label="稍後" tone="secondary" />
                    <Button label="重建" tone="primary" />
                  </>
                }
              >
                <span>
                  「wenmarks tag catalog — do not delete」在 Raindrop 的垃圾桶裡。空標籤與標籤描述都存在它裡面。
                </span>
                <span>要用這個瀏覽器快取的副本（今天 09:12）重建嗎？</span>
                <CallNote>Raindrop 呼叫 2 次</CallNote>
              </Dialog>
            </DialogStage>
          </Figure>
          <Figure
            title="token 被拒"
            caption="Raindrop 回 401：token 撤銷或打錯。快取照常可看，同步與編輯停到換新 token。"
          >
            <Stage width="w-105">
              <Banner tone="danger" icon="key" action="到設定">
                Raindrop 拒絕了這個 token。換一個之前不能同步或編輯。
              </Banner>
            </Stage>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
