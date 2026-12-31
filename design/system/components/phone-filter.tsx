// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
// The one view on the phone (D134): the search field, the chip row, a level and the keyword sheet.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { GroupLabel } from "./chrome.tsx";
import { Icon } from "./icon.tsx";
import { type ControlState, Segmented, SortButton } from "./button.tsx";
import { PhoneBookmarkRow } from "./bookmark.tsx";
import { Count } from "./tag.tsx";
import { type KeywordMark, PhonePlainRow, PhoneTagRow } from "./tree.tsx";
import { MODE_TITLE } from "./filter.tsx";
import type { MenuItem } from "./menu.tsx";
import { levelLabel, PhoneScreen } from "./shell.tsx";
import {
  type Bookmark,
  type ChipMode,
  type FilterChip,
  type oneView,
  type TextMode,
  type TreeNode,
  UNTAGGED,
} from "../sample.ts";

/// The tab 書籤, the first of four.
export function OneViewScreen(props: { nav: Markup; children: Child }): Markup {
  return <PhoneScreen nav={props.nav} tabs={0} inbox={UNTAGGED}>{props.children}</PhoneScreen>;
}

const CHIP: Record<ChipMode, string> = {
  must: "border-transparent bg-accent-soft text-text",
  any: "border-dashed border-accent bg-canvas text-text",
  not: "border-transparent bg-danger-soft text-danger",
};

/// A picked keyword, with the looks of the desktop chip. The name opens its menu, × takes it out; each
/// part is 44px high to the finger, though the chip is drawn 32px high.
export function PhoneChip(props: { chip: FilterChip; open?: boolean }): Markup {
  const { chip } = props;
  return (
    <span
      title={`${MODE_TITLE[chip.mode]}：${chip.name}`}
      class={`inline-flex h-8 shrink-0 items-center rounded-control border text-phone-caption ${CHIP[chip.mode]} ${
        props.open ? "ring-2 ring-focus" : ""
      }`}
    >
      <span class={`pl-3 pr-1 ${chip.mode === "not" ? "line-through" : ""}`}>{chip.name}</span>
      <span class="flex h-full w-8 items-center justify-center">
        <Icon name="close" size="size-4" />
      </span>
    </span>
  );
}

/// The top of the view at every level: the text field, 模糊 / 精確 while there is a text, and the row of
/// chips. The row slides sideways; `+ 關鍵字` stays at its left end.
export function PhoneFilterHead(
  props: { text?: string; mode?: TextMode; focus?: boolean; chips?: FilterChip[]; keywordButton?: boolean },
): Markup {
  const text = props.text ?? "";
  const chips = props.chips ?? [];
  return (
    <div class="flex shrink-0 flex-col gap-2 border-b border-border bg-pane pb-2.5 pt-1">
      <div
        class={`mx-4 flex h-10 items-center gap-2 rounded-panel border bg-canvas pl-2.5 pr-1.5 text-phone-body ${
          props.focus ? "border-focus ring-2 ring-accent-soft" : "border-border"
        }`}
      >
        <span class="text-muted">
          <Icon name="search" size="size-5" />
        </span>
        <span class="flex min-w-0 flex-1 items-center">
          <span class={`truncate ${text === "" ? "text-dim" : ""}`}>{text === "" ? "搜尋文字" : text}</span>
          {props.focus ? <span class="h-5 w-px bg-text" /> : ""}
        </span>
        {text === ""
          ? ""
          : <Segmented size="phone" options={["模糊", "精確"]} active={props.mode === "exact" ? 1 : 0} />}
        {text === "" ? "" : (
          <span class="px-1 text-muted" title="清除文字">
            <Icon name="close" size="size-5" />
          </span>
        )}
      </div>
      {props.keywordButton === false ? "" : (
        <div class="flex items-center gap-2 overflow-hidden pl-4">
          <span class="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-border bg-canvas px-2.5 text-phone-caption font-medium text-accent">
            <Icon name="plus" size="size-4" />
            關鍵字
          </span>
          {chips.map((chip) => <PhoneChip chip={chip} />)}
        </div>
      )}
    </div>
  );
}

/// The line over the list: how many, 只列這層 / 含子 tag, sort. `below` is how many match with the levels
/// under this one, when more than are listed.
export function PhoneListLine(
  props: { count?: number; subtree?: boolean; below?: number; sortState?: ControlState },
): Markup {
  return (
    <div class="flex shrink-0 flex-col border-b border-border">
      <div class="flex min-h-11 items-center gap-2 pl-4 pr-1">
        <span class="flex-1 text-phone-caption text-muted">
          {props.count === undefined ? "" : `${props.count} 個書籤`}
        </span>
        <Segmented size="phone" options={["只列這層", "含子 tag"]} active={props.subtree ? 1 : 0} />
        <SortButton size="phone" state={props.sortState} />
      </div>
      {props.below === undefined
        ? ""
        : (
          <div class="flex min-h-11 items-center gap-3 border-t border-border px-4 text-phone-caption text-muted">
            <span class="flex-1">含子 tag 共 {props.below} 個書籤</span>
            <span class="font-medium text-accent">全部列出</span>
          </div>
        )}
    </div>
  );
}

