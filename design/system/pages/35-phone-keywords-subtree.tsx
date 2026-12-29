import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame } from "../components/chrome.tsx";
import { levelLabel, PhoneLevel, PhoneNavBar, PhoneScreen, PhoneSearchHead } from "../components/shell.tsx";
import { type KeywordMark, PhonePlainRow } from "../components/tree.tsx";
import { Menu, type MenuItem } from "../components/menu.tsx";
import { PhoneAlert } from "../components/dialog.tsx";
import { AT_RUST, BOOKMARKS, keywordSections, RUST_CHILDREN, RUST_SUBTREE } from "../sample.ts";

const segments = (tags: string[]) => new Set(tags.flatMap((tag) => tag.split("/")));
const RUST_NOT_ASYNC = BOOKMARKS.filter((bookmark) => {
  const keys = segments(bookmark.tags);
  return keys.has("rust") && !keys.has("async");
});
const MULTI = RUST_SUBTREE.find((entry) => entry.inside.length > 1)!;

/// The search tab with `rust -async` and the 關鍵字 switch: every keyword in its depth section, with
/// its mark and level (spec §8.2).
function KeywordScreen(props: { pressed?: string; children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="搜尋" />} tabs={2}>
        <PhoneSearchHead query="rust -async" mode="keywords" count={RUST_NOT_ASYNC.length} />
        {keywordSections("rust -async").map((section) => (
          <>
            <GroupLabel label={levelLabel(section.level)} size="phone" />
            {section.rows.map((keyword) => (
              <PhonePlainRow
                icon="tag"
                name={keyword.name}
                count={keyword.count}
                mark={keyword.mark}
                level={keyword.level}
                state={props.pressed === keyword.name ? "pressed" : "default"}
              />
            ))}
          </>
        ))}
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

/// Long-press menu for a keyword; items that do not apply to its mark are disabled.
function keywordItems(mark: KeywordMark): MenuItem[] {
  return [
    { label: "加入", state: mark === "include" ? "disabled" : "default" },
    { label: "排除", state: mark === "exclude" ? "disabled" : "default" },
    { label: "拿掉", state: mark === "none" ? "disabled" : "default" },
  ];
}

function RustScreen(props: { subtree?: boolean; children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="rust" back="開發" />} tabs={0}>
        <PhoneLevel tags={RUST_CHILDREN} bookmarks={AT_RUST} subtree={props.subtree ? RUST_SUBTREE : undefined} />
      </PhoneScreen>
      {props.children ?? ""}
    </PhoneFrame>
  );
}

export default function PhoneKeywordsSubtree(): Markup {
  return (
    <Page
      title="iPhone · 關鍵字多選與子樹模式"
      subtitle="spec §8.1、§8.2（taganize-design 2.1.0）。手機沒有 ⇧：點一下加入，長按選加入、排除或拿掉。"
    >
      <Section
        title="關鍵字與查詢共用"
        description="有查詢時，結果多一個「關鍵字」切換，列出全部關鍵字與結果內的數量，用來一步步縮小。"
      >
        <Row columns={3}>
          <Figure
            title="關鍵字 · rust -async"
            caption="和桌面一樣依層分區、四級：rust 選取、async 紅色刪除線；開發、wasm 和 rust 同路徑，圖示變藍、字較粗；0 的變淡。點一下已在查詢裡的關鍵字就拿掉。"
          >
            <KeywordScreen />
          </Figure>
          <Figure title="長按 閱讀" caption="不在查詢裡：可以加入或排除，「拿掉」是灰的。">
            <KeywordScreen pressed="閱讀">
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute left-6 top-92">
                <Menu items={keywordItems("none")} size="phone" title="閱讀" width="w-56" />
              </div>
            </KeywordScreen>
          </Figure>
          <Figure title="長按 rust" caption="已加入：可以改成排除或拿掉。">
            <KeywordScreen pressed="rust">
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute left-6 top-80">
                <Menu items={keywordItems("include")} size="phone" title="rust" width="w-56" />
              </div>
            </KeywordScreen>
          </Figure>
        </Row>
      </Section>

      <Section
        title="子樹模式"
        description="書籤區右上的開關，預設「只列這層」。「含子 tag」列出整棵子樹，每個書籤一次，不在這層的變淡並寫出子 tag。"
      >
        <Row columns={3}>
          <Figure title="只列這層（預設）" caption="和原本的下一層畫面一樣。">
            <RustScreen />
          </Figure>
          <Figure title="含子 tag" caption="↳ 後面是相對路徑；在兩個子 tag 的書籤只列一次。">
            <RustScreen subtree />
          </Figure>
          <Figure
            title="⋯ → 移動到… 閱讀/書"
            caption="書籤在子樹裡超過一個 tag，先問。其他 tag 保留。"
          >
            <RustScreen subtree>
              <PhoneAlert title="移動這個書籤的 2 個 tag？" actions={["取消", "移動"]}>
                {MULTI.inside.join("、")} 都換成 閱讀/書；閱讀/待讀 保留。Raindrop 呼叫 1 次。
              </PhoneAlert>
            </RustScreen>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
