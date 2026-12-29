import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon, type IconName } from "./icon.tsx";

export type ButtonTone = "primary" | "secondary" | "danger" | "ghost";
export type ControlState = "default" | "hover" | "pressed" | "focus" | "disabled";
export const BUTTON_TONES = ["primary", "secondary", "danger", "ghost"] as const satisfies readonly ButtonTone[];
export const CONTROL_STATES = [
  "default",
  "hover",
  "pressed",
  "focus",
  "disabled",
] as const satisfies readonly ControlState[];

/// A 32px push button (desktop). `size="phone"` is the 44px touch target.
/// One shape; tone and state change only colour and fill.
export function Button(
  props: { label?: string; icon?: IconName; tone: ButtonTone; state?: ControlState; size?: "desktop" | "phone" },
): Markup {
  const state = props.state ?? "default";
  const shape = props.size === "phone" ? "h-11 px-4 text-phone-body gap-2" : "h-8 px-3 text-body gap-1.5";
  const ring = state === "focus" ? "ring-2 ring-focus ring-offset-1" : "";
  return (
    <span
      class={`inline-flex shrink-0 items-center justify-center rounded-control border font-medium ${shape} ${
        fill(props.tone, state)
      } ${ring}`}
    >
      {props.icon ? <Icon name={props.icon} /> : ""}
      {props.label ?? ""}
    </span>
  );
}

function fill(tone: ButtonTone, state: ControlState): string {
  if (state === "disabled") return "border-border bg-pane text-dim";
  const active = state === "hover" || state === "pressed";
  switch (tone) {
    case "primary":
      return `border-accent-fill bg-accent-fill text-accent-ink ${state === "pressed" ? "opacity-80" : ""}`;
    case "secondary":
      return active ? "border-frame bg-hover text-text" : "border-border bg-canvas text-text";
    case "danger":
      return active ? "border-danger-fill bg-danger-fill text-accent-ink" : "border-danger bg-canvas text-danger";
    case "ghost":
      return active ? "border-transparent bg-hover text-text" : "border-transparent bg-transparent text-muted";
  }
}

export const SORTS = ["最新優先", "最舊優先", "標題"] as const;
export type Sort = typeof SORTS[number];

/// Opens the sort menu (D79). With `label` it names the order in use; without, any order but the
/// default is in the accent colour.
export function SortButton(
  props: { sort?: Sort; label?: boolean; state?: ControlState; size?: "desktop" | "phone" },
): Markup {
  const sort = props.sort ?? SORTS[0];
  const state = props.state ?? "default";
  const phone = props.size === "phone";
  const shape = phone ? "size-11 justify-center" : props.label ? "h-7 gap-1 px-2" : "size-7 justify-center";
  const fill = state === "hover" || state === "pressed" ? "bg-hover" : "";
  const ring = state === "focus" ? "ring-2 ring-focus" : "";
  const color = state === "disabled"
    ? "text-dim"
    : phone || (!props.label && sort !== SORTS[0])
    ? "text-accent"
    : "text-muted";
  return (
    <span
      class={`inline-flex shrink-0 items-center rounded-control text-caption ${shape} ${color} ${fill} ${ring}`}
      title={`排序：${sort}`}
    >
      <Icon name="sort" size={phone ? "size-5" : "size-4"} />
      {props.label ? sort : ""}
    </span>
  );
}

/// A segmented switch: one option active. The phone search result switch (清單 / 樹) and the tree's
/// 只列這層 / 含子 tag switch (view.subtree-mode) share it.
export function Segmented(props: { options: string[]; active: number; size?: "desktop" | "phone" }): Markup {
  const phone = props.size === "phone";
  return (
    <div
      class={`flex shrink-0 rounded-control bg-hover p-0.5 font-medium ${
        phone ? "text-phone-caption" : "text-caption"
      }`}
    >
      {props.options.map((option, index) => (
        <span
          class={`flex-1 whitespace-nowrap rounded-control text-center ${phone ? "px-2.5 py-1" : "px-2 py-0.5"} ${
            index === props.active ? "bg-canvas text-text shadow-frame" : "text-muted"
          }`}
        >
          {option}
        </span>
      ))}
    </div>
  );
}
