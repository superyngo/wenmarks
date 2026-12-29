// deno-lint-ignore-file jsx-key
// The string JSX runtime renders once and never reconciles, so list items need no key.
import type { Child, Markup } from "@design/jsx/jsx-runtime";
import {
  DesktopFrame,
  GroupLabel,
  KeyHints,
  NavItem,
  type Panels,
  PhoneNavBar,
  PhoneTabBar,
  type SyncStatus,
  type Tab,
  TopBar,
} from "./chrome.tsx";
import { Icon } from "./icon.tsx";
import { Count } from "./tag.tsx";
import { KeywordRow, LevelRow, PhoneTagRow, rowFill, type RowState, TreeRow } from "./tree.tsx";
import { PhoneBookmarkRow } from "./bookmark.tsx";
import { QueryField, TagsField, TextField } from "./field.tsx";
import { Button, type ControlState, Segmented, type Sort, SortButton } from "./button.tsx";
import { type Bookmark, COLLECTIONS, keywordSections, type SavedQuery, TREE, type TreeNode } from "../sample.ts";

export type Destination = "tree" | "flat" | "inbox" | "health" | "settings";

/// Desktop sidebar: destinations, then the tag tree (or the keyword list in the flat view),
/// the saved queries and the collection facet, in folding sections (D121). `states` marks rows by index (selected, focus, drop targets).
/// `filtered` labels a tree pruned by the query (view.filtered-tree). The keyword list sits in
/// depth sections; `query` gives it counts within the result, marks and levels, and `keywordStates`
/// marks rows by keyword (spec §8.2); `foldedLevels` hides the keywords of a level, `levelStates` marks
/// its heading (D133). `destinations` is the dragged height of the block at the top (D132).
/// The heading of one keyword section (view.keyword-tiers).
export function levelLabel(level: number): string {
  return level === 1 ? "第 1 層 · 最上層" : `第 ${level} 層`;
}

/// The folding parts of the sidebar (D121). `tags` holds the keyword list or the Pivot in those views.
export type PanelName = "tags" | "saved" | "collections";

/// One folding section: a heading that opens and closes it, then its rows. An open one with `fill`
/// takes the height that is left, `height` is one the owner dragged, else it is as high as its rows.
/// `grip` lights the divider above it.
export function SidebarSection(
  props: {
    label: string;
    open: boolean;
    fill?: boolean;
    height?: number;
    grip?: boolean;
    trailing?: Child;
    children: Child;
  },
): Markup {
  return (
    <section
      class={`flex flex-col border-t ${props.grip ? "border-accent" : "border-border"} ${
        props.open && props.fill ? "min-h-0 flex-1" : "shrink-0"
      }`}
      style={props.open && props.height ? `height:${props.height}px` : undefined}
    >
      <span class="flex h-7 shrink-0 items-center gap-1 pl-2 pr-4 text-caption font-medium text-muted">
        <Icon name={props.open ? "chevronDown" : "chevronRight"} size="size-3.5" />
        <span class="min-w-0 flex-1 truncate">{props.label}</span>
        {props.open ? props.trailing ?? "" : ""}
      </span>
      {props.open
        ? (
          <div class="min-h-0 flex-1 overflow-hidden px-2 pb-2">
            <div class="flex flex-col gap-0.5">{props.children}</div>
          </div>
        )
        : ""}
    </section>
  );
}

