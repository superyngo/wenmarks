import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { keywordItems, KeywordSheet, PhoneFilterHead, PhoneLevel } from "../components/phone-filter.tsx";
import { Menu } from "../components/menu.tsx";
import { PhoneAlert } from "../components/dialog.tsx";
import { AT_RUST, type FilterChip, oneView, RUST_CHILDREN, RUST_SUBTREE } from "../sample.ts";

const MULTI = RUST_SUBTREE.find((entry) => entry.inside.length > 1)!;

const CHIPS: FilterChip[] = [{ mode: "must", name: "rust" }, { mode: "not", name: "async" }];

/// The keyword sheet over the root, with rust in and async out.
function KeywordScreen(props: { children?: Child }): Markup {
  return (
    <PhoneFrame>
      <PhoneScreen nav={<PhoneNavBar title="書籤" trailing="儲存查詢" />} tabs={0}>
        <PhoneFilterHead chips={CHIPS} />
      </PhoneScreen>
      <KeywordSheet view={oneView({ chips: CHIPS }, [])} chips={CHIPS} />
      {props.children ?? ""}
    </PhoneFrame>
  );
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
      subtitle="spec §8.1、§8.2（taganize-design 2.1.0）。手機沒有 ⇧：點一下是必須，長按選必須、任一、排除或拿掉（D134）。"
    >
      <Section
        title="關鍵字面板"
        description="「＋ 關鍵字」從底部拉出，列出全部關鍵字與結果內的數量，用來一步步縮小。面板不會自己關。"
      >
        <Row columns={3}>
          <Figure
            title="rust、不含 async"
            caption="依層分區：rust 選取、async 紅色刪除線；0 的變淡。點一下已選的關鍵字就拿掉。"
          >
            <KeywordScreen />
          </Figure>
          <Figure title="長按 閱讀" caption="沒選過：可以選一個分組，「拿掉」是灰的。">
            <KeywordScreen>
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute right-3 top-92">
                <Menu items={keywordItems("閱讀")} size="phone" title="閱讀" width="w-64" />
              </div>
            </KeywordScreen>
          </Figure>
          <Figure title="長按 rust" caption="已是必須：可以換分組或拿掉。點 chip 的選單沒有「拿掉」，用 chip 上的 ×。">
            <KeywordScreen>
              <div class="absolute inset-0 bg-scrim" />
              <div class="absolute right-3 top-80">
                <Menu items={keywordItems("rust", "must")} size="phone" title="rust" width="w-64" />
              </div>
            </KeywordScreen>
          </Figure>
        </Row>
      </Section>

      <Section
        title="子樹模式"
        description="清單上方的開關，預設「只列這層」。「含子 tag」列出整棵子樹，每個書籤一次，不在這層的變淡並寫出子 tag。"
      >
        <Row columns={3}>
          <Figure title="只列這層（預設）" caption="子 tag 在前，接著是直接標在這層的書籤。">
            <RustScreen />
          </Figure>
          <Figure title="含子 tag" caption="↳ 後面是相對路徑；在兩個子 tag 的書籤只列一次。">
            <RustScreen subtree />
          </Figure>
          <Figure
            title="⋯ → 移動到… /閱讀/書"
            caption="書籤在子樹裡超過一個 tag，先問。其他 tag 保留。"
          >
            <RustScreen subtree>
              <PhoneAlert title="移動這個書籤的 2 個 tag？" actions={["取消", "移動"]}>
                {MULTI.inside.join("、")} 都換成 /閱讀/書；/閱讀/待讀 保留。Raindrop 呼叫 1 次。
              </PhoneAlert>
            </RustScreen>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
