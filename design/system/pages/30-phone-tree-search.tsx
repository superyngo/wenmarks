import type { Markup } from "@design/jsx/jsx-runtime";
import { Figure, Page, Row, Section } from "../components/page.tsx";
import { GroupLabel, PhoneFrame } from "../components/chrome.tsx";
import { PhoneNavBar, PhoneScreen } from "../components/shell.tsx";
import { PhoneFilterHead, PhoneLevel, PhoneListLine, PhoneRoot } from "../components/phone-filter.tsx";
import { PhonePlainRow, PhoneTagRow } from "../components/tree.tsx";
import { Icon } from "../components/icon.tsx";
import { BOOKMARKS, COLLECTIONS, type FilterChip, FILTERED_TREE, segments, TREE } from "../sample.ts";

const HAS_RUST = BOOKMARKS.filter((bookmark) => bookmark.tags.some((tag) => segments(tag).includes("rust")));
const RUST_NOT_ASYNC = HAS_RUST.filter((bookmark) => !bookmark.tags.some((tag) => segments(tag).includes("async")));
const CHIPS: FilterChip[] = [{ mode: "must", name: "rust" }, { mode: "not", name: "async" }];

export default function PhoneTreeSearch(): Markup {
  return (
    <Page
      title="iPhone · root 與篩選"
      subtitle="spec §8.1、§8.2、§8.4 與單一 view（D134）。樹一層一個畫面（下一層見「版面 · iPhone 12」）；選關鍵字、文字搜尋和疊加見「iPhone · 單一 view」。"
    >
      <Section
        title="書籤分頁的 root"
        description="「只列這層」時 root 只列第一層 tag，不列書籤；「含子 tag」列出全部，沒 tag 的也在內。收藏集放在最下面，是唯讀篩選。"
      >
        <Row columns={3}>
          <Figure
            title="沒有條件"
            caption="右上 ＋ 開新增書籤。點收藏集只篩選，和其他條件是 AND；wenmarks 不在收藏集之間搬書籤。"
          >
            <PhoneFrame>
              <PhoneScreen
                nav={<PhoneNavBar title="書籤" trailing={<Icon name="plus" size="size-6" />} large />}
                tabs={0}
              >
                <PhoneRoot tags={TREE.filter((node) => node.depth === 0)}>
                  <GroupLabel label="收藏集" size="phone" />
                  {COLLECTIONS.map((collection) => (
                    <PhonePlainRow icon="folder" name={collection.name} count={collection.count} />
                  ))}
                </PhoneRoot>
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure
            title="rust、不含 async · 只列這層"
            caption="同一個下鑽畫面，只剩符合的 tag，數字是篩選後的數量。"
          >
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="書籤" trailing="儲存查詢" />} tabs={0}>
                <PhoneFilterHead chips={CHIPS} />
                <PhoneListLine below={RUST_NOT_ASYNC.length} sortState="disabled" />
                {FILTERED_TREE.filter((node) => node.depth === 0).map((node) => (
                  <PhoneTagRow name={node.name} count={node.count} />
                ))}
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
          <Figure title="rust、不含 async · 含子 tag" caption="列出符合的書籤，最新優先。">
            <PhoneFrame>
              <PhoneScreen nav={<PhoneNavBar title="書籤" trailing="儲存查詢" />} tabs={0}>
                <PhoneLevel
                  tags={[]}
                  bookmarks={[]}
                  subtree={RUST_NOT_ASYNC.map((bookmark) => ({ bookmark }))}
                  chips={CHIPS}
                />
              </PhoneScreen>
            </PhoneFrame>
          </Figure>
        </Row>
      </Section>
    </Page>
  );
}