export function Sidebar(
  props: {
    active: Destination;
    tree?: TreeNode[];
    states?: Record<number, RowState>;
    filtered?: boolean;
    query?: string;
    keywordStates?: Record<string, RowState>;
    foldedLevels?: number[];
    levelStates?: Record<number, RowState>;
    saved?: SavedQuery[];
    savedStates?: Record<string, RowState>;
    pivot?: { keyword: string; rows: TreeNode[] };
    closed?: PanelName[];
    heights?: Partial<Record<PanelName, number>>;
    destinations?: number;
    grip?: PanelName;
    short?: boolean;
  },
): Markup {
  const states = props.states ?? {};
  const nav = (name: Destination) => (props.active === name ? "active" : "default");
  const saved = props.pivot ? undefined : props.saved;
  const open = (name: PanelName) => !props.closed?.includes(name);
  // The tags take what is left; with them closed, the last open section does.
  const fill = open("tags") ? "tags" : open("collections") ? "collections" : "saved";
  const panel = (name: PanelName) => ({
    open: open(name),
    // A window too short for them all: the sidebar scrolls and each keeps its least height.
    fill: fill === name && !props.short,
    height: props.heights?.[name],
    grip: props.grip === name,
  });
  return (
    <aside class="flex w-60 shrink-0 flex-col overflow-hidden border-r border-border bg-pane">
      <div
        class="flex shrink-0 flex-col gap-0.5 overflow-hidden p-2"
        style={props.destinations ? `height:${props.destinations}px` : undefined}
      >
        <NavItem icon="tree" label="標籤樹" state={nav("tree")} />
        <NavItem icon="tag" label="關鍵字" state={nav("flat")} />
        <NavItem icon="inbox" label="收件匣" count={37} state={nav("inbox")} />
        <NavItem icon="health" label="健康檢查" count={14} state={nav("health")} />
        <NavItem icon="settings" label="設定" state={nav("settings")} />
      </div>
      {props.pivot
        ? (
          <SidebarSection label={`彙整 · ${props.pivot.keyword}`} {...panel("tags")}>
            {props.pivot.rows.map((node, index) => <TreeRow node={node} state={states[index]} />)}
          </SidebarSection>
        )
        : props.active === "flat"
        ? (
          <SidebarSection label="關鍵字" {...panel("tags")}>
            {keywordSections(props.query).map((section) => (
              <>
                <LevelRow
                  label={levelLabel(section.level)}
                  open={!props.foldedLevels?.includes(section.level)}
                  state={props.levelStates?.[section.level]}
                />
                {!props.foldedLevels?.includes(section.level) && section.rows.map((keyword) => (
                  <KeywordRow
                    name={keyword.name}
                    count={keyword.count}
                    mark={keyword.mark}
                    level={keyword.level}
                    state={props.keywordStates?.[keyword.name]}
                  />
                ))}
              </>
            ))}
          </SidebarSection>
        )
        : (
          <SidebarSection
            label={props.filtered ? "標籤 · 已依查詢篩選" : "標籤"}
            trailing={props.filtered
              ? <span class="text-caption text-accent">清除</span>
              : (
                <span class="text-muted" title="新增最上層標籤…">
                  <Icon name="plus" size="size-3.5" />
                </span>
              )}
            {...panel("tags")}
          >
            {(props.tree ?? TREE).map((node, index) => <TreeRow node={node} state={states[index]} />)}
          </SidebarSection>
        )}
      {/* Above the collections, the same in the tree and the keyword list (D76). */}
      {saved
        ? (
          <SidebarSection label="已存查詢" {...panel("saved")}>
            {saved.map((query) => <SavedQueryRow saved={query} state={props.savedStates?.[query.name]} />)}
          </SidebarSection>
        )
        : ""}
      <SidebarSection label="收藏集（篩選）" {...panel("collections")}>
        {COLLECTIONS.map((collection) => (
          <div class="flex h-7 shrink-0 items-center gap-2 px-2 text-body">
            <span class="text-muted">
              <Icon name="folder" />
            </span>
            <span class="flex-1 truncate">{collection.name}</span>
            <Count value={collection.count} />
          </div>
        ))}
      </SidebarSection>
    </aside>
  );
}

/// The line under a saved query that names its missing terms (view.saved-query).
export function missingLabel(terms: string[]): string {
  return `找不到：${terms.join("、")}`;
}

/// One saved query (view.derived): search icon, name, how many bookmarks match it now. With missing
/// terms the icon is a warning and a second line names them.
export function SavedQueryRow(props: { saved: SavedQuery; state?: RowState }): Markup {
  const missing = props.saved.missing ?? [];
  const stale = missing.length > 0;
  return (
    <div class={`flex w-full flex-col rounded-control pl-1 pr-2 text-body ${rowFill(props.state ?? "default")}`}>
      <div class="flex h-7 items-center gap-1">
        <span class={`flex size-4 items-center justify-center ${stale ? "text-warn" : "text-muted"}`}>
          <Icon name={stale ? "alert" : "search"} size="size-3.5" />
        </span>
        <span class={`min-w-0 flex-1 truncate ${props.saved.count === 0 ? "text-muted" : "text-text"}`}>
          {props.saved.name}
        </span>
        <Count value={props.saved.count} />
      </div>
      {stale ? <span class="-mt-1 truncate pb-1 pl-5 text-caption text-warn">{missingLabel(missing)}</span> : ""}
    </div>
  );
}

