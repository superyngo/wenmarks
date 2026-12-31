import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";
import { Count } from "./tag.tsx";
import type { KeywordLevel, TreeNode } from "../sample.ts";

export type RowState = "default" | "hover" | "selected" | "focus" | "dropMove" | "dropCopy";
export const ROW_STATES = [
  "default",
  "hover",
  "selected",
  "focus",
  "dropMove",
  "dropCopy",
] as const satisfies readonly RowState[];

/// Row background and outline for list-like rows. Focus is a 2px inset ring, always visible
/// and unique (wens-dev-principles ui.focus-visible); selection is a fill.
export function rowFill(state: RowState): string {
  switch (state) {
    case "default":
      return "bg-transparent";
    case "hover":
      return "bg-hover";
    case "selected":
      return "bg-selected";
    case "focus":
      return "bg-selected ring-2 ring-inset ring-focus";
    case "dropMove":
      return "bg-accent-soft ring-2 ring-inset ring-accent";
    case "dropCopy":
      return "bg-accent-soft ring-2 ring-inset ring-ok";
  }
}

/// One desktop tree row: 28px, 16px indent per level, disclosure, name, distinct count.
export function TreeRow(props: { node: TreeNode; state?: RowState; width?: string }): Markup {
  const { node } = props;
  const state = props.state ?? "default";
  // 4px plus 16px per level, at every depth (D43).
  const indent = `padding-left:${4 + node.depth * 16}px`;
  return (
    <div
      class={`flex h-7 items-center gap-1 rounded-control pr-2 text-body ${rowFill(state)} ${props.width ?? "w-full"}`}
      style={indent}
    >
      <span class="flex size-4 items-center justify-center text-dim">
        {node.leaf ? "" : <Icon name={node.open ? "chevronDown" : "chevronRight"} size="size-3.5" />}
      </span>
      <span class={`min-w-0 flex-1 truncate ${node.count === 0 ? "text-muted" : "text-text"}`}>{node.name}</span>
      {state === "dropCopy" ? <span class="text-micro text-ok">+ 加 tag</span> : ""}
      {state === "dropMove" ? <span class="text-micro text-accent">移到這裡</span> : ""}
      <Count value={node.count} />
    </div>
  );
}

/// One phone drill-down row: 44px minimum, name, count, chevron; `⋯` opens the row menu (§8.8).
export function PhoneTagRow(
  props: { name: string; count: number; leaf?: boolean; state?: "default" | "pressed"; menu?: boolean },
): Markup {
  return (
    <div
      class={`flex min-h-11 items-center gap-3 border-b border-border py-2.5 pl-4 pr-2 text-phone-body ${
        props.state === "pressed" ? "bg-hover" : "bg-canvas"
      }`}
    >
      <span class="text-accent">
        <Icon name="tag" size="size-5" />
      </span>
      <span class={`min-w-0 flex-1 truncate ${props.count === 0 ? "text-muted" : "text-text"}`}>{props.name}</span>
      <Count value={props.count} size="phone" />
      {props.menu === false ? "" : (
        <span class="flex size-8 items-center justify-center text-muted">
          <Icon name="more" size="size-5" />
        </span>
      )}
      <span class="text-dim">
        {props.leaf ? <span class="inline-block size-4" /> : <Icon name="chevronRight" size="size-4" />}
      </span>
    </div>
  );
}

/// The heading of one level of the desktop keyword list: the whole row folds and opens it (D133).
/// Its chevron sits where a keyword has its mark.
export function LevelRow(props: { label: string; open: boolean; state?: RowState }): Markup {
  return (
    <div
      class={`flex h-7 w-full items-center gap-1 rounded-control pl-1 pr-2 text-caption font-medium text-muted ${
        rowFill(props.state ?? "default")
      }`}
    >
      <span class="flex size-4 items-center justify-center text-dim">
        <Icon name={props.open ? "chevronDown" : "chevronRight"} size="size-3.5" />
      </span>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
    </div>
  );
}

/// How a keyword sits in the query the keyword list shares with the query bar (spec §8.2).
/// `any` is one of the 任一 group (D134): at least one of them has to match.
export type KeywordMark = "none" | "include" | "any" | "exclude";

/// One desktop keyword row. Included keywords are selected; `any` ones have a dashed outline; excluded ones are struck through with a
/// `−`. While a query is on, `level` shows how the keyword relates to the result (spec §8.2,
/// view.keyword-related): related keywords get an accent dot and a heavier name, dimmed ones (count 0)
/// a dim name; the count always stays, so the levels read without colour.
export function KeywordRow(
  props: { name: string; count: number; mark?: KeywordMark; level?: KeywordLevel; state?: RowState; both?: boolean },
): Markup {
  const mark = props.mark ?? "none";
  const state = props.state ?? (mark === "include" ? "selected" : "default");
  return (
    <div
      class={`flex h-7 w-full items-center gap-1 rounded-control pl-1 pr-2 text-body ${rowFill(state)} ${
        mark === "any" ? "outline-1 -outline-offset-1 outline-dashed outline-accent" : ""
      }`}
    >
      <span class={`flex size-4 items-center justify-center ${mark === "exclude" ? "text-danger" : "text-accent"}`}>
        {mark === "exclude" ? "−" : mark === "none" && props.level === "related" ? "•" : ""}
      </span>
      <span class={`min-w-0 flex-1 truncate ${keywordText(mark, props.level, props.count)}`}>{props.name}</span>
      {props.both
        ? (
          <span class="text-dim">
            <Icon name="tree" size="size-3.5" />
          </span>
        )
        : ""}
      {mark === "exclude" ? "" : <Count value={props.count} />}
    </div>
  );
}

/// Name colour and weight for a keyword's mark and level.
function keywordText(mark: KeywordMark, level: KeywordLevel | undefined, count: number): string {
  if (mark === "exclude") return "text-danger line-through";
  if (mark === "include" || mark === "any") return "font-medium text-text";
  if (level === "related") return "font-medium text-text";
  if (level === "dim") return "text-dim";
  return count === 0 ? "text-muted" : "text-text";
}

/// A plain phone list row for things that are not tags (keywords, collections): no `⋯`. A keyword
/// row takes the same marks as the desktop one; long-press opens 加入 / 排除 / 拿掉.
export function PhonePlainRow(
  props: {
    icon: "tag" | "folder";
    name: string;
    count: number;
    mark?: KeywordMark;
    level?: KeywordLevel;
    state?: "default" | "pressed";
  },
): Markup {
  const mark = props.mark ?? "none";
  const fill = props.state === "pressed" ? "bg-hover" : mark === "include" ? "bg-selected" : "bg-canvas";
  return (
    <div class={`flex min-h-11 items-center gap-3 border-b border-border py-2.5 pl-4 pr-4 text-phone-body ${fill}`}>
      <span
        class={mark === "exclude"
          ? "flex size-5 items-center justify-center text-danger"
          : props.level === "related" && mark === "none"
          ? "text-accent"
          : "text-muted"}
      >
        {mark === "exclude" ? "−" : <Icon name={props.icon} size="size-5" />}
      </span>
      <span class={`min-w-0 flex-1 truncate ${keywordText(mark, props.level, props.count)}`}>{props.name}</span>
      {mark === "exclude" ? "" : <Count value={props.count} size="phone" />}
    </div>
  );
}
