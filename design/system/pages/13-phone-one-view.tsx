// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame, PhoneNavBar } from "../components/chrome.tsx";
import { PhoneTagRow } from "../components/tree.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { EmptyState } from "../components/status.tsx";
import { Button, Segmented } from "../components/button.tsx";
import { Icon } from "../components/icon.tsx";
import { Menu } from "../components/menu.tsx";
import { MODE_TITLE } from "../components/filter.tsx";
import {
  KeywordSheet,
  OneViewScreen,
  PhoneFilterHead,
  PhoneKeywords,
  PhoneListLine,
  PhoneSuggestions,
} from "../components/phone-filter.tsx";
import { type ChipMode, type Filter, type FilterChip, oneView } from "../sample.ts";

const chip = (mode: ChipMode, name: string): FilterChip => ({ mode, name });
const ADD = <Icon name="plus" size="size-6" />;
const GROUPS = [chip("must", "rust"), chip("any", "wasm"), chip("any", "async"), chip("not", "待讀")];

/// The whole screen for one filter: every number and row comes from it. `layer` lies over the screen.
function Screen(
  props: { filter: Filter; subtree?: boolean; focus?: boolean; layer?: Child; saved?: boolean },
): Markup {
  const { filter } = props;
  const view = oneView(filter, []);
  const { place } = filter;
  const listed = props.subtree ? view.subtree : view.direct;
  const names = place?.split("/") ?? [];
  const nav = (
    <PhoneNavBar
      title={names.at(-1) ?? "書籤"}
      back={place ? names.at(-2) ?? "root" : undefined}
      trailing={view.filtered ? <span class="px-2">儲存查詢</span> : place ? "" : <span class="px-2">{ADD}</span>}
      large={!place && !view.filtered}
    />
  );
  return (
    <PhoneFrame>
      <OneViewScreen nav={nav}>
        <PhoneFilterHead text={filter.text} mode={filter.textMode} chips={filter.chips} focus={props.focus} />
        <PhoneListLine
          count={place || props.subtree ? listed.length : undefined}
          subtree={props.subtree}
          below={view.filtered && !props.subtree && view.subtree.length > listed.length
            ? view.subtree.length
            : undefined}
        />
        {props.subtree
          ? ""
          : view.folders.map((node) => <PhoneTagRow name={node.name} count={node.count} leaf={node.leaf} />)}
        {view.subtree.length === 0
          ? (
            <EmptyState icon="search" title="沒有符合的書籤" action={<Button label="清除篩選" tone="secondary" />}>
              {place} 裡沒有書籤符合搜尋的條件。
            </EmptyState>
          )
          : listed.map((bookmark) => {
            const under = place && !bookmark.tags.includes(place)
              ? bookmark.tags.filter((tag) => tag.startsWith(`${place}/`)).map((tag) => tag.slice(place.length + 1))
                .join("、")
              : undefined;
            return <PhoneBookmarkRow bookmark={bookmark} under={under} />;
          })}
        {props.saved
          ? (
            <>
              <GroupLabel label="已存查詢" size="phone" />
              {[["rust 設計", 2], ["待讀的開發文章", 1]].map(([name, count]) => (
                <div class="flex min-h-11 items-center border-b border-border px-4 text-phone-body">
                  <span class="flex-1">{name}</span>
                  <span class="text-muted">{count}</span>
                </div>
              ))}
              <GroupLabel label="收藏集（篩選）" size="phone" />
            </>
          )
          : ""}
      </OneViewScreen>
      {props.layer ?? ""}
    </PhoneFrame>
  );
}

/// Option B: the keywords beside the tags under one switch, instead of in a sheet.
function SwitchScreen(props: { keywords: boolean; chips?: FilterChip[] }): Markup {
  const view = oneView({ chips: props.chips }, []);
  return (
    <PhoneFrame>
      <OneViewScreen nav={<PhoneNavBar title="書籤" trailing={<span class="px-2">{ADD}</span>} />}>
        <PhoneFilterHead keywordButton={false} />
        <div class="shrink-0 border-b border-border px-4 py-2">
          <Segmented size="phone" options={["Tag tree", "關鍵字"]} active={props.keywords ? 1 : 0} />
        </div>
        {props.keywords
          ? <PhoneKeywords view={view} />
          : view.folders.map((node) => <PhoneTagRow name={node.name} count={node.count} leaf={node.leaf} />)}
      </OneViewScreen>
    </PhoneFrame>
  );
}

