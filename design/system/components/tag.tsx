import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";

export type ChipState = "default" | "hover" | "selected" | "removable";
export const CHIP_STATES = ["default", "hover", "selected", "removable"] as const satisfies readonly ChipState[];

/// A path tag. Segments are separated by a dimmed `/`; the full path is always shown.
export function TagChip(props: { path: string; state?: ChipState; size?: "desktop" | "phone" }): Markup {
  const state = props.state ?? "default";
  const size = props.size === "phone" ? "h-7 px-2 text-phone-caption" : "h-5 px-1.5 text-caption";
  const segments = props.path.split("/");
  return (
    <span class={`inline-flex shrink-0 items-center gap-0.5 rounded-chip ${size} ${fill(state)}`}>
      {segments.map((segment, index) => (
        <>
          {index > 0 ? <span class={state === "selected" ? "opacity-70" : "text-dim"}>/</span> : ""}
          <span>{segment}</span>
        </>
      ))}
      {state === "removable" ? <Icon name="close" size="size-3" /> : ""}
    </span>
  );
}

function fill(state: ChipState): string {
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
export function Count(props: { value: number; size?: "desktop" | "phone" }): Markup {
  const size = props.size === "phone" ? "text-phone-body" : "text-caption";
  return (
    <span class={`shrink-0 tabular-nums ${size} ${props.value === 0 ? "text-dim" : "text-muted"}`}>
      {props.value.toLocaleString("en-US")}
    </span>
  );
}
