// The design components the screens use (M2.1 and M3.0 handoffs), class lists copied from
// design/system/components/ (tag, button, chrome, tree, bookmark, status, dialog, field, menu). Static
// hover states became `hover:` variants; clickable parts carry `data-act` for main.ts. Change the
// design page first, then this file.
import type { Child, Markup } from "@app/jsx/jsx-runtime";
import { Icon, type IconName } from "./icon.tsx";
import type { Chip, Mark, Tone } from "../types.ts";
import { num, S } from "../strings.ts";
import type { Sort } from "../sort.ts";

export type RowState = "default" | "hover" | "selected" | "focus" | "dropMove" | "dropCopy";
export type BookmarkRowState = Exclude<RowState, "dropMove" | "dropCopy"> | "checked";
export type ChipState = "default" | "hover" | "selected" | "removable";
export type ButtonTone = "primary" | "secondary" | "danger" | "ghost";
export type ControlState = "default" | "hover" | "pressed" | "focus" | "disabled";
export type FieldState = "empty" | "focus" | "filled" | "error" | "disabled";
export type NavState = "default" | "active";

/// Clickable things name an action and an argument; main.ts maps them to intents.
type Act = { act?: string; arg?: string };

// tree.tsx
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
export function TreeRow(
  props: { name: string; count: number; depth: number; leaf: boolean; open?: boolean; state?: RowState; title?: string } & Act & {
    toggle?: string;
    draggable?: boolean;
    dropLabel?: string;
    /// `data-drop` of a row that takes drops but is no tag: the root (D134).
    drop?: string;
  },
): Markup {
  const state = props.state ?? "default";
  // 4px plus 16px per level, at every depth (D43).
  const indent = `padding-left:${4 + props.depth * 16}px`;
  const hover = state === "default" ? "hover:bg-hover" : "";
  return (
    <div
      class={`flex h-7 w-full shrink-0 cursor-default items-center gap-1 rounded-control pr-2 text-body ${
        rowFill(state)
      } ${hover}`}
      style={indent}
      data-act={props.act}
      data-arg={props.arg}
      data-drop={props.drop}
      title={props.title}
      draggable={props.draggable ? "true" : undefined}
    >
      <span class="flex size-4 items-center justify-center text-dim" data-act={props.leaf ? undefined : "toggle"} data-arg={props.toggle}>
        {props.leaf ? "" : <Icon name={props.open ? "chevronDown" : "chevronRight"} size="size-3.5" />}
      </span>
      <span class={`min-w-0 flex-1 truncate ${props.count === 0 ? "text-muted" : "text-text"}`}>{props.name}</span>
      {props.dropLabel
        ? <span class={`text-micro ${state === "dropCopy" ? "text-ok" : "text-accent"}`}>{props.dropLabel}</span>
        : ""}
      <Count value={props.count} />
    </div>
  );
}

/// The heading of one level of the desktop keyword list (page 26): the whole row folds and opens it
/// (D133). Its chevron sits where a keyword has its mark.
export function LevelRow(props: { label: string; open: boolean; state?: RowState } & Act): Markup {
  const state = props.state ?? "default";
  return (
    <div
      class={`flex h-7 w-full shrink-0 cursor-default items-center gap-1 rounded-control pl-1 pr-2 text-caption font-medium text-muted ${
        rowFill(state)
      } ${state === "default" ? "hover:bg-hover" : ""}`}
      data-act={props.act}
      data-arg={props.arg}
    >
      <span class="flex size-4 items-center justify-center text-dim">
        <Icon name={props.open ? "chevronDown" : "chevronRight"} size="size-3.5" />
      </span>
      <span class="min-w-0 flex-1 truncate">{props.label}</span>
    </div>
  );
}

