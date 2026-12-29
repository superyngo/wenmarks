import type { Child, Markup } from "@design/jsx/jsx-runtime";

/// A modal dialog over the scrim, centred in the frame. Destructive dialogs name what will
/// happen and put the safe action on the keyboard default (wens-dev-principles ui.confirm-destructive).
export function Dialog(props: { title: string; children: Child; actions: Child; width?: string }): Markup {
  return (
    <div class="absolute inset-0 flex items-center justify-center bg-scrim">
      <div
        class={`flex flex-col gap-3 rounded-panel border border-border bg-canvas p-5 shadow-menu ${
          props.width ?? "w-110"
        }`}
      >
        <span class="text-title font-semibold">{props.title}</span>
        <div class="flex flex-col gap-3 text-body">{props.children}</div>
        <div class="flex justify-end gap-2 pt-1">{props.actions}</div>
      </div>
    </div>
  );
}

/// A short status message at the bottom centre of the frame, above the key hints (desktop)
/// or the tab bar (phone).
export function Toast(props: { children: Child; size?: "desktop" | "phone" }): Markup {
  const phone = props.size === "phone";
  return (
    <div class={`absolute inset-x-0 flex justify-center ${phone ? "bottom-24 px-4" : "bottom-11"}`}>
      <span
        class={`flex items-center gap-3 rounded-panel bg-text px-4 py-2 text-canvas shadow-menu ${
          phone ? "text-phone-caption" : "text-body"
        }`}
      >
        {props.children}
      </span>
    </div>
  );
}

/// A phone bottom sheet over the scrim: grabber, a bar with cancel, title and confirm, then the body.
export function PhoneSheet(
  props: { title: string; cancel?: string; confirm?: string; children: Child; height?: string },
): Markup {
  return (
    <div class="absolute inset-0 flex flex-col justify-end bg-scrim">
      <div class={`flex flex-col rounded-t-panel bg-canvas shadow-menu ${props.height ?? "h-3/4"}`}>
        <span class="mx-auto mt-1.5 h-1.5 w-9 rounded-full bg-frame" />
        <div class="flex h-11 shrink-0 items-center justify-between px-4 text-phone-body">
          <span class="min-w-16 text-accent">{props.cancel ?? "取消"}</span>
          <span class="truncate font-semibold">{props.title}</span>
          <span class="flex min-w-16 justify-end font-semibold text-accent">{props.confirm ?? ""}</span>
        </div>
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 pb-10 pt-2">{props.children}</div>
      </div>
    </div>
  );
}

/// A centred iOS alert for a phone error that needs a decision. The last action is the default (bold).
export function PhoneAlert(props: { title: string; children: Child; actions: string[] }): Markup {
  return (
    <div class="absolute inset-0 flex items-center justify-center bg-scrim">
      <div class="flex w-68 flex-col overflow-hidden rounded-panel bg-canvas text-center shadow-menu">
        <div class="flex flex-col gap-1 px-4 pb-4 pt-5">
          <span class="text-phone-body font-semibold">{props.title}</span>
          <span class="text-phone-caption">{props.children}</span>
        </div>
        <div class="flex divide-x divide-border border-t border-border text-phone-body text-accent">
          {props.actions.map((label, index) => (
            <span
              class={`flex h-11 flex-1 items-center justify-center ${
                index === props.actions.length - 1 ? "font-semibold" : ""
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/// The Raindrop call count and time a confirmation shows before a write runs (spec §7.6).
export function CallNote(props: { children: Child }): Markup {
  return <span class="rounded-control bg-pane px-3 py-2 text-caption text-muted">{props.children}</span>;
}
