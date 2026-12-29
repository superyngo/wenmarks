// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame } from "../components/chrome.tsx";
import { Icon } from "../components/icon.tsx";
import { levelLabel, missingLabel, PhoneNavBar, PhoneScreen, PhoneSearchHead } from "../components/shell.tsx";
import { PhonePlainRow, PhoneTagRow } from "../components/tree.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { Button, SortButton } from "../components/button.tsx";
import { Menu } from "../components/menu.tsx";
import { PhoneAlert } from "../components/dialog.tsx";
import { TextField } from "../components/field.tsx";
import { TagChip } from "../components/tag.tsx";
import {
  BOOKMARKS,
  keywordSections,
  PIVOT_BOOKMARKS,
  PIVOT_CONTEXTS,
  PIVOT_ROWS,
  SAVED,
  type SavedQuery,
  STALE_SAVED,
  TREE,
} from "../sample.ts";

/// With missing terms, a warning icon and a second line name them (view.saved-query).
function SavedGroup(props: { pressed?: string; saved?: SavedQuery[] }): Markup {
  return (
    <>
      <GroupLabel label="已存查詢" size="phone" />
      {(props.saved ?? SAVED).map((saved) => (
        <div
          class={`flex min-h-11 items-center gap-3 border-b border-border py-2.5 pl-4 pr-4 text-phone-body ${
            props.pressed === saved.name ? "bg-hover" : "bg-canvas"
          }`}
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate">{saved.name}</span>
            {saved.missing
              ? (
                <span class="flex items-center gap-1 text-phone-caption text-warn">
                  <Icon name="alert" size="size-3.5" />
                  <span class="min-w-0 truncate">{missingLabel(saved.missing)}</span>
                </span>
              )
              : ""}
          </span>
          <span class={`tabular-nums ${saved.count === 0 ? "text-dim" : "text-muted"}`}>{saved.count}</span>
        </div>
      ))}
    </>
  );
}

/// The search tab's keyword list with the saved queries before or after the keywords (D76).
function KeywordList(props: { savedAt: "top" | "bottom"; saved?: SavedQuery[] }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="搜尋" />} tabs={2}>
        <PhoneSearchHead />
        {props.savedAt === "top" ? <SavedGroup /> : ""}
        {keywordSections().slice(0, props.savedAt === "top" ? 2 : 1).map((section) => (
          <>
            <GroupLabel label={levelLabel(section.level)} size="phone" />
            {section.rows.map((keyword) => <PhonePlainRow icon="tag" name={keyword.name} count={keyword.count} />)}
          </>
        ))}
        {props.savedAt === "bottom" ? <SavedGroup saved={props.saved} /> : ""}
      </PhoneScreen>
    </PhoneFrame>
  );
}