/// One desktop keyword row (pages 12, 26). Included keywords are selected, 任一 ones have a dashed
/// outline; excluded ones are struck through with a `−` and show no count, since the result holds none
/// of them. `both`: a plain tag whose name is in the tree too.
export function KeywordRow(
  props: { name: string; count: number; mark: Mark; level: KeywordLevel; state?: RowState; title?: string; both?: boolean } & Act,
): Markup {
  const mark = props.mark;
  const state = props.state ?? (mark === "include" ? "selected" : "default");
  return (
    <div
      class={`flex h-7 w-full shrink-0 cursor-default items-center gap-1 rounded-control pl-1 pr-2 text-body ${rowFill(state)} ${
        state === "default" ? "hover:bg-hover" : ""
      } ${mark === "any" ? "outline-1 -outline-offset-1 outline-dashed outline-accent" : ""}`}
      data-act={props.act}
      data-arg={props.arg}
      title={mark === "none" ? props.title : `${S.groups[mark]}：${props.name}`}
    >
      <span class={`flex size-4 items-center justify-center ${mark === "exclude" ? "text-danger" : "text-accent"}`}>
        {mark === "exclude" ? "−" : mark === "none" && props.level === "related" ? "•" : ""}
      </span>
      <span class={`min-w-0 flex-1 truncate ${keywordText(mark, props.level)}`}>{props.name}</span>
      {props.both ? <span class="text-dim" title={S.alsoInTree}><Icon name="tree" size="size-3.5" /></span> : ""}
      {mark === "exclude" ? "" : <Count value={props.count} />}
    </div>
  );
}

/// A keyword's level against the query (the core's `KeywordLevel`, spec §8.2).
export type KeywordLevel = "include" | "exclude" | "related" | "normal" | "dim";

/// Name colour and weight for a keyword's mark and level (design tree.tsx `keywordText`).
export function keywordText(mark: Mark, level: KeywordLevel): string {
  if (mark === "exclude") return "text-danger line-through";
  if (mark === "include" || level === "related" || level === "include") return "font-medium text-text";
  if (level === "dim") return "text-dim";
  return "text-text";
}

// filter.tsx
export type Group = Exclude<Mark, "none">;

/// Each group has a look of its own, told apart by shape as well as colour (page 12).
export const GROUP_LOOK: Record<Group, string> = {
  include: "border-transparent bg-accent-soft text-text hover:border-accent",
  any: "border-dashed border-accent bg-canvas text-text hover:bg-hover",
  exclude: "border-transparent bg-danger-soft text-danger hover:border-danger",
};

/// A picked keyword in the search bar (D134): its left part opens the menu of the groups, × takes it
/// out. A term the groups cannot say has only the ×. The group is not written on the chip; the tooltip
/// and the accessible name say it.
export function KeywordChip(props: { chip: Chip }): Markup {
  const { name, mark, plain } = props.chip;
  const group = mark as Group;
  const label = `${S.groups[group]}：${name}`;
  const text = <span class={`max-w-40 truncate ${mark === "exclude" ? "line-through" : ""}`}>{name}</span>;
  const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus";
  return (
    <span
      class={`inline-flex h-6 shrink-0 items-center overflow-hidden rounded-chip border text-caption ${GROUP_LOOK[group]}`}
      title={label}
      data-chip={name}
    >
      {plain
        ? (
          <button
            type="button"
            class={`flex h-full items-center gap-1 rounded-chip px-1 ${focus}`}
            data-act="chip_menu"
            data-arg={name}
            aria-label={label}
            aria-haspopup="menu"
          >
            <Icon name="chevronDown" size="size-3" />
            {text}
          </button>
        )
        : <span class="flex h-full items-center pl-1.5">{text}</span>}
      <button
        type="button"
        class={`flex h-full items-center rounded-chip px-1 ${focus}`}
        data-act={plain ? "chip_drop" : "term_drop"}
        data-arg={name}
        aria-label={S.dropChip(name)}
      >
        <Icon name="close" size="size-3" />
      </button>
    </span>
  );
}

/// The keywords that match what is typed (page 12); a click makes a chip.
export function Suggestions(props: { rows: { path: string; count: number }[]; at: number | null }): Markup {
  return (
    <div class="absolute left-0 top-full z-20 mt-1 flex w-80 flex-col rounded-panel border border-border bg-canvas py-1 shadow-menu" role="listbox">
      <span class="px-3 pb-1 pt-1.5 text-caption text-muted">{S.keywords}</span>
      {props.rows.map((row, index) => (
        <span
          class={`mx-1 flex h-7 cursor-default items-center gap-2 rounded-control px-2 text-body ${
            index === props.at ? "bg-selected" : "hover:bg-hover"
          }`}
          role="option"
          aria-selected={String(index === props.at)}
          data-act="suggest"
          data-arg={row.path}
        >
          <span class="text-muted">
            <Icon name="tag" size="size-3.5" />
          </span>
          <span class="min-w-0 flex-1 truncate">{row.path}</span>
          <Count value={row.count} />
        </span>
      ))}
    </div>
  );
}