/// The header above a bookmark list: where you are, how many, sort. The sort button names its order
/// when it stands alone and is an icon beside another control; no bookmarks, no button (D79).
export function ListHeader(
  props: { path: string[]; count?: number; trailing?: Child; sort?: Sort; sortState?: ControlState },
): Markup {
  return (
    <div class="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
      {props.path.map((segment, index) => (
        <>
          {index > 0 ? <span class="text-dim">/</span> : ""}
          {index === props.path.length - 1 ? <span class="text-title font-semibold">{segment}</span> : (
            // Every crumb but the last opens that place (D41).
            <button type="button" class="text-title text-muted hover:text-text">{segment}</button>
          )}
        </>
      ))}
      {props.count === undefined ? "" : <span class="text-caption text-muted">{props.count} 個書籤</span>}
      <span class="flex-1" />
      {props.trailing ?? ""}
      {props.count ? <SortButton sort={props.sort} state={props.sortState} label={props.trailing === undefined} /> : ""}
    </div>
  );
}

/// The chosen desktop layout (owner 2026-12-17): top bar, sidebar, list, detail panel, key hints.
/// `banner` sits under the top bar; `layer` holds anything drawn over the frame: a dialog, a popover,
/// a drag ghost, a toast. `panels` is for a page with a closed panel; else those drawn are open.
export function DesktopShell(
  props: {
    query: Child;
    sidebar?: Markup;
    panels?: Panels;
    children: Child;
    detail?: Markup;
    hints: [string, string][];
    layer?: Child;
    banner?: Markup;
    status?: SyncStatus;
    readOnly?: boolean;
  },
): Markup {
  return (
    <DesktopFrame>
      <TopBar
        query={props.query}
        status={props.status}
        readOnly={props.readOnly}
        panels={props.panels ?? { side: true, detail: props.detail ? true : undefined }}
      />
      {props.banner ?? ""}
      <div class="flex min-h-0 flex-1">
        {props.sidebar ?? ""}
        <main class="flex min-w-0 flex-1 flex-col">{props.children}</main>
        {props.detail ?? ""}
      </div>
      <KeyHints hints={props.hints} />
      {props.layer ?? ""}
    </DesktopFrame>
  );
}

/// The right-hand panel: the selected bookmark, editable in place (spec §8.5 Edit),
/// or a summary with actions when several rows are selected. `readOnly` (offline) disables every control.
export function DetailPanel(
  props: {
    bookmark?: Bookmark;
    url?: string;
    excerpt?: string;
    selection?: number;
    readOnly?: boolean;
    children?: Child;
  },
): Markup {
  return (
    <aside class="flex w-85 shrink-0 flex-col gap-3 border-l border-border p-4">
      {props.bookmark
        ? (
          <BookmarkForm
            bookmark={props.bookmark}
            url={props.url}
            excerpt={props.excerpt}
            readOnly={props.readOnly}
          />
        )
        : ""}
      {props.selection
        ? (
          <>
            <span class="text-title font-semibold">已選 {props.selection} 個書籤</span>
            <span class="text-caption text-muted">加標籤會套用到全部；第一個標籤讓書籤離開收件匣。</span>
            <div class="flex gap-2">
              <Button label="加標籤" icon="tag" tone="primary" />
              <Button label="刪除" tone="danger" />
            </div>
          </>
        )
        : ""}
      {props.children ?? ""}
    </aside>
  );
}

