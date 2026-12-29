import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";
import { TagChip } from "./tag.tsx";

export type FieldState = "empty" | "focus" | "filled" | "error" | "disabled";
export const FIELD_STATES = ["empty", "focus", "filled", "error", "disabled"] as const satisfies readonly FieldState[];

function frame(state: FieldState): string {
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

/// The query bar (taganize-design grammar). Exclusions are tinted so `-x` reads differently.
export function QueryField(
  props: { state: FieldState; query?: string; width?: string; size?: "desktop" | "phone"; message?: string },
): Markup {
  const height = props.size === "phone" ? "h-10 text-phone-body rounded-panel" : "h-8 text-body rounded-control";
  const text = props.query ?? "";
  return (
    <div class={`flex flex-col gap-1 ${props.width ?? "w-80"}`}>
      <div class={`flex items-center gap-2 border px-2.5 ${height} ${frame(props.state)}`}>
        <span class="text-muted">
          <Icon name="search" size={props.size === "phone" ? "size-5" : "size-4"} />
        </span>
        {text === ""
          ? <span class="flex-1 truncate text-dim">搜尋 tag 或關鍵字</span>
          : <span class="flex-1 truncate">{queryTerms(text)}</span>}
        {props.state === "focus" ? <span class="h-4 w-px bg-text" /> : ""}
        {text === "" ? "" : (
          <span class="text-muted" title="清除查詢">
            <Icon name="close" size={props.size === "phone" ? "size-5" : "size-4"} />
          </span>
        )}
      </div>
      {props.message ? <span class="text-caption text-danger">{props.message}</span> : ""}
    </div>
  );
}

function queryTerms(query: string): Markup[] {
  return query.split(" ").map((term, index) => (
    <>
      {index > 0 ? " " : ""}
      <span class={term.startsWith("-") ? "text-danger" : term.startsWith("+") ? "text-ok" : "text-text"}>{term}</span>
    </>
  ));
}

/// A labelled single-line field (edit and add forms, settings). Phone fields use 17px text,
/// so iOS Safari does not zoom in on focus.
export function TextField(
  props: {
    label: string;
    value?: string;
    placeholder?: string;
    state: FieldState;
    masked?: boolean;
    select?: boolean;
    message?: string;
    width?: string;
    size?: "desktop" | "phone";
  },
): Markup {
  const shown = props.masked && props.value ? "•".repeat(24) : props.value;
  const phone = props.size === "phone";
  return (
    <label class={`flex flex-col gap-1 ${props.width ?? "w-80"}`}>
      <span class={`font-medium text-muted ${phone ? "text-phone-caption" : "text-caption"}`}>{props.label}</span>
      <span
        class={`flex items-center border px-2.5 ${
          phone ? "h-11 rounded-panel text-phone-body" : "h-8 rounded-control text-body"
        } ${frame(props.state)}`}
      >
        {shown
          ? <span class={`flex-1 truncate ${props.state === "disabled" ? "text-dim" : "text-text"}`}>{shown}</span>
          : <span class="flex-1 truncate text-dim">{props.placeholder ?? ""}</span>}
        {props.state === "focus" ? <span class="h-4 w-px bg-text" /> : ""}
        {props.select
          ? (
            <span class="text-muted">
              <Icon name="chevronDown" size="size-3.5" />
            </span>
          )
          : ""}
      </span>
      {props.message
        ? (
          <span
            class={`${phone ? "text-phone-caption" : "text-caption"} ${
              props.state === "error" ? "text-danger" : "text-muted"
            }`}
          >
            {props.message}
          </span>
        )
        : ""}
    </label>
  );
}

/// The tags of one bookmark in a form: removable chips and an add link that opens the picker.
/// `readOnly` (offline) shows plain chips and no add link.
export function TagsField(props: { tags: string[]; size?: "desktop" | "phone"; readOnly?: boolean }): Markup {
  const caption = props.size === "phone" ? "text-phone-caption" : "text-caption";
  return (
    <div class="flex flex-col gap-1">
      <span class={`${caption} font-medium text-muted`}>tag</span>
      <div class="flex flex-wrap items-center gap-1">
        {props.tags.map((tag) => (
          <TagChip path={tag} state={props.readOnly ? "default" : "removable"} size={props.size} />
        ))}
        {props.readOnly ? "" : <span class={`${caption} text-accent`}>＋ 加 tag</span>}
      </div>
      {props.tags.length === 0 ? <span class={`${caption} text-muted`}>沒有 tag 就進收件匣。</span> : ""}
    </div>
  );
}
