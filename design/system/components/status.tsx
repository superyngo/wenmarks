import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Icon, type IconName } from "./icon.tsx";

export type Tone = "info" | "warn" | "danger";

const FILL: Record<Tone, string> = { info: "bg-accent-soft", warn: "bg-warn-soft", danger: "bg-danger-soft" };
const INK: Record<Tone, string> = { info: "text-accent", warn: "text-warn", danger: "text-danger" };

/// A full-width strip under the top bar (desktop) or the nav bar (phone): first-pull progress,
/// offline, a refused token, the Safari-tab reminder.
export function Banner(
  props: {
    tone: Tone;
    icon?: IconName;
    children: Child;
    action?: string;
    dismiss?: boolean;
    size?: "desktop" | "phone";
  },
): Markup {
  const phone = props.size === "phone";
  return (
    <div
      class={`flex shrink-0 items-start gap-2.5 border-b border-border px-4 ${
        phone ? "py-3 text-phone-caption" : "py-2 text-body"
      } ${FILL[props.tone]}`}
    >
      {props.icon
        ? (
          <span class={`pt-0.5 ${INK[props.tone]}`}>
            <Icon name={props.icon} />
          </span>
        )
        : ""}
      <div class="flex min-w-0 flex-1 flex-col gap-1.5 text-text">{props.children}</div>
      {props.action ? <span class="shrink-0 font-medium text-accent">{props.action}</span> : ""}
      {props.dismiss
        ? (
          <span class="text-muted">
            <Icon name="close" />
          </span>
        )
        : ""}
    </div>
  );
}

/// A thin progress bar. `fill` is a Tailwind width fraction, such as `w-1/3`.
export function Meter(props: { fill: string }): Markup {
  return (
    <span class="block h-1.5 overflow-hidden rounded-full bg-hover">
      <span class={`block h-full rounded-full bg-accent ${props.fill}`} />
    </span>
  );
}

/// What a list shows when it has nothing: why it is empty, what to do next, an optional action.
export function EmptyState(
  props: { icon: IconName; title: string; children: Child; action?: Child; size?: "desktop" | "phone" },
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