export default function PhoneOneView(): Markup {
  const typed = oneView({}, []).levels.flatMap((section) => section.rows).filter((row) => /^w/.test(row.name));
  const picked = [chip("must", "rust"), chip("not", "待讀")];
  return (
    <Page
      title="iPhone · 單一 view（提案）"
      subtitle="D134 第 7 步，等你看過再做。把 tag 和搜尋兩個分頁合成一個「書籤」分頁，條件和桌面一樣疊加：位置、關鍵字、文字。頁上的數字都由同一組範例書籤算出。"
    >
      <Section
        title="瀏覽"
        description="底部剩四個分頁。每一層上方都有搜尋框和關鍵字，往下一層或回上一層，條件都留著。"
      >
        <Row columns={3}>
          <Figure
            title="root"
            caption="第一層 tag，下面接已存查詢和收藏集，和現在的 tag 分頁一樣。右上 ＋ 新增書籤。"
          >
            <Screen filter={{}} saved />
          </Figure>
          <Figure
            title="開發/rust"
            caption="子 tag 在前，接著是直接標在這層的書籤。「只列這層／含子 tag」移到清單上方，每一層都在同一個位置。"
          >
            <Screen filter={{ place: "開發/rust" }} />
          </Figure>
          <Figure title="含子 tag" caption="列出整棵子樹；↳ 後面是它在哪個子 tag。">
            <Screen filter={{ place: "開發/rust" }} subtree />
          </Figure>
        </Row>
      </Section>

      <Section
        title="怎麼選關鍵字：A 按鈕開面板（建議）"
        description="按「＋ 關鍵字」從底部拉出清單。選的時候看得到每個關鍵字還剩幾個，選完回到原來的位置。"
      >
        <Row columns={3}>
          <Figure
            title="A · 選關鍵字"
            caption="點一下加入必須，再點拿掉；長按選必須、任一、排除。面板不會自己關，底部按鈕寫出目前符合幾個。"
          >
            <Screen
              filter={{ chips: picked }}
              layer={<KeywordSheet view={oneView({ chips: picked }, [])} chips={picked} />}
            />
          </Figure>
          <Figure
            title="A · 選好之後"
            caption="chip 的樣子和桌面一樣：實心是必須、虛線框是任一、紅色刪除線是排除。放不下就左右滑，不收進 +N。"
          >
            <Screen filter={{ chips: GROUPS }} subtree />
          </Figure>
          <Figure title="A · 點 chip" caption="選單換分組或拿掉；點 × 直接拿掉。">
            <Screen
              filter={{ chips: GROUPS }}
              subtree
              layer={
                <>
                  <div class="absolute inset-0 bg-scrim" />
                  <div class="absolute left-26 top-48">
                    <Menu
                      size="phone"
                      width="w-64"
                      title="關鍵字 · rust"
                      items={[
                        { label: `${MODE_TITLE.must}（全都要有）`, checked: true },
                        { label: `${MODE_TITLE.any}（至少有一個）` },
                        { label: `${MODE_TITLE.not}（都不能有）` },
                        "separator",
                        { label: "彙整「rust」" },
                        { label: "拿掉", tone: "danger" },
                      ]}
                    />
                  </div>
                </>
              }
            />
          </Figure>
        </Row>
      </Section>

      <Section
        title="怎麼選關鍵字：B 清單上方切換"
        description="和現在的搜尋分頁比較像。缺點：看關鍵字時看不到 tag 和書籤，選完要自己切回來；多佔一排高度。"
      >
        <Row columns={3}>
          <Figure title="B · Tag tree">
            <SwitchScreen keywords={false} />
          </Figure>
          <Figure title="B · 關鍵字">
            <SwitchScreen keywords />
          </Figure>
        </Row>
      </Section>

      <Section
        title="文字搜尋"
        description="找標題、網址、描述和備註，和桌面相同。原本手機上打的查詢語法不再使用，舊的已存查詢照常可開。"
      >
        <Row columns={3}>
          <Figure
            title="打字時"
            caption="有字才出現「模糊／精確」，隨時看得出是哪一種。相符的關鍵字列在下面，點了變成 chip，打的字清掉。"
          >
            <PhoneFrame>
              <OneViewScreen nav={<PhoneNavBar title="書籤" trailing={<span class="px-2">儲存查詢</span>} />}>
                <PhoneFilterHead text="w" focus />
                <PhoneSuggestions rows={typed} />
              </OneViewScreen>
            </PhoneFrame>
          </Figure>
          <Figure
            title="rust · 只列這層"
            caption="開關不會自己變。底下還有符合的書籤時寫出總數，按「全部列出」才切換。"
          >
            <Screen filter={{ text: "rust" }} />
          </Figure>
          <Figure title="按了「全部列出」" caption="和桌面一樣，記在這台裝置，直到你切回來。">
            <Screen filter={{ text: "rust" }} subtree />
          </Figure>
        </Row>
      </Section>

      <Section title="三種條件疊加" description="右上的「儲存查詢」存下位置、關鍵字、文字和模糊／精確。">
        <Row columns={3}>
          <Figure
            title="開發 ＋ rust ＋「設計」"
            caption="往下一層、回上一層，條件都留著。換到收件匣時，提案是照現在的做法：條件先收起來，回到書籤才恢復。"
          >
            <Screen filter={{ place: "開發", chips: [chip("must", "rust")], text: "設計" }} subtree />
          </Figure>
          <Figure title="沒有結果" caption="「清除篩選」清掉關鍵字和文字，位置留著。">
            <Screen filter={{ place: "生活", chips: [chip("must", "rust")] }} />
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
