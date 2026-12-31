// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { InboxActions, PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneLevel } from "../components/phone-filter.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { TagPicker } from "../components/menu.tsx";
import { TagsField, TextField } from "../components/field.tsx";
import { PhoneSheet, Toast } from "../components/dialog.tsx";
import { TagChip } from "../components/tag.tsx";
import { AT_RUST, BOOKMARKS, INBOX, RUST_CHILDREN } from "../sample.ts";

const EDITED = AT_RUST[0];
const EXISTING = BOOKMARKS[1];

function RustScreen(props: { children: Markup }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
        <PhoneLevel tags={RUST_CHILDREN} bookmarks={AT_RUST} />
      </PhoneScreen>
      {props.children}
    </PhoneFrame>
  );
}

export default function PhoneInboxEdit(): Markup {
  return (
    <Page
      title="iPhone · 收件匣分類、編輯、新增、刪除"
      subtitle="spec §8.3 與 §8.5。表單都是底部面板；輸入框用 17px 字，iOS 不會自動放大畫面。"
    >
      <Section
        title="收件匣分類"
        description="多選後按「加 tag」（見「版面 · iPhone 12」），一個選擇器套用到全部，套用後它們離開收件匣。"
      >
        <Row columns={2}>
          <Figure title="加 tag" caption="可以補完既有 tag，也可以直接建立新 tag。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing="完成" large />}>
                {INBOX.map((bookmark, index) => (
                  <PhoneBookmarkRow bookmark={bookmark} checkbox state={index < 2 ? "checked" : "default"} />
                ))}
              </PhoneScreen>
              <PhoneSheet title="加 tag" confirm="套用" height="h-3/5">
                <TagPicker
                  target="2 個書籤加上"
                  selected={[]}
                  typed="/閱讀/待"
                  options={[
                    { path: "/閱讀/待讀", count: 29, highlighted: true },
                    { path: "/閱讀/待讀/論文", count: 3 },
                    { path: "/閱讀/待", create: true },
                  ]}
                  size="phone"
                />
              </PhoneSheet>
            </PhoneFrame>
          </Figure>
          <Figure title="套用之後" caption="回到一般模式，分頁列的數字跟著減少。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing={<InboxActions />} large />} tabs={1} inbox={35}>
                {INBOX.slice(2).map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
              </PhoneScreen>
              <Toast size="phone">2 個書籤加上「/閱讀/待讀」，已離開收件匣</Toast>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
      <Section title="編輯、新增、刪除" description="編輯與刪除從書籤選單進入；新增從書籤分頁 root 右上的 ＋。">
        <Row columns={3}>
          <Figure title="編輯" caption="摘要只顯示不編輯。刪除放在最下面，和儲存分開。">
            <RustScreen>
              <PhoneSheet title="編輯書籤" confirm="儲存" height="h-11/12">
                <TextField label="標題" value={EDITED.title} state="filled" size="phone" width="w-full" />
                <TextField
                  label="網址"
                  value="https://doc.rust-lang.org/book/"
                  state="filled"
                  size="phone"
                  width="w-full"
                />
                <TagsField tags={EDITED.tags} size="phone" />
                <TextField label="備註" placeholder="（無）" state="empty" size="phone" width="w-full" />
                <div class="flex flex-col gap-1 text-phone-caption">
                  <span class="font-medium text-muted">摘要（唯讀）</span>
                  <span class="text-muted">An introductory book about Rust, the programming language.</span>
                </div>
                <span class="flex-1" />
                <span class="flex h-11 items-center justify-center rounded-panel bg-danger-soft text-phone-body text-danger">
                  刪除書籤…
                </span>
              </PhoneSheet>
            </RustScreen>
          </Figure>
          <Figure title="新增 · 網址已存在" caption="正規化後相同的網址先列出來；仍然可以新增。">
            <RustScreen>
              <PhoneSheet title="新增書籤" confirm="仍要新增" height="h-11/12">
                <TextField
                  label="網址"
                  value="http://Developer.Raindrop.io/"
                  state="filled"
                  size="phone"
                  width="w-full"
                />
                <div class="flex flex-col gap-2 rounded-panel bg-warn-soft p-3">
                  <span class="text-phone-caption font-medium text-warn">已經有這個網址的書籤：</span>
                  <span class="text-phone-body">{EXISTING.title}</span>
                  <div class="flex flex-wrap gap-1">
                    {EXISTING.tags.map((tag) => <TagChip path={tag} size="phone" />)}
                  </div>
                </div>
                <TextField
                  label="標題（選填）"
                  placeholder="留空由 Raindrop 解析"
                  state="empty"
                  size="phone"
                  width="w-full"
                />
                <TagsField tags={[]} size="phone" />
                <TextField label="收藏集" value="Unsorted" state="filled" select size="phone" width="w-full" />
              </PhoneSheet>
            </RustScreen>
          </Figure>
          <Figure title="刪除確認" caption="iOS 動作面板：寫出會發生什麼；取消單獨一塊，最好按。">
            <RustScreen>
              <div class="absolute inset-0 flex flex-col justify-end gap-2 bg-scrim px-2 pb-10">
                <div class="flex flex-col overflow-hidden rounded-panel bg-canvas">
                  <span class="flex flex-col items-center gap-1 border-b border-border px-4 py-3 text-center text-phone-caption text-muted">
                    <span class="font-semibold">刪除「{EDITED.title}」？</span>
                    移到 Raindrop 的垃圾桶，可以在 Raindrop 裡救回。只想移除 tag，請用「移除」。
                  </span>
                  <span class="flex h-14 items-center justify-center text-phone-title text-danger">
                    刪除書籤
                  </span>
                </div>
                <span class="flex h-14 items-center justify-center rounded-panel bg-canvas text-phone-title font-semibold text-accent">
                  取消
                </span>
              </div>
            </RustScreen>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