/// The tag tab's top level with the saved queries after the tags.
function TreeTop(props: { pressed?: string; saved?: SavedQuery[]; children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="tag" />} tabs={0}>
        {TREE.filter((node) => node.depth === 0).map((node) => <PhoneTagRow name={node.name} count={node.count} />)}
        <SavedGroup pressed={props.pressed} saved={props.saved} />
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

function Results(props: { children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="搜尋" trailing="儲存查詢" />} tabs={2}>
        <PhoneSearchHead query="rust -async" mode="list" count={3} />
        {BOOKMARKS.slice(0, 1).map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

function Pivot(props: { leaf?: boolean }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen
        nav={<PhoneNavBar title={props.leaf ? "rust / wasm" : "彙整 rust"} back={props.leaf ? "rust" : "搜尋"} />}
        tabs={2}
      >
        {props.leaf ? <PhoneBookmarkRow bookmark={BOOKMARKS[0]} /> : (
          <>
            <div class="flex flex-wrap items-center gap-2 border-b border-border bg-pane px-4 py-2 text-phone-caption">
              <span class="text-muted">出現在</span>
              {PIVOT_CONTEXTS.map((context) => (
                <Button label={`${context.name} · ${context.count}`} tone="secondary" size="phone" />
              ))}
            </div>
            <GroupLabel label="子層" size="phone" />
            {PIVOT_ROWS.slice(1).map((node) => <PhoneTagRow name={node.name} count={node.count} menu={false} />)}
            <div class="flex items-center justify-between pr-1">
              <GroupLabel label="此層的書籤" size="phone" />
              <SortButton size="phone" />
            </div>
            {PIVOT_BOOKMARKS.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
          </>
        )}
      </PhoneScreen>
    </PhoneFrame>
  );
}

const EMPTY = ["生活/旅行", "工作/舊專案", "工作/舊專案/草稿"];

function EmptyScreen(props: { children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="空 tag" back="健康" />} tabs={3}>
        <div class="flex flex-1 flex-col gap-4 p-4 text-phone-body">
          <span>這個 tag 和它底下都沒有書籤。</span>
          <div class="flex flex-wrap items-center gap-1">
            <TagChip path="生活/旅行" size="phone" />
          </div>
          <span class="flex-1" />
          <Button label={`清除全部空 tag（${EMPTY.length}）…`} tone="secondary" size="phone" />
          <Button label="刪除 tag…" tone="primary" size="phone" />
        </div>
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

export default function PhoneDerived(): Markup {
  return (
    <Page
      title="iPhone · 已存查詢、彙整、清除空 tag"
      subtitle="內容與「桌面 · 已存查詢、彙整、清除空 tag」相同，換成手機的入口。"
    >
      <Section title="已存查詢" description="在搜尋分頁儲存，列在 tag 分頁最上層的底部，搜尋分頁的關鍵字清單也列出。">
        <Row columns={3}>
          <Figure
            title="A · 搜尋分頁，關鍵字上面（未採用）"
            caption="沒有查詢時就看得到，不用捲過整串關鍵字。點一下留在搜尋分頁並套用。"
          >
            <KeywordList savedAt="top" />
          </Figure>
          <Figure title="B · 搜尋分頁，關鍵字下面（採用）" caption="和 tag 分頁一致，但關鍵字多時要捲到底。">
            <KeywordList savedAt="bottom" />
          </Figure>
        </Row>
        <Row columns={3}>
          <Figure title="搜尋 · 儲存查詢" caption="有查詢時，導覽列右邊出現。">
            <Results />
          </Figure>
          <Figure title="命名" caption="同名時按鈕變成「覆蓋」。">
            <Results>
              <PhoneAlert title="儲存查詢" actions={["取消", "儲存"]}>
                <TextField label="名稱" state="focus" value="rust 不含 async" size="phone" width="w-full" />
              </PhoneAlert>
            </Results>
          </Figure>
          <Figure title="tag 分頁底部" caption="點一下：切到搜尋分頁並套用查詢。">
            <TreeTop />
          </Figure>
        </Row>
        <Row columns={3}>
          <Figure title="長按一個已存查詢" caption="三個操作都可以復原。">
            <TreeTop pressed="rust 不含 async">
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute left-6 top-92">
                <Menu
                  size="phone"
                  title="rust 不含 async"
                  items={[{ label: "重新命名…" }, { label: "以目前查詢更新" }, "separator", {
                    label: "刪除",
                    tone: "danger",
                  }]}
                />
              </div>
            </TreeTop>
          </Figure>
          <Figure
            title="tag 不見了 · tag 分頁（D115）"
            caption="名稱下面寫出對不到 tag 的詞，前面加警告圖示。寫不下時截斷。"
          >
            <TreeTop saved={STALE_SAVED} />
          </Figure>
          <Figure title="tag 不見了 · 搜尋分頁" caption="關鍵字下面的同一組，樣子相同。">
            <KeywordList savedAt="bottom" saved={STALE_SAVED} />
          </Figure>
        </Row>
      </Section>

      <Section title="彙整（Pivot）" description="搜尋分頁的「關鍵字」清單長按一個關鍵字，選「彙整」，一層一層往下。">
        <Row columns={3}>
          <Figure title="長按選單" caption="原本三項之後多一項。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="搜尋" />} tabs={2}>
                <PhoneSearchHead query="開發" mode="keywords" count={5} />
                <PhonePlainRow icon="tag" name="rust" count={3} state="pressed" />
                <PhonePlainRow icon="tag" name="web" count={2} />
              </PhoneScreen>
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute left-6 top-72">
                <Menu
                  size="phone"
                  title="rust"
                  items={[{ label: "加入" }, { label: "排除" }, { label: "拿掉", state: "disabled" }, "separator", {
                    label: "彙整「rust」",
                  }]}
                />
              </div>
            </PhoneFrame>
          </Figure>
          <Figure title="根" caption="上方是它原本的位置，點一下開啟真正的 tag。子層沒有 ⋯。">
            <Pivot />
          </Figure>
          <Figure title="下一層" caption="只列直接標在這一層的書籤。">
            <Pivot leaf />
          </Figure>
        </Row>
      </Section>

      <Section title="清除空 tag" description="健康的空 tag 細節頁。">
        <Row columns={3}>
          <Figure title="細節" caption="逐一刪除保留。">
            <EmptyScreen />
          </Figure>
          <Figure title="確認" caption="整批算一步，可以復原。">
            <EmptyScreen>
              <PhoneAlert title={`清除 ${EMPTY.length} 個空 tag？`} actions={["取消", "清除"]}>
                {EMPTY.join("、")}；其中 1 個有描述。Raindrop 呼叫 2 次。
              </PhoneAlert>
            </EmptyScreen>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
