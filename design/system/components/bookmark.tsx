// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";
import { Count, TagChip } from "./tag.tsx";
import { rowFill, type RowState } from "./tree.tsx";
import type { Bookmark } from "../sample.ts";

export type BookmarkRowState = Exclude<RowState, "dropMove" | "dropCopy"> | "checked";
export const BOOKMARK_ROW_STATES = [
  "default",
  "hover",
  "selected",
  "focus",
  "checked",
] as const satisfies readonly BookmarkRowState[];

/// One desktop bookmark row, 52px: title over domain, tags on the right, date.
/// `checkbox` shows the multi-select box (Inbox triage); `checked` fills it.
/// `under` marks an indirect entry in subtree mode: dimmed, with its path below the viewed tag.
export function BookmarkRow(
  props: { bookmark: Bookmark; state?: BookmarkRowState; checkbox?: boolean; under?: string },
): Markup {
  const { bookmark } = props;
  const state = props.state ?? "default";
  const fill = state === "checked" ? rowFill("selected") : rowFill(state);
  return (
    <div class={`flex h-13 items-center gap-3 border-b border-border px-3 ${fill}`}>
      {props.checkbox ? <Checkbox checked={state === "checked"} /> : ""}
      <span class="flex size-6 items-center justify-center rounded-chip bg-pane text-muted">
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
          ? <span class="text-caption text-dim">（未分類）</span>
          : bookmark.tags.map((tag) => <TagChip path={tag} />)}
      </div>
      <span class="w-10 shrink-0 text-right text-caption text-muted tabular-nums">{bookmark.date}</span>
    </div>
  );
}

/// One phone bookmark row: title (tapping it opens the URL), domain and date, tags, and `⋯`.
/// Long-press outside the title opens the same menu as `⋯` (§8.8).
export function PhoneBookmarkRow(
  props: { bookmark: Bookmark; state?: "default" | "pressed" | "checked"; checkbox?: boolean; under?: string },
): Markup {
  const { bookmark } = props;
  const fill = props.state === "pressed" ? "bg-hover" : props.state === "checked" ? "bg-selected" : "bg-canvas";
  return (
    <div class={`flex gap-3 border-b border-border py-3 pl-4 pr-2 ${fill}`}>
      {props.checkbox
        ? (
          <span class="pt-0.5">
            <Checkbox checked={props.state === "checked"} size="phone" />
          </span>
        )
        : ""}
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <span class={`line-clamp-2 text-phone-body ${props.under ? "text-muted" : "text-text"}`}>
          {bookmark.title}
        </span>
        <span class="truncate text-phone-caption text-muted">
          {props.under ? <span class="text-dim">↳ {props.under} ·</span> : ""} {bookmark.domain} · {bookmark.date}
        </span>
        {bookmark.tags.length > 0
          ? (
            <div class="flex flex-wrap gap-1 pt-0.5">
              {bookmark.tags.map((tag) => <TagChip path={tag} size="phone" />)}
            </div>
          )
          : ""}
      </div>
      <span class="flex size-11 shrink-0 items-center justify-center text-muted">
        <Icon name="more" size="size-5" />
      </span>
    </div>
  );
}

export function Checkbox(props: { checked: boolean; size?: "desktop" | "phone" }): Markup {
  const size = props.size === "phone" ? "size-5.5 rounded-full" : "size-4 rounded-chip";
  return (
    <span
      class={`flex shrink-0 items-center justify-center border ${size} ${
        props.checked ? "border-accent-fill bg-accent-fill text-accent-ink" : "border-frame bg-canvas"
      }`}
    >
      {props.checked ? <Icon name="check" size="size-3" /> : ""}
    </span>
  );
}

/// A child tag listed above the bookmarks under 只列這層 (D42), as tall as a bookmark row: folder
/// icon, name, count, chevron. Open on Enter or double-click; a drop target like a tree row.
export function FolderRow(props: { name: string; count: number; state?: RowState }): Markup {
  const state = props.state ?? "default";
  return (
    <div class={`flex h-13 items-center gap-3 border-b border-border px-3 ${rowFill(state)}`}>
      <span class="flex size-6 shrink-0 items-center justify-center rounded-chip bg-pane text-muted">
        <Icon name="folder" size="size-3.5" />
      </span>
      <span class={`min-w-0 flex-1 truncate text-body ${props.count === 0 ? "text-muted" : "text-text"}`}>
        {props.name}
      </span>
      <Count value={props.count} />
      <span class="text-dim">
        <Icon name="chevronRight" size="size-3.5" />
      </span>
    </div>
  );
}
