// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame } from "../components/chrome.tsx";
import { levelLabel, PhoneNavBar, PhoneScreen, PhoneSearchHead } from "../components/shell.tsx";
import { PhonePlainRow as PlainRow, PhoneTagRow } from "../components/tree.tsx";
import { PhoneBookmarkRow } from "../components/bookmark.tsx";
import { Icon } from "../components/icon.tsx";
import { BOOKMARKS, COLLECTIONS, FILTERED_TREE, keywordSections, TREE } from "../sample.ts";

const HAS_RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => tag.split("/").includes("rust")));
const RUST_NOT_ASYNC = HAS_RUST.filter((bookmark) => !bookmark.tags.some((tag) => tag.split("/").includes("async")));
const ADD = <Icon name="plus" size="size-6" />;

export default function PhoneTreeSearch(): Markup {
  return (
    <Page
      title="iPhone · Tag tree 與搜尋"
      subtitle="spec §8.1、§8.2、§8.4。樹一層一個畫面（下一層見「版面 · iPhone 12」）；搜尋分頁放關鍵字與查詢。"
    >
      <Section
        title="Tag tree 的第一層"
        description="根層只有 tag，沒有書籤：沒 tag 的書籤都在收件匣。收藏集放在最下面，是唯讀篩選。"
      >
        <Row columns={1}>
          <Figure
            title="tag · 根層"
            caption="右上 ＋ 開新增書籤。點收藏集只篩選，和查詢是 AND；wenmarks 不在收藏集之間搬書籤。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="tag" trailing={ADD} large />} tabs={0}>
                {TREE.filter((node) => node.depth === 0).map((node) => (
                  <PhoneTagRow name={node.name} count={node.count} />
                ))}
                <GroupLabel label="收藏集（篩選）" size="phone" />
                {COLLECTIONS.map((collection) => (
                  <PlainRow icon="folder" name={collection.name} count={collection.count} />
                ))}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
      <Section
        title="搜尋"
        description="沒輸入時列出所有關鍵字；輸入查詢後，結果可以切成清單、篩選後的樹，或結果裡的關鍵字。"
      >
        <Row columns={3}>
          <Figure
            title="搜尋 · 關鍵字"
            caption="依最淺出現的層分區，區內依數量排序，0 也列出。點一個關鍵字把它加進查詢，長按可以排除（見「關鍵字多選與子樹模式」）。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="搜尋" large />} tabs={2}>
                <PhoneSearchHead />
                {keywordSections().map((section) => (
                  <>
                    <GroupLabel label={levelLabel(section.level)} size="phone" />
                    {section.rows.map((keyword) => <PlainRow icon="tag" name={keyword.name} count={keyword.count} />)}
                  </>
                ))}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="查詢 rust -async · 清單" caption="排除的詞是紅色。結果最新優先。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="搜尋" />} tabs={2}>
                <PhoneSearchHead query="rust -async" mode="list" count={RUST_NOT_ASYNC.length} />
                {RUST_NOT_ASYNC.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure
            title="查詢 rust -async · 樹"
            caption="同一個樹的下鑽畫面，只剩符合的 tag，數字是篩選後的數量。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="搜尋" />} tabs={2}>
                <PhoneSearchHead query="rust -async" mode="tree" count={RUST_NOT_ASYNC.length} />
                {FILTERED_TREE.filter((node) => node.depth === 0).map((node) => (
                  <PhoneTagRow name={node.name} count={node.count} />
                ))}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
