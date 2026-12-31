import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneLevel } from "../components/phone-filter.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { Icon } from "../components/icon.tsx";
import { AT_RUST, INBOX, RUST_CHILDREN } from "../sample.ts";

function InboxList(): Markup {
  return (
    <>
      {INBOX.map((bookmark, index) => (
        <PhoneBookmarkRow bookmark={bookmark} checkbox state={index < 2 ? "checked" : "default"} />
      ))}
    </>
  );
}

function SelectionBar(): Markup {
  return (
    <div class="flex h-12 shrink-0 items-center justify-between border-t border-border bg-pane px-4 text-phone-body">
      <span class="text-muted">已選 2 個</span>
      <span class="flex items-center gap-1 font-semibold text-accent">
        <Icon name="tag" size="size-5" />
        加 tag
      </span>
    </div>
  );
}

export default function LayoutPhone(): Markup {
  return (
    <Page
      title="版面 · iPhone 12"
      subtitle="主畫面 Web App，390×844。底部分頁列版面（2026-12-17 選定；2026-12-29 起四個分頁，D134）：書籤點進 /開發/rust，以及收件匣多選。"
    >
      <Section
        title="底部分頁列"
        description="書籤、收件匣、健康、設定四個分頁；樹一層一個畫面，每一層都能篩選（見「iPhone · 單一 view」）。"
      >
        <Row columns={2}>
          <Figure
            title="書籤 › 開發 › rust"
            caption="iOS 慣用的結構；任何時候一點就能回收件匣。代價：分頁列佔 50px。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
                <PhoneLevel tags={RUST_CHILDREN} bookmarks={AT_RUST} />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="收件匣 · 多選" caption="選取後底部出現「加 tag」，取代分頁列。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing="完成" large />}>
                <InboxList />
              </PhoneScreen>
              <SelectionBar />
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