function BookmarkForm(props: { bookmark: Bookmark; url?: string; excerpt?: string; readOnly?: boolean }): Markup {
  const { bookmark } = props;
  const field = props.readOnly ? "disabled" : "filled";
  const button = props.readOnly ? "disabled" : "default";
  return (
    <>
      <span class="text-title font-semibold">書籤</span>
      <TextField label="標題" state={field} value={bookmark.title} width="w-full" />
      <TextField label="網址" state={field} value={props.url ?? `https://${bookmark.domain}/`} width="w-full" />
      <TagsField tags={bookmark.tags} readOnly={props.readOnly} />
      <TextField label="備註" state={props.readOnly ? "disabled" : "empty"} placeholder="（無）" width="w-full" />
      {props.excerpt
        ? (
          <div class="flex flex-col gap-1">
            <span class="text-caption font-medium text-muted">摘要（唯讀）</span>
            <span class="text-caption text-muted">{props.excerpt}</span>
          </div>
        )
        : ""}
      <span class="text-caption text-muted">收藏集：{bookmark.collection} · 加入於 {bookmark.date}</span>
      <span class="flex-1" />
      <div class="flex gap-2">
        <Button label="儲存" tone="primary" state={button} />
        <Button label="刪除" tone="danger" state={button} />
      </div>
    </>
  );
}

export const PHONE_TABS: Tab[] = [
  { icon: "tree", label: "標籤" },
  { icon: "inbox", label: "收件匣", badge: 37 },
  { icon: "search", label: "搜尋" },
  { icon: "health", label: "健康" },
  { icon: "settings", label: "設定" },
];

/// A phone screen body: nav bar, scrolling content, optional tab bar. `inbox` overrides the
/// Inbox badge after triage.
export function PhoneScreen(
  props: { nav: Markup; children: Child; tabs?: number; inbox?: number },
): Markup {
  const tabs = PHONE_TABS.map((tab) =>
    tab.icon === "inbox" && props.inbox !== undefined ? { ...tab, badge: props.inbox } : tab
  );
  return (
    <>
      {props.nav}
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">{props.children}</div>
      {props.tabs === undefined ? "" : <PhoneTabBar tabs={tabs} active={props.tabs} />}
    </>
  );
}

/// One drill-down level of the phone tree: child tags, then the bookmarks tagged exactly here
/// (view.leaf-placement).
export function PhoneLevel(
  props: {
    tags: TreeNode[];
    bookmarks: Bookmark[];
    subtree?: { bookmark: Bookmark; under?: string }[];
    sortState?: ControlState;
  },
): Markup {
  return (
    <>
      <GroupLabel label="子標籤" size="phone" />
      {props.tags.map((node) => <PhoneTagRow name={node.name} count={node.count} leaf={node.leaf} />)}
      <div class="flex min-h-11 items-center justify-end gap-1 pr-1">
        <Segmented options={["只列這層", "含子標籤"]} active={props.subtree ? 1 : 0} size="phone" />
        <SortButton size="phone" state={props.sortState} />
      </div>
      {props.subtree
        ? props.subtree.map((entry) => <PhoneBookmarkRow bookmark={entry.bookmark} under={entry.under} />)
        : props.bookmarks.map((bookmark) => <PhoneBookmarkRow bookmark={bookmark} />)}
    </>
  );
}

export { PhoneNavBar };

/// The Inbox nav bar's actions outside selecting.
export function InboxActions(props: { sortState?: ControlState }): Markup {
  return (
    <span class="flex items-center">
      <SortButton size="phone" state={props.sortState} />
      <span class="px-2">選取</span>
    </span>
  );
}

/// The phone search screen top: query field, then the list / tree switch for results.
/// With a query, 關鍵字 lists the keywords of the result to narrow it (spec §8.2).
export function PhoneSearchHead(
  props: { query?: string; mode?: "list" | "tree" | "keywords"; count?: number; sortState?: ControlState },
): Markup {
  return (
    <div class="flex shrink-0 flex-col gap-2 border-b border-border bg-pane px-4 pb-3">
      <QueryField state={props.query ? "filled" : "empty"} query={props.query} size="phone" width="w-full" />
      {props.mode
        ? (
          <div class="flex h-8 items-center">
            <div class="flex-1">
              <Segmented
                options={[`清單 · ${props.count ?? 0}`, "樹", "關鍵字"]}
                active={["list", "tree", "keywords"].indexOf(props.mode)}
                size="phone"
              />
            </div>
            {/* Only the list holds bookmarks to sort (D79). */}
            {props.mode === "list" ? <SortButton size="phone" state={props.sortState} /> : ""}
          </div>
        )
        : ""}
    </div>
  );
}