/// The line over the list while a filter is on and more bookmarks match below than 只列這層 lists.
export function BelowLine(props: { count: number }): Markup {
  return (
    <div class="flex h-9 shrink-0 items-center gap-3 border-b border-border px-3 text-caption text-muted">
      <span>{S.below(props.count)}</span>
      <button type="button" class="font-medium text-accent hover:underline" data-act="subtree" data-arg="on">{S.listAll}</button>
    </div>
  );
}

// tag.tsx
/// A stored tag's segments for display: split on unescaped `/`, then each escape dropped (the
/// core's `split_esc` + `unescape`), so `/m/I\/O` shows as `/ m / I/O`.
export function tagSegments(path: string): string[] {
  const parts = [""];
  for (let i = placed(path) ? 1 : 0; i < path.length; i++) {
    const c = path[i];
    if (c === "\\" && i + 1 < path.length) parts[parts.length - 1] += path[++i];
    else if (c === "/") parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts;
}

/// Whether a tag is a path tag, with a place in the tree (D146).
export function placed(path: string): boolean {
  return path.startsWith("/");
}

/// The names of a tag with their slashes, the leading one too, by which a path tag is told apart.
export function TagName(props: { path: string; slash: string }): Markup {
  return (
    <>
      {tagSegments(props.path).map((segment, index) => (
        <>
          {index > 0 || placed(props.path) ? <span class={props.slash}>/</span> : ""}
          <span>{segment}</span>
        </>
      ))}
    </>
  );
}

/// The escaped parent of an escaped path, or `null` at the top level and for a plain tag.
export function parentPath(path: string): string | null {
  let cut = -1;
  for (let i = 0; i < path.length; i++) {
    if (path[i] === "\\") i++;
    else if (path[i] === "/") cut = i;
  }
  return cut <= 0 ? null : path.slice(0, cut);
}

/// A tag. A removable chip's `×` carries the chip's action (`act`, `arg`).
/// `open` is the act of a removable chip's text (D50); the × keeps `act`.
export function TagChip(props: { path: string; state?: ChipState; open?: string } & Act): Markup {
  const state = props.state ?? "default";
  return (
    <span
      class={`inline-flex max-w-full shrink-0 items-center gap-0.5 rounded-chip h-5 px-1.5 text-caption ${chipFill(state)} ${
        state !== "removable" && props.act !== undefined ? "cursor-pointer hover:underline" : ""
      }`}
      data-act={state === "removable" ? undefined : props.act}
      data-arg={state === "removable" ? undefined : props.arg}
    >
      <span
        class={`min-w-0 truncate ${props.open !== undefined ? "cursor-pointer hover:underline" : ""}`}
        title={props.path}
        data-act={props.open}
        data-arg={props.open === undefined ? undefined : props.path}
      >
        <TagName path={props.path} slash={`px-0.5 ${state === "selected" ? "opacity-70" : "text-dim"}`} />
      </span>
      {state === "removable"
        ? (
          <button type="button" class="flex items-center hover:text-text" data-act={props.act} data-arg={props.arg}>
            <Icon name="close" size="size-3" />
          </button>
        )
        : ""}
    </span>
  );
}

function chipFill(state: ChipState): string {
  switch (state) {
    case "default":
    case "removable":
      return "bg-accent-soft text-accent-on-soft";
    case "hover":
      return "bg-selected text-accent-on-soft";
    case "selected":
      return "bg-accent-fill text-accent-ink";
  }
}

/// A distinct count, right-aligned in its row. Zero is dimmed, never hidden.
export function Count(props: { value: number }): Markup {
  return (
    <span class={`shrink-0 tabular-nums text-caption ${props.value === 0 ? "text-dim" : "text-muted"}`}>
      {num(props.value)}
    </span>
  );
}

// button.tsx
/// A 32px push button. One shape; tone and state change only colour and fill.
export function Button(
  props: { label?: string; icon?: IconName; tone: ButtonTone; state?: ControlState; autofocus?: boolean } & Act,
): Markup {
  const state = props.state ?? "default";
  return (
    <button
      type="button"
      class={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-control border px-3 text-body font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 ${
        buttonFill(props.tone, state)
      }`}
      disabled={state === "disabled"}
      data-act={props.act}
      data-arg={props.arg}
      autofocus={props.autofocus}
    >
      {props.icon ? <Icon name={props.icon} /> : ""}
      {props.label ?? ""}
    </button>
  );
}

function buttonFill(tone: ButtonTone, state: ControlState): string {
  if (state === "disabled") return "border-border bg-pane text-dim";
  switch (tone) {
    case "primary":
      return "border-accent-fill bg-accent-fill text-accent-ink active:opacity-80";
    case "secondary":
      return "border-border bg-canvas text-text hover:border-frame hover:bg-hover";
    case "danger":
      return "border-danger bg-canvas text-danger hover:border-danger-fill hover:bg-danger-fill hover:text-accent-ink";
    case "ghost":
      return "border-transparent bg-transparent text-muted hover:bg-hover hover:text-text";
  }
}

// chrome.tsx
/// A sidebar destination: icon, label, optional count.
export function NavItem(props: { icon: IconName; label: string; count?: number; state?: NavState } & Act): Markup {
  const active = props.state === "active";
  return (
    <div
      class={`flex h-7 shrink-0 cursor-default items-center gap-2 rounded-control px-2 text-body ${
        active ? "bg-selected font-medium text-accent-on-soft" : "text-text hover:bg-hover"
      }`}
      aria-current={active ? "page" : undefined}
      data-act={props.act}
      data-arg={props.arg}
    >
      <Icon name={props.icon} />
      <span class="flex-1">{props.label}</span>
      {props.count === undefined ? "" : <Count value={props.count} />}
    </div>
  );
}

/// A segmented switch, one option active (button.tsx): the tree's 只列這層 / 含子 tag switch
/// (view.subtree-mode). Each option is a button carrying `act` and its own key.
/// Opens the sort menu (page 29). With `label` it names the order in use; without, any order but
/// the default is in the accent colour. On the phone (page 37) it is a 44px icon, disabled when there
/// is nothing to sort.
export function SortButton(props: { sort: Sort; label?: boolean; phone?: boolean; disabled?: boolean }): Markup {
  const shape = props.phone ? "size-11 justify-center" : props.label ? "h-7 gap-1 px-2" : "size-7 justify-center";
  const color = props.disabled ? "text-dim" : props.phone || (!props.label && props.sort !== "newest") ? "text-accent" : "text-muted";
  const name = S.sortBy(S.sorts[props.sort]);
  return (
    <button
      type="button"
      class={`inline-flex shrink-0 items-center whitespace-nowrap rounded-control text-caption enabled:hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${shape} ${color}`}
      data-act="sort"
      disabled={props.disabled}
      title={name}
      aria-label={name}
      aria-haspopup="menu"
    >
      <Icon name="sort" size={props.phone ? "size-5" : "size-4"} />
      {props.label ? S.sorts[props.sort] : ""}
    </button>
  );
}

export function Segmented(props: { options: { key: string; label: string }[]; active: string; act: string }): Markup {
  return (
    <div class="grid shrink-0 auto-cols-fr grid-flow-col rounded-control bg-hover p-0.5 text-caption font-medium">
      {props.options.map((o) => (
        <button
          type="button"
          class={`whitespace-nowrap rounded-control px-2 py-0.5 text-center ${
            o.key === props.active ? "bg-canvas text-text shadow-frame" : "text-muted hover:text-text"
          }`}
          aria-pressed={o.key === props.active ? "true" : "false"}
          data-act={props.act}
          data-arg={o.key}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/// The key-hint footer (wens-dev-principles ui.global-keys). Content changes with the focused pane.
export function KeyHints(props: { hints: readonly (readonly [string, string])[] }): Markup {
  return (
    <>
      {props.hints.map(([key, label]) => (
        <span class="flex items-center gap-1.5">
          <kbd class="rounded-chip border border-border bg-canvas px-1 font-mono text-micro text-text">{key}</kbd>
          {label}
        </span>
      ))}
    </>
  );
}

// bookmark.tsx
export type RowBookmark = { title: string; domain: string; tags: string[]; date: string };

/// One desktop bookmark row, 52px: title over domain, tags on the right, date.
/// `checkbox` shows the multi-select box (Inbox triage); `checked` fills it. The cursor row keeps
/// its `focus` or `selected` state; a checked row is filled like `selected`. `under` marks an
/// indirect entry in subtree mode: dimmed, with its path below the viewed tag.
export function BookmarkRow(
  props: {
    bookmark: RowBookmark;
    state?: BookmarkRowState;
    checkbox?: boolean;
    checked?: boolean;
    draggable?: boolean;
    under?: string;
    /// The action of a click on a tag chip (D38); chips are inert without it.
    chip?: string;
  } & Act,
): Markup {
  const { bookmark } = props;
  const state = props.state ?? "default";
  const fill = state === "checked" || (state === "default" && props.checked) ? rowFill("selected") : rowFill(state);
  return (
    <div
      class={`flex h-13 cursor-default items-center gap-3 border-b border-border px-3 ${fill} ${
        state === "default" && !props.checked ? "hover:bg-hover" : ""
      }`}
      data-act={props.act}
      data-arg={props.arg}
      draggable={props.draggable ? "true" : undefined}
    >
      {props.checkbox
        ? (
          <span class="flex items-center" data-act="check" data-arg={props.arg}>
            <Checkbox checked={props.checked ?? false} />
          </span>
        )
        : ""}
      <span class="flex size-6 shrink-0 items-center justify-center rounded-chip bg-pane text-muted">
        <Icon name="link" size="size-3.5" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class={`truncate text-body ${props.under ? "text-muted" : "text-text"}`}>{bookmark.title}</span>
        <span class="truncate text-caption text-muted">
          {props.under ? <span class="text-dim">↳ {props.under} ·</span> : ""} {bookmark.domain}
        </span>
      </div>
      <div class="flex min-w-0 max-w-[45%] shrink items-center gap-1 overflow-hidden">
        {bookmark.tags.length === 0
          ? <span class="text-caption text-dim">{S.uncategorized}</span>
          : bookmark.tags.map((tag) => <TagChip path={tag} act={props.chip} arg={tag} />)}
      </div>
      <span class="w-16 shrink-0 text-right text-caption text-muted tabular-nums">{bookmark.date}</span>
    </div>
  );
}

/// A child tag listed above the bookmarks under 只列這層 (D42), as tall as a bookmark row: folder
/// icon, name, count, chevron. `dropLabel` names what a drop here does.
export function FolderRow(
  props: { name: string; count: number; state?: RowState; title?: string; draggable?: boolean; dropLabel?: string } & Act,
): Markup {
  const state = props.state ?? "default";
  return (
    <div
      class={`flex h-13 cursor-default items-center gap-3 border-b border-border px-3 ${rowFill(state)} ${
        state === "default" ? "hover:bg-hover" : ""
      }`}
      data-act={props.act}
      data-arg={props.arg}
      title={props.title}
      draggable={props.draggable ? "true" : undefined}
    >
      <span class="flex size-6 shrink-0 items-center justify-center rounded-chip bg-pane text-muted">
        <Icon name="folder" size="size-3.5" />
      </span>
      <span class={`min-w-0 flex-1 truncate text-body ${props.count === 0 ? "text-muted" : "text-text"}`}>{props.name}</span>
      {props.dropLabel
        ? <span class={`text-micro ${state === "dropCopy" ? "text-ok" : "text-accent"}`}>{props.dropLabel}</span>
        : ""}
      <Count value={props.count} />
      <span class="text-dim">
        <Icon name="chevronRight" size="size-3.5" />
      </span>
    </div>
  );
}

export function Checkbox(props: { checked: boolean }): Markup {
  return (
    <span
      class={`flex size-4 shrink-0 items-center justify-center rounded-chip border ${
        props.checked ? "border-accent-fill bg-accent-fill text-accent-ink" : "border-frame bg-canvas"
      }`}
    >
      {props.checked ? <Icon name="check" size="size-3" /> : ""}
    </span>
  );
}

// status.tsx
const FILL: Record<Tone, string> = { info: "bg-accent-soft", warn: "bg-warn-soft", danger: "bg-danger-soft" };
const INK: Record<Tone, string> = { info: "text-accent", warn: "text-warn", danger: "text-danger" };

/// A full-width strip under the top bar: first-pull progress, a refused token.
export function Banner(
  props: { tone: Tone; icon?: IconName; children: Child; action?: string; dismiss?: string; size?: "phone" } & Act,
): Markup {
  const size = props.size === "phone" ? "py-3 text-phone-caption" : "py-2 text-body";
  return (
    <div class={`flex shrink-0 items-start gap-2.5 border-b border-border px-4 ${size} ${FILL[props.tone]}`}>
      {props.icon
        ? (
          <span class={`pt-0.5 ${INK[props.tone]}`}>
            <Icon name={props.icon} />
          </span>
        )
        : ""}
      <div class="flex min-w-0 flex-1 flex-col gap-1.5 text-text">{props.children}</div>
      {props.action
        ? (
          <button type="button" class="shrink-0 font-medium text-accent hover:underline" data-act={props.act}>
            {props.action}
          </button>
        )
        : ""}
      {props.dismiss
        ? (
          <button type="button" class="shrink-0 pt-0.5 text-muted" aria-label={S.close} data-act={props.dismiss}>
            <Icon name="close" />
          </button>
        )
        : ""}
    </div>
  );
}

/// A thin progress bar; `percent` sets the fill.
export function Meter(props: { percent: number }): Markup {
  return (
    <span class="block h-1.5 overflow-hidden rounded-full bg-hover">
      <span class="block h-full rounded-full bg-accent" style={`width:${Math.max(0, Math.min(100, props.percent))}%`} />
    </span>
  );
}

/// What a list shows when it has nothing: why it is empty, what to do next, an optional action.
export function EmptyState(
  props: { icon: IconName; title: string; children: Child; action?: Child; size?: "phone" },
): Markup {
  const phone = props.size === "phone";
  return (
    <div class="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-10 text-center">
      <span class="text-dim">
        <Icon name={props.icon} size="size-10" />
      </span>
      <span class={`font-semibold ${phone ? "text-phone-title" : "text-title"}`}>{props.title}</span>
      <span class={`max-w-80 text-muted ${phone ? "text-phone-caption" : "text-caption"}`}>{props.children}</span>
      {props.action ? <span class="pt-2">{props.action}</span> : ""}
    </div>
  );
}

// dialog.tsx
/// A modal dialog over the scrim. Destructive dialogs put the safe action on the keyboard default
/// (wens-dev-principles ui.confirm-destructive). An `unasked` one takes the focus itself, so a key
/// typed as it opens presses nothing (D89).
export function Dialog(
  props: { title: string; children: Child; actions: Child; wide?: boolean; dialogKey?: string; unasked?: boolean },
): Markup {
  return (
    <div
      class="absolute inset-0 z-20 flex items-center justify-center bg-scrim outline-none"
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      tabindex={props.unasked ? "-1" : undefined}
      autofocus={props.unasked}
      data-key={props.dialogKey}
    >
      <div class={`flex ${props.wide ? "w-130" : "w-110"} flex-col gap-3 rounded-panel border border-border bg-canvas p-5 shadow-menu`}>
        <span class="text-title font-semibold">{props.title}</span>
        <div class="flex flex-col gap-3 text-body">{props.children}</div>
        <div class="flex justify-end gap-2 pt-1">{props.actions}</div>
      </div>
    </div>
  );
}

/// A short status message at the bottom centre, above the key hints.
export function Toast(props: { children: Child; tone?: Tone }): Markup {
  return (
    <span
      class={`flex items-center gap-3 rounded-panel px-4 py-2 text-body shadow-menu ${
        props.tone === "danger" ? "bg-danger-fill text-accent-ink" : "bg-text text-canvas"
      }`}
    >
      {props.children}
    </span>
  );
}

/// The Raindrop call count and time a confirmation shows before a write runs (spec §7.6).
export function CallNote(props: { children: Child }): Markup {
  return <span class="rounded-control bg-pane px-3 py-2 text-caption text-muted">{props.children}</span>;
}

// field.tsx
export function fieldFrame(state: FieldState): string {
  switch (state) {
    case "empty":
    case "filled":
      return "border-border bg-canvas";
    case "focus":
      return "border-focus bg-canvas ring-2 ring-accent-soft";
    case "error":
      return "border-danger bg-canvas ring-2 ring-danger-soft";
    case "disabled":
      return "border-border bg-pane";
  }
}

/// The frame of a real input, with the focus state as `focus-within:`.
export const INPUT_FRAME =
  "flex h-8 items-center rounded-control border border-border bg-canvas px-2.5 text-body focus-within:border-focus focus-within:ring-2 focus-within:ring-accent-soft";

/// A labelled text field the owner edits (the detail panel, page 22). `data-keep` and `data-for`
/// let a redraw keep what was typed while the field still belongs to the same bookmark.
export function EditField(
  props: { id: string; label: string; value: string; owner: string; placeholder?: string; multiline?: boolean },
): Markup {
  const frame =
    "w-full rounded-control border border-border bg-canvas px-2.5 text-body outline-none placeholder:text-dim focus:border-focus focus:ring-2 focus:ring-accent-soft";
  return (
    <label class="flex w-full flex-col gap-1">
      <span class="text-caption font-medium text-muted">{props.label}</span>
      {props.multiline
        ? (
          <textarea
            id={props.id}
            rows="3"
            class={`${frame} resize-y py-1.5`}
            placeholder={props.placeholder}
            data-keep="true"
            data-for={props.owner}
          >
            {props.value}
          </textarea>
        )
        : (
          <input
            id={props.id}
            type="text"
            autocomplete="off"
            spellcheck="false"
            class={`${frame} h-8`}
            value={props.value}
            placeholder={props.placeholder}
            data-keep="true"
            data-for={props.owner}
          />
        )}
    </label>
  );
}

/// A labelled field that only shows a value (read-only detail, settings).
export function ShownField(props: { label: string; value?: string; placeholder?: string; message?: string }): Markup {
  return (
    <div class="flex w-full flex-col gap-1">
      <span class="text-caption font-medium text-muted">{props.label}</span>
      <span class={`flex h-8 items-center rounded-control border px-2.5 text-body ${fieldFrame("disabled")}`}>
        {props.value
          ? <span class="flex-1 truncate text-dim">{props.value}</span>
          : <span class="flex-1 truncate text-dim">{props.placeholder ?? ""}</span>}
      </span>
      {props.message ? <span class="text-caption text-muted">{props.message}</span> : ""}
    </div>
  );
}

/// The tags of one bookmark: removable chips and an add link that opens the picker. `readOnly`
/// (offline) shows plain chips and no add link.
export function TagsField(
  props: {
    label: string;
    tags: string[];
    empty: string;
    add: string;
    readOnly?: boolean;
    /// The acts of a chip's × and of the add link (the detail panel's by default).
    remove?: string;
    open?: string;
    /// The act of a chip's text (D50); none by default.
    chip?: string;
  },
): Markup {
  return (
    <div class="flex flex-col gap-1">
      <span class="text-caption font-medium text-muted">{props.label}</span>
      <div class="flex flex-wrap items-center gap-1">
        {props.tags.map((tag) => (
          <TagChip
            path={tag}
            state={props.readOnly ? "default" : "removable"}
            act={props.readOnly ? undefined : props.remove ?? "remove_tag"}
            arg={tag}
            open={props.chip}
          />
        ))}
        {props.readOnly
          ? ""
          : (
            <button type="button" class="text-caption text-accent hover:underline" data-act={props.open ?? "open_picker"}>
              {props.add}
            </button>
          )}
      </div>
      {props.tags.length === 0 ? <span class="text-caption text-muted">{props.empty}</span> : ""}
    </div>
  );
}

// 25-desktop-health-settings.tsx
export function SettingsGroup(props: { title: string; children: Child }): Markup {
  return (
    <section class="flex flex-col gap-2 rounded-panel border border-border p-4">
      <span class="text-title font-semibold">{props.title}</span>
      {props.children}
    </section>
  );
}

// menu.tsx
export type MenuItem =
  | { key: string; label: string; shortcut?: string; tone?: "default" | "danger"; disabled?: boolean; checked?: boolean }
  | "separator";

/// A popup menu (the tag menu, page 23). Each row carries `data-act="menu"` and its key.
export function Menu(
  props: { items: MenuItem[]; title?: string; highlighted: string | null; top: number; left: number; width?: string },
): Markup {
  return (
    <div
      id="menu"
      class={`absolute z-20 flex ${props.width ?? "w-56"} flex-col overflow-hidden rounded-panel border border-border bg-canvas py-1 shadow-menu`}
      style={`top:${props.top}px;left:${props.left}px`}
      role="menu"
    >
      {props.title ? <span class="truncate px-3 pb-1 pt-1.5 text-caption text-muted">{props.title}</span> : ""}
      {props.items.map((item) =>
        item === "separator" ? <span class="my-1 h-px bg-border" /> : (
          <span
            class={`mx-1 flex h-7 cursor-default items-center justify-between gap-6 rounded-control px-2 text-body ${
              item.disabled ? "text-dim" : item.tone === "danger" ? "text-danger" : "text-text"
            } ${item.key === props.highlighted && !item.disabled ? "bg-hover" : item.disabled ? "" : "hover:bg-hover"}`}
            role={item.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={item.checked === undefined ? undefined : String(item.checked)}
            data-act={item.disabled ? undefined : "menu"}
            data-arg={item.key}
          >
            <span class="min-w-0 truncate" title={item.label}>{item.label}</span>
            {item.checked ? <span class="text-accent"><Icon name="check" /></span> : ""}
            {item.shortcut ? <span class="shrink-0 text-caption text-dim">{item.shortcut}</span> : ""}
          </span>
        )
      )}
    </div>
  );
}

export type PickerOption = { path: string; count?: number; create?: boolean; top?: boolean };

/// The tag picker's frame (spec §8.3): the target line and one input; `chips` and `options` are
/// regions the host fills, so typing never replaces the input (an input method keeps composing).
export function TagPicker(
  props: { target: string; placeholder: string; top: number; left: number; raised?: boolean },
): Markup {
  return (
    <div
      id="picker"
      class={`absolute ${props.raised ? "z-30" : "z-10"} flex w-96 flex-col overflow-hidden rounded-panel border border-border bg-canvas shadow-menu`}
      style={`top:${props.top}px;left:${props.left}px`}
    >
      <span class="px-3 pt-2.5 text-caption text-muted">{props.target}</span>
      <div class="m-2 flex min-h-8 flex-wrap items-center gap-1 rounded-control border border-focus px-2 py-1 ring-2 ring-accent-soft">
        <span id="picker-chips" class="contents" />
        <input
          id="picker-input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          class="min-w-24 flex-1 bg-transparent text-body outline-none placeholder:text-dim"
          placeholder={props.placeholder}
        />
      </div>
      <div id="picker-options" />
    </div>
  );
}

/// The tags Tab collected, as removable chips.
export function PickerChips(props: { chosen: string[] }): Markup {
  return <>{props.chosen.map((path) => <TagChip path={path} state="removable" act="unchoose" arg={path} />)}</>;
}

/// The completions; the last row creates the typed path inline when it does not exist yet.
export function PickerOptions(
  props: { options: PickerOption[]; highlighted: number; createLabel: (path: string) => string; topLabel: string },
): Markup {
  if (props.options.length === 0) return <>{""}</>;
  return (
    <div class="flex flex-col border-t border-border py-1">
      {props.options.map((option, index) => (
        <span
          class={`mx-1 flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body ${
            index === props.highlighted ? "bg-selected" : "hover:bg-hover"
          }`}
          data-act="pick"
          data-arg={String(index)}
        >
          <span class={option.create ? "text-accent" : "text-muted"}>
            <Icon name={option.create ? "plus" : "tag"} size="size-3.5" />
          </span>
          <span class={`flex-1 truncate ${option.create ? "text-accent" : "text-text"}`}>
            {option.create ? props.createLabel(option.path) : option.top ? props.topLabel : option.path}
          </span>
          {option.count === undefined ? "" : <Count value={option.count} />}
        </span>
      ))}
    </div>
  );
}
