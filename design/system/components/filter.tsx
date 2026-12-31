// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
// The one view (D134): the search bar with keyword chips, and the left panel with both filters.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { NavItem } from "./chrome.tsx";
import { Icon } from "./icon.tsx";
import { Segmented } from "./button.tsx";
import { Count } from "./tag.tsx";
import { type KeywordMark, KeywordRow, LevelRow, type RowState, TreeRow } from "./tree.tsx";
import { FoldAllButton, levelLabel, SidebarSection } from "./shell.tsx";
import { type ChipMode, type FilterChip, type oneView, type TextMode, UNTAGGED } from "../sample.ts";

export const CHIP_MODES = ["must", "any", "not"] as const satisfies readonly ChipMode[];
export type FilterChipState = "default" | "hover" | "focus" | "open";
export const FILTER_CHIP_STATES = [
  "default",
  "hover",
  "focus",
  "open",
] as const satisfies readonly FilterChipState[];

/// Each group has a look of its own, told apart by shape as well as colour: 必須 filled, 任一 a dashed
/// outline, 排除 red and struck through.
const MODE_LOOK: Record<ChipMode, { rest: string; lit: string }> = {
  must: { rest: "border-transparent bg-accent-soft text-text", lit: "border-accent bg-accent-soft text-text" },
  any: {
    rest: "border-dashed border-accent bg-canvas text-text",
    lit: "border-dashed border-accent bg-hover text-text",
  },
  not: { rest: "border-transparent bg-danger-soft text-danger", lit: "border-danger bg-danger-soft text-danger" },
};
export const MODE_TITLE: Record<ChipMode, string> = { must: "必須", any: "任一", not: "排除" };

/// A picked keyword. Its left part opens the menu of the three groups, × removes it. Both keep their
/// room in every state, so nothing moves under the pointer. The group is not written on the chip; the
/// tooltip and the accessible name say it.
export function KeywordChip(props: { chip: FilterChip; state?: FilterChipState }): Markup {
  const { chip } = props;
  const state = props.state ?? "default";
  const look = MODE_LOOK[chip.mode][state === "hover" || state === "open" ? "lit" : "rest"];
  return (
    <span
      title={`${MODE_TITLE[chip.mode]}：${chip.name}`}
      class={`inline-flex h-6 shrink-0 items-center overflow-hidden rounded-chip border text-caption ${look} ${
        state === "focus" ? "ring-2 ring-focus" : ""
      }`}
    >
      <span class="flex h-full items-center gap-1 px-1">
        <Icon name="chevronDown" size="size-3" />
        <span class={chip.mode === "not" ? "line-through" : ""}>{chip.name}</span>
      </span>
      <span class="flex h-full items-center px-1">
        <Icon name="close" size="size-3" />
      </span>
    </span>
  );
}

/// The chips that found no room in the bar.
function MoreChips(props: { count: number; open?: boolean }): Markup {
  return (
    <span
      class={`inline-flex h-6 shrink-0 items-center rounded-chip px-1.5 text-caption font-medium text-text ${
        props.open ? "bg-selected" : "bg-hover"
      }`}
    >
      +{props.count}
    </span>
  );
}

/// The search bar: text at the left with its 模糊 / 精確 switch, chips at the right, × clears it all.
/// `fits` is how many chips have room; the rest sit behind `+N`. `disabled`: no token yet.
export function SearchBar(
  props: {
    text?: string;
    mode?: TextMode;
    focus?: boolean;
    chips?: FilterChip[];
    fits?: number;
    moreOpen?: boolean;
    disabled?: boolean;
  },
): Markup {
  const chips = props.chips ?? [];
  const fits = props.fits ?? chips.length;
  const text = props.text ?? "";
  return (
    <div
      class={`flex h-8 min-w-0 flex-1 items-center gap-2 rounded-control border px-2.5 text-body ${
        props.disabled ? "bg-pane" : "bg-canvas"
      } ${props.focus ? "border-focus ring-2 ring-accent-soft" : "border-border"}`}
    >
      <span class="text-muted">
        <Icon name="search" />
      </span>
      <span class="flex min-w-0 flex-1 items-center">
        <span class={`truncate ${text === "" ? "text-dim" : "text-text"}`}>{text === "" ? "搜尋文字" : text}</span>
        {props.focus ? <span class="h-4 w-px bg-text" /> : ""}
      </span>
      {props.disabled ? "" : <Segmented options={["模糊", "精確"]} active={props.mode === "exact" ? 1 : 0} />}
      {chips.slice(0, fits).map((chip) => <KeywordChip chip={chip} />)}
      {chips.length > fits ? <MoreChips count={chips.length - fits} open={props.moreOpen} /> : ""}
      {chips.length > 0 || text !== ""
        ? (
          <span class="text-muted" title="清除全部">
            <Icon name="close" />
          </span>
        )
        : ""}
    </div>
  );
}

