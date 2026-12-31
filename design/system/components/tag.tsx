import type { Markup } from "@design/jsx/jsx-runtime";
import { Icon } from "./icon.tsx";
import { placed, segments } from "../sample.ts";

export type ChipState = "default" | "hover" | "selected" | "removable";
export const CHIP_STATES = ["default", "hover", "selected", "removable"] as const satisfies readonly ChipState[];

/// A tag. A path tag shows its leading `/` and every segment, a plain tag its one name (D146).
export function TagChip(props: { path: string; state?: ChipState; size?: "desktop" | "phone" }): Markup {
  const state = props.state ?? "default";
  const size = props.size === "phone" ? "h-7 px-2 text-phone-caption" : "h-5 px-1.5 text-caption";
  return (
    <span class={`inline-flex shrink-0 items-center gap-0.5 rounded-chip ${size} ${fill(state)}`}>
      {segments(props.path).map((segment, index) => (
        <>
          {index > 0 || placed(props.path)
            ? <span class={state === "selected" ? "opacity-70" : "text-dim"}>/</span>
            : ""}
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
