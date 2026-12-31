// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { InboxActions, PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneFilterHead, PhoneLevel } from "../components/phone-filter.tsx";
import { PhoneTagRow } from "../components/tree.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { type Sort, SortButton, SORTS } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import {
  AT_RUST,
  BOOKMARKS,
  BY_TITLE,
  INBOX,
  PIVOT_BOOKMARKS,
  PIVOT_ROWS,
  RUST_CHILDREN,
  segments,
} from "../sample.ts";

const HAS_RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => segments(tag).includes("rust")));

/// The sort menu hangs from its button at the right edge; `top` is a Tailwind class.
function SortMenu(props: { sort: Sort; top: string }): Markup {
  return (
    <div class={`absolute right-3 ${props.top}`}>
      <Menu
        size="phone"
        width="w-48"
        title="排序"
        items={SORTS.map((sort) => ({ label: sort, checked: sort === props.sort }))}
      />
    </div>
  );
}

function Level(props: { sort: Sort; children?: Child }): Markup {
  const list = props.sort === "標題" ? BY_TITLE.filter((bookmark) => AT_RUST.includes(bookmark)) : AT_RUST;
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
        <PhoneLevel tags={RUST_CHILDREN} bookmarks={list} sortState={props.children ? "pressed" : "default"} />
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

export default function PhoneSort(): Markup {
  return (
    <Page
      title="iPhone · 排序書籤"
      subtitle="BACKLOG D79。和桌面相同的三種排序；手機一律只放圖示，每台裝置各記一個。"
    >
      <Section title="書籤分頁" description="圖示在清單上方那一列的最右邊，子 tag 的順序不受影響。">
        <Row columns={3}>
          <Figure title="進到一個 tag" caption="圖示可點的範圍是 44px。">
            <Level sort="最新優先" />
          </Figure>
          <Figure title="點圖示" caption="選單掛在圖示下方，打勾的是目前的排序；點外面關閉。">
            <Level sort="最新優先">
              <SortMenu sort="最新優先" top="top-70" />
            </Level>
          </Figure>
          <Figure title="選了「標題」" caption="清單換順序，並捲回最上面。">
            <Level sort="標題" />
          </Figure>
          <Figure title="這層沒有書籤" caption="圖示留在原位但反灰、不能點，切換開關不會左右移動。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
                <PhoneLevel tags={RUST_CHILDREN} bookmarks={[]} sortState="disabled" />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>

      <Section title="其他書籤清單" description="同一個圖示、同一個選單、同一個設定。">
        <Row columns={3}>
          <Figure title="篩選後" caption="圖示在同一個位置，和有沒有條件無關。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="書籤" trailing="儲存查詢" />} tabs={0}>
                <PhoneLevel
                  tags={[]}
                  bookmarks={[]}
                  subtree={HAS_RUST.map((bookmark) => ({ bookmark }))}
                  chips={[{ mode: "must", name: "rust" }]}
                />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="收件匣" caption="在「選取」左邊；選取模式中收起。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="收件匣" trailing={<InboxActions />} large />} tabs={1}>
                {INBOX.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="彙整" caption="也在清單上方那一列；這裡沒有開關。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="彙整 rust" back="root" />} tabs={0}>
                <PhoneFilterHead chips={[{ mode: "must", name: "rust" }]} />
                <div class="flex min-h-11 items-center justify-between border-b border-border pl-4 pr-1 text-phone-caption text-muted">
                  {PIVOT_BOOKMARKS.length} 個書籤
                  <SortButton size="phone" />
                </div>
                {PIVOT_ROWS.slice(1).map((node) => <PhoneTagRow name={node.name} count={node.count} menu={false} />)}
                {PIVOT_BOOKMARKS.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