/// The keywords that match what is typed; picking one makes a chip of it.
export function Suggestions(props: { rows: { name: string; count: number }[]; active?: number }): Markup {
  return (
    <div class="flex w-80 flex-col rounded-panel border border-border bg-canvas py-1 shadow-menu">
      <span class="px-3 pb-1 pt-1.5 text-caption text-muted">關鍵字</span>
      {props.rows.map((row, index) => (
        <span
          class={`mx-1 flex h-7 items-center gap-2 rounded-control px-2 text-body ${
            index === props.active ? "bg-selected" : ""
          }`}
        >
          <span class="text-muted">
            <Icon name="tag" size="size-3.5" />
          </span>
          <span class="flex-1 truncate">{row.name}</span>
          <Count value={row.count} />
        </span>
      ))}
    </div>
  );
}

/// The line over the list while a filter is on and the place shows its own level only: what more there
/// is below, and the button that turns the switch.
export function BelowLine(props: { count: number }): Markup {
  return (
    <div class="flex h-9 shrink-0 items-center gap-3 border-b border-border px-3 text-caption text-muted">
      <span>含子 tag 共 {props.count} 個書籤</span>
      <span class="font-medium text-accent">全部列出</span>
    </div>
  );
}

const MARK: Record<ChipMode, KeywordMark> = { must: "include", any: "any", not: "exclude" };

/// The left panel: three destinations, then both filters at once. `place` is the selected tree row,
/// root when absent, none with `nowhere`. 已存查詢 and 收藏集 start closed.
export function FilterSidebar(
  props: {
    view: ReturnType<typeof oneView>;
    place?: string;
    nowhere?: boolean;
    closed?: ("tree" | "keywords")[];
    treeStates?: Record<string, RowState>;
    keywordStates?: Record<string, RowState>;
  },
): Markup {
  const { view } = props;
  const open = (name: "tree" | "keywords") => !props.closed?.includes(name);
  const root = { name: "root", count: view.total, depth: 0, open: true };
  return (
    <aside class="flex w-60 shrink-0 flex-col overflow-hidden border-r border-border bg-pane">
      <div class="flex shrink-0 flex-col gap-0.5 p-2">
        <NavItem icon="inbox" label="收件匣" count={UNTAGGED} />
        <NavItem icon="health" label="健康檢查" count={14} />
        <NavItem icon="settings" label="設定" />
      </div>
      <SidebarSection
        label={view.filtered ? "Tag tree · 已篩選" : "Tag tree"}
        open={open("tree")}
        fill
        trailing={
          <>
            <FoldAllButton anyOpen />
            <span class="text-muted" title="新增最上層 tag…">
              <Icon name="plus" size="size-3.5" />
            </span>
          </>
        }
      >
        <TreeRow
          node={root}
          state={props.treeStates?.root ?? (props.place === undefined && !props.nowhere ? "selected" : "default")}
        />
        {view.rows.map(({ path, node }) => (
          <TreeRow node={node} state={props.treeStates?.[path] ?? (path === props.place ? "selected" : "default")} />
        ))}
      </SidebarSection>
      <SidebarSection label="關鍵字" open={open("keywords")} fill trailing={<FoldAllButton anyOpen />}>
        {view.levels.map((section) => (
          <>
            <LevelRow label={levelLabel(section.level)} open />
            {section.rows.map((row) => (
              <KeywordRow
                name={row.name}
                count={row.count}
                mark={row.mode ? MARK[row.mode] : "none"}
                level={row.count === 0 ? "dim" : "normal"}
                state={props.keywordStates?.[row.name]}
                both={row.both}
              />
            ))}
          </>
        ))}
      </SidebarSection>
      <SidebarSection label="已存查詢" open={false}>{"" as Child}</SidebarSection>
      <SidebarSection label="收藏集" open={false}>{"" as Child}</SidebarSection>
    </aside>
  );
}
