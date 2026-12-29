import type { Child, Markup } from "@design/jsx/jsx-runtime";
import { Icon, type IconName } from "./icon.tsx";
import { Count } from "./tag.tsx";
import { SCREEN } from "../theme.ts";
import { APP } from "../sample.ts";
import { Button } from "./button.tsx";

/// A desktop browser viewport (desktop Firefox), no browser chrome drawn.
export function DesktopFrame(props: { children: Child }): Markup {
  const { width, height } = SCREEN.desktop;
  return (
    <div
      class="relative flex flex-col overflow-hidden rounded-panel border border-frame bg-canvas font-sans text-text shadow-frame"
      style={`width:${width}px;height:${height}px`}
    >
      {props.children}
    </div>
  );
}

/// The iPhone 12 viewport as a Home Screen web app: status bar, content, home indicator.
/// `dark` draws the dark app theme; the bezel stays dark in both.
export function PhoneFrame(props: { children: Child; dark?: boolean }): Markup {
  const { width, height } = SCREEN.phone;
  return (
    <div
      class={`relative flex flex-col overflow-hidden rounded-device border-4 bg-canvas font-sans text-text shadow-frame ${
        props.dark ? "theme-dark border-ink" : "border-text"
      }`}
      style={`width:${width + 8}px;height:${height + 8}px`}
    >
      <div class="flex h-11.5 shrink-0 items-end justify-between px-8 pb-1.5 text-phone-caption font-semibold">
        <span>9:41</span>
        <span class="h-3 w-6 rounded-chip border border-text" />
      </div>
      <div class="flex min-h-0 flex-1 flex-col">{props.children}</div>
      <div class="flex h-8.5 shrink-0 items-center justify-center">
        <span class="h-1.5 w-34 rounded-full bg-text" />
      </div>
    </div>
  );
}

/// The sync state shown in the desktop top bar.
export type SyncStatus = { text: string; icon?: IconName; tone?: "warn" | "danger" };

/// Which panels the page has, and whether each is open.
export type Panels = { side?: boolean; detail?: boolean };

function PanelButton(props: { icon: IconName }): Markup {
  return (
    <span class="rounded-control p-1 text-muted">
      <Icon name={props.icon} />
    </span>
  );
}

/// Desktop header: app name and version (ui.about-panel), the query bar, sync status, add.
/// The query bar takes all the room up to the status (D140).
/// `readOnly` (offline, no token) disables add. `panels` draws the panel buttons at the two ends,
/// filled while their panel is open; a page without a panel has no button for it (D119).
export function TopBar(props: { query: Child; status?: SyncStatus; readOnly?: boolean; panels?: Panels }): Markup {
  const status = props.status ?? { text: "已同步 · 2 分鐘前" };
  return (
    <header class="flex h-12 shrink-0 items-center gap-4 border-b border-border px-4">
      {props.panels?.side === undefined ? "" : <PanelButton icon={props.panels.side ? "sideOpen" : "sideClosed"} />}
      <span class="flex items-baseline gap-1.5">
        <span class="text-title font-semibold">{APP.name}</span>
        <span class="text-micro text-dim">{APP.version}</span>
      </span>
      {props.query}
      <span
        class={`flex items-center gap-1.5 text-caption ${
          status.tone === "warn" ? "text-warn" : status.tone === "danger" ? "text-danger" : "text-muted"
        }`}
      >
        <Icon name={status.icon ?? "sync"} size="size-3.5" />
        {status.text}
      </span>
      <Button label="新增" icon="plus" tone="primary" state={props.readOnly ? "disabled" : "default"} />
      {props.panels?.detail === undefined
        ? ""
        : <PanelButton icon={props.panels.detail ? "detailOpen" : "detailClosed"} />}
    </header>
  );
}

export type NavState = "default" | "active";

/// A sidebar destination: icon, label, optional count.
export function NavItem(props: { icon: IconName; label: string; count?: number; state?: NavState }): Markup {
  const active = props.state === "active";
  return (
    <div
      class={`flex h-7 shrink-0 items-center gap-2 rounded-control px-2 text-body ${
        active ? "bg-selected font-medium text-accent-on-soft" : "text-text"
      }`}
    >
      <Icon name={props.icon} />
      <span class="flex-1">{props.label}</span>
      {props.count === undefined ? "" : <Count value={props.count} />}
    </div>
  );
}

/// A small uppercase-style group label inside a sidebar or list.
export function GroupLabel(props: { label: string; size?: "desktop" | "phone" }): Markup {
  return (
    <span
      class={`px-2 pb-1 pt-3 font-medium text-muted ${
        props.size === "phone" ? "px-4 text-phone-caption" : "text-caption"
      }`}
    >
      {props.label}
    </span>
  );
}

/// The key-hint footer (wens-dev-principles ui.global-keys). Content changes with the focused pane.
export function KeyHints(props: { hints: [string, string][] }): Markup {
  return (
    <footer class="flex h-7 shrink-0 items-center gap-4 border-t border-border bg-pane px-4 text-caption text-muted">
      {props.hints.map(([key, label]) => (
        <span class="flex items-center gap-1.5">
          <kbd class="rounded-chip border border-border bg-canvas px-1 font-mono text-micro text-text">{key}</kbd>
          {label}
        </span>
      ))}
    </footer>
  );
}

/// iOS-style navigation bar: back, title, trailing action.
export function PhoneNavBar(props: { title: string; back?: string; trailing?: Child; large?: boolean }): Markup {
  return (
    <div class="flex shrink-0 flex-col border-b border-border bg-pane">
      <div class="flex h-11 items-center justify-between px-2 text-phone-body">
        <span class="flex min-w-20 items-center text-accent">
          {props.back
            ? (
              <>
                <Icon name="chevronLeft" size="size-6" />
                {props.back}
              </>
            )
            : ""}
        </span>
        <span class="truncate font-semibold">{props.large ? "" : props.title}</span>
        <span class="flex min-w-20 justify-end text-accent">{props.trailing ?? ""}</span>
      </div>
      {props.large ? <span class="px-4 pb-2 text-phone-large font-bold">{props.title}</span> : ""}
    </div>
  );
}

export type Tab = { icon: IconName; label: string; badge?: number };

/// iOS-style bottom tab bar.
export function PhoneTabBar(props: { tabs: Tab[]; active: number }): Markup {
  return (
    <div class="flex h-12.5 shrink-0 items-start border-t border-border bg-pane pt-1.5">
      {props.tabs.map((tab, index) => (
        <span
          class={`relative flex flex-1 flex-col items-center gap-0.5 text-micro ${
            index === props.active ? "text-accent" : "text-muted"
          }`}
        >
          <Icon name={tab.icon} size="size-6" />
          {tab.label}
          {tab.badge
            ? (
              <span class="absolute -top-1 left-1/2 ml-2 rounded-full bg-danger-fill px-1.5 text-micro text-accent-ink">
                {tab.badge}
              </span>
            )
            : ""}
        </span>
      ))}
    </div>
  );
}

/// A canvas card that shows one component on the sheet, in the app theme.
export function Stage(props: { children: Child; width?: string; tone?: "canvas" | "pane" }): Markup {
  return (
    <div
      class={`flex flex-col rounded-panel border border-frame p-3 font-sans text-text shadow-frame ${
        props.tone === "pane" ? "bg-pane" : "bg-canvas"
      } ${props.width ?? ""}`}
    >
      {props.children}
    </div>
  );
}
