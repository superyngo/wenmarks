// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";
import { Count, TagChip } from "./tag.tsx";

export type MenuItem =
  | {
    label: string;
    shortcut?: string;
    tone?: "default" | "danger";
    state?: "default" | "hover" | "disabled";
    checked?: boolean;
  }
  | "separator";

/// A popup menu (desktop context menu and the phone `⋯` menu share it; `size` sets the row height).
/// In a menu that picks one of several, every item sets `checked` and the chosen one has the mark.
export function Menu(props: { items: MenuItem[]; width?: string; size?: "desktop" | "phone"; title?: string }): Markup {
  const phone = props.size === "phone";
  return (
    <div
      class={`flex flex-col overflow-hidden rounded-panel border border-border bg-canvas py-1 shadow-menu ${
        props.width ?? "w-56"
      }`}
    >
      {props.title
        ? (
          <span class={`truncate px-3 pb-1 pt-1.5 text-muted ${phone ? "text-phone-caption" : "text-caption"}`}>
            {props.title}
          </span>
        )
        : ""}
      {props.items.map((item) => item === "separator" ? <span class="my-1 h-px bg-border" /> : menuRow(item, phone))}
    </div>
  );
}

function menuRow(item: Exclude<MenuItem, "separator">, phone: boolean): Markup {
  const state = item.state ?? "default";
  const color = state === "disabled" ? "text-dim" : item.tone === "danger" ? "text-danger" : "text-text";
  return (
    <span
      class={`mx-1 flex items-center justify-between gap-6 rounded-control px-2 ${
        phone ? "h-11 text-phone-body" : "h-7 text-body"
      } ${color} ${state === "hover" ? "bg-hover" : ""}`}
    >
      <span class="min-w-0 truncate">{item.label}</span>
      {item.checked
        ? (
          <span class="text-accent">
            <Icon name="check" size={phone ? "size-5" : "size-4"} />
          </span>
        )
        : ""}
      {item.shortcut ? <span class="shrink-0 text-caption text-dim">{item.shortcut}</span> : ""}
    </span>
  );
}

export type PickerOption = { path: string; count?: number; create?: boolean; highlighted?: boolean };

/// The tag picker: one input for the current selection, completion below. The last row
/// creates the typed path inline when it does not exist yet (spec §8.3). On the phone it fills
/// a sheet, so it drops its own card and uses 44px rows.
export function TagPicker(
  props: {
    selected: string[];
    typed: string;
    options: PickerOption[];
    target: string;
    width?: string;
    size?: "desktop" | "phone";
  },
): Markup {
  const phone = props.size === "phone";
  return (
    <div
      class={`flex flex-col overflow-hidden ${
        phone ? "" : "rounded-panel border border-border bg-canvas shadow-menu"
      } ${props.width ?? (phone ? "w-full" : "w-96")}`}
    >
      <span class={phone ? "text-phone-caption text-muted" : "px-3 pt-2.5 text-caption text-muted"}>
        {props.target}
      </span>
      <div
        class={`flex flex-wrap items-center gap-1 border border-focus px-2 py-1 ring-2 ring-accent-soft ${
          phone ? "my-2 min-h-11 rounded-panel" : "m-2 min-h-8 rounded-control"
        }`}
      >
        {props.selected.map((path) => <TagChip path={path} state="removable" size={props.size} />)}
        <span class={`text-text ${phone ? "text-phone-body" : "text-body"}`}>{props.typed}</span>
        <span class="h-4 w-px bg-text" />
      </div>
      <div class="flex flex-col border-t border-border py-1">
        {props.options.map((option) => (
          <span
            class={`flex items-center gap-2 rounded-control px-2 ${
              phone ? "h-11 text-phone-body" : "mx-1 h-8 text-body"
            } ${option.highlighted ? "bg-selected" : ""}`}
          >
            <span class={option.create ? "text-accent" : "text-muted"}>
              <Icon name={option.create ? "plus" : "tag"} size={phone ? "size-5" : "size-3.5"} />
            </span>
            <span class={`flex-1 truncate ${option.create ? "text-accent" : "text-text"}`}>
              {option.create ? `建立「${option.path}」` : option.path}
            </span>
            {option.count === undefined ? "" : <Count value={option.count} size={props.size} />}
          </span>
        ))}
      </div>
    </div>
  );
}