/// One level of 書籤: the head, the line, then its child tags and the bookmarks tagged exactly here
/// (view.leaf-placement), or with 含子 tag the whole subtree. `banner` lies under the head.
export function PhoneLevel(
  props: {
    tags: TreeNode[];
    bookmarks: Bookmark[];
    subtree?: { bookmark: Bookmark; under?: string }[];
    sortState?: ControlState;
    chips?: FilterChip[];
    banner?: Child;
  },
): Markup {
  return (
    <>
      <PhoneFilterHead chips={props.chips} />
      {props.banner ?? ""}
      <PhoneListLine
        count={(props.subtree ?? props.bookmarks).length}
        subtree={props.subtree !== undefined}
        sortState={props.sortState}
      />
      {props.subtree
        ? props.subtree.map((entry) => <PhoneBookmarkRow bookmark={entry.bookmark} under={entry.under} />)
        : (
          <>
            {props.tags.map((node) => <PhoneTagRow name={node.name} count={node.count} leaf={node.leaf} />)}
            {props.bookmarks.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
          </>
        )}
    </>
  );
}

/// The root under 只列這層: the top-level tags; `children` are the saved queries and collections.
export function PhoneRoot(props: { tags: TreeNode[]; banner?: Child; children?: Child }): Markup {
  return (
    <>
      <PhoneFilterHead />
      {props.banner ?? ""}
      <PhoneListLine sortState="disabled" />
      {props.tags.map((node) => <PhoneTagRow name={node.name} count={node.count} />)}
      {props.children ?? ""}
    </>
  );
}

const MARK: Record<ChipMode, KeywordMark> = { must: "include", any: "any", not: "exclude" };

/// Every keyword in its depth section, with the count inside the result.
export function PhoneKeywords(props: { view: ReturnType<typeof oneView> }): Markup {
  return (
    <>
      {props.view.levels.map((section) => (
        <>
          <GroupLabel label={levelLabel(section.level)} size="phone" />
          {section.rows.map((row) => (
            <PhonePlainRow
              icon="tag"
              name={row.name}
              count={row.count}
              mark={row.mode ? MARK[row.mode] : "none"}
              level={row.count === 0 ? "dim" : "normal"}
            />
          ))}
        </>
      ))}
    </>
  );
}

/// The menu of a keyword, or with `chip` of a chip, which has its × in place of 拿掉: its group is checked.
export function keywordItems(name: string, mode?: ChipMode, chip = false): MenuItem[] {
  return [
    { label: `${MODE_TITLE.must}（全都要有）`, checked: mode === "must" },
    { label: `${MODE_TITLE.any}（至少有一個）`, checked: mode === "any" },
    { label: `${MODE_TITLE.not}（都不能有）`, checked: mode === "not" },
    "separator",
    { label: `彙整「${name}」` },
    ...(chip
      ? []
      : [{ label: "拿掉", tone: "danger" as const, state: mode === undefined ? "disabled" as const : undefined }]),
    ...(chip ? [] : ["separator" as const, { label: "全部重新命名（3 個 tag）…" }]),
  ];
}

/// The keyword sheet: a tap puts a keyword in or takes it out, a long press offers the three groups. It
/// stays open, and its button says how many bookmarks are left.
export function KeywordSheet(props: { view: ReturnType<typeof oneView>; chips: FilterChip[] }): Markup {
  return (
    <div class="absolute inset-0 flex flex-col justify-end bg-scrim">
      <div class="flex h-4/5 flex-col overflow-hidden rounded-t-panel bg-canvas shadow-menu">
        <span class="mx-auto mt-1.5 h-1.5 w-9 shrink-0 rounded-full bg-frame" />
        <div class="flex h-11 shrink-0 items-center justify-between px-4 text-phone-body">
          <span class="min-w-16 text-accent">清除</span>
          <span class="font-semibold">關鍵字</span>
          <span class="flex min-w-16 justify-end font-semibold text-accent">完成</span>
        </div>
        <div class="flex shrink-0 gap-2 overflow-hidden border-b border-border px-4 pb-2.5">
          {props.chips.map((chip) => <PhoneChip chip={chip} />)}
        </div>
        <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <PhoneKeywords view={props.view} />
        </div>
        <div class="shrink-0 border-t border-border px-4 pb-10 pt-3">
          <span class="flex h-11 items-center justify-center rounded-panel bg-accent-fill text-phone-body font-semibold text-accent-ink">
            看 {props.view.subtree.length} 個書籤
          </span>
        </div>
      </div>
    </div>
  );
}

/// Keywords offered under the field while typing.
export function PhoneSuggestions(props: { rows: { name: string; count: number }[] }): Markup {
  return (
    <div class="flex flex-col">
      <GroupLabel label="關鍵字" size="phone" />
      {props.rows.map((row) => (
        <div class="flex min-h-11 items-center gap-3 border-b border-border px-4 text-phone-body">
          <span class="text-accent">
            <Icon name="plus" size="size-5" />
          </span>
          <span class="flex-1 truncate">{row.name}</span>
          <Count value={row.count} size="phone" />
        </div>
      ))}
    </div>
  );
}
