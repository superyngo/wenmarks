// deno-lint-ignore-file jsx-key
// Render is a pure function of the core's snapshot and the host's screen state
// (wens-dev-principles ui.pure-render): each function returns one region's markup, and main.ts
// puts a region into the page only when its markup changed.
import type { Markup } from "@app/jsx/jsx-runtime";
import { Icon, type IconName } from "./ui/icon.tsx";
import {
  Banner,
  BelowLine,
  BookmarkRow,
  Button,
  CallNote,
  Count,
  Dialog,
  EditField,
  EmptyState,
  FolderRow,
  INPUT_FRAME,
  KeyHints,
  KeywordChip,
  KeywordRow,
  LevelRow,
  Menu,
  type MenuItem,
  Meter,
  NavItem,
  parentPath,
  placed,
  PickerChips,
  type PickerOption,
  PickerOptions,
  type RowState,
  Segmented,
  SettingsGroup,
  ShownField,
  SortButton,
  Suggestions,
  TagChip,
  tagSegments,
  TagPicker,
  TagsField,
  Toast,
  TreeRow,
} from "./ui/parts.tsx";
import { type Sort, SORTS } from "./sort.ts";
import { PRIVACY_URL, browserLang, HINTS, LANG_NAMES, LANGS, NAV, num, PHONE, S } from "./strings.ts";
import type { Bookmark, Completion, ConfirmEffect, Mark, SavedFilter, Snapshot, ToastAction, Tone } from "./types.ts";

export type Pane = "tree" | "keywords" | "list";
export type Screen = "main" | "settings";
/// A dialog the host owns: sign-out clears this browser's data, not the core's; rename and
/// describe ask for text before they run an operation.
export type HostDialog =
  | { host: "sign_out" }
  /// `error`: the core's refusal of the name typed (spec §8.9); the dialog stays with it.
  | { host: "rename"; tag: string; name: string; error?: string }
  /// A keyword renamed in every tag (D146); the core then lists the tags and asks.
  | { host: "rename_keyword"; keyword: string; name: string; error?: string }
  | { host: "describe"; tag: string; description: string }
  | { host: "create"; parent: string | null; name?: string; error?: string }
  /// Name a query (page 28): save the current one, or rename `rename`. `taken` is the existing
  /// name the owner has been told a save replaces.
  | { host: "query"; name: string; rename?: string; taken?: string; error?: string }
  /// A health finding's bookmarks with no query to show them (duplicate URLs).
  | { host: "bookmarks"; label: string; bookmarks: Bookmark[] }
  /// The add form (page 22). Its link and title live in their inputs; the duplicates, tags and
  /// confirm label are regions of their own, so typing never redraws an input.
  | { host: "add"; tags: string[]; collection: number; duplicates: Bookmark[] }
  /// The phone's edit sheet (page 32); `bookmark` is refreshed from the core after each change, so
  /// the sheet stays when its bookmark leaves the list (tagged out of the Inbox).
  | { host: "edit"; id: number; bookmark: Bookmark };

/// What Cut or Copy remembered (M3.0 handoff): bookmarks with the tag they were cut from, or a tag.
export type Clip =
  | { what: "bookmarks"; cut: boolean; ids: number[]; from: string | null; within: boolean }
  | { what: "tag"; cut: boolean; tag: string }
  | ({ what: "group"; cut: boolean } & Group);

/// Folder rows picked with bookmarks (D55): the folders in list order, the bookmarks, and the tag
/// the bookmarks are shown under.
export type Group = { folders: string[]; ids: number[]; from: string | null; within: boolean };

/// The desktop menu: on a tag (page 23), a keyword or bookmarks (D39).
export type MenuOn =
  | { kind: "sort" }
  | { kind: "tag"; tag: string }
  /// `chip`: opened from the search bar (D134).
  | { kind: "keyword"; name: string; chip?: boolean }
  | { kind: "saved"; name: string }
  | { kind: "bookmark"; ids: number[] }
  | { kind: "group"; group: Group };
export type ContextMenu = MenuOn & { highlighted: string | null; top: number; left: number };

/// The open tag picker: the bookmarks it tags, what is typed, the tags Tab collected, and where it
/// floats (page 21).
export type Picker = {
  /// `add` tags the bookmarks, `form` collects tags for the add form; `move` and `merge` pick one
  /// target for `tag`. Phone (page 31): `retag` moves the bookmarks from `tag` to one tag,
  /// `copytag` links `tag` with its subtree under the chosen tag (Link folder, D45).
  /// `group` picks one target for the picked folders and bookmarks (D55; `copy` links).
  mode: "add" | "form" | "move" | "merge" | "retag" | "copytag" | "group";
  tag: string | null;
  ids: number[];
  typed: string;
  chosen: string[];
  options: PickerOption[];
  highlighted: number;
  top: number;
  left: number;
  /// Targets listed first while nothing is typed (a health finding's other tags).
  suggest?: string[];
  /// What a `group` picker moves or links (D55).
  group?: Group;
  /// Phone: the sheet came from 連結到… (titled so), not 加 tag.
  copy?: boolean;
};

/// The host's screen state: what is focused and shown, never data (the core holds that).
/// `checked` is the multi-select beside the core's cursor (M3.0 handoff).
export type Ui = {
  screen: Screen;
  /// Phone settings: the 語言, 主題 or 同步紀錄 level (page 33), or the list.
  settingsPage: "lang" | "theme" | "log" | null;
  pane: Pane;
  typing: boolean;
  checked: Set<number>;
  /// Folder rows picked with ⌘-click, ⇧-click or Space (D55), beside `checked`.
  picked: Set<string>;
  /// Where a ⇧-click range starts: a bookmark id or a folder row's path.
  anchor: number | string | null;
  /// The list cursor's child tag under 只列這層 (D42); null while it is on a bookmark.
  folder: string | null;
  /// No row is highlighted (D78): the cursor keeps its place for ↑↓ to return to.
  unselected: boolean;
  /// Focus is in a detail field (the key hints change).
  editing: boolean;
  picker: Picker | null;
  menu: ContextMenu | null;
  clip: Clip | null;
  /// The drag in progress, and the tag row it would drop on (⇧ links).
  drag:
    | { what: "bookmarks"; ids: number[]; from: string | null; within: boolean }
    | { what: "tag"; tag: string }
    | { what: "group"; group: Group }
    | null;
  drop: { tag: string; copy: boolean } | null;
  toasts: { id: number; text: string; tone: Tone; action?: ToastAction }[];
  dialog: ConfirmEffect | HostDialog | null;
  replacingToken: boolean;
  /// The phone's 加入主畫面 reminder: shown in a Safari tab until dismissed for this page load.
  homeHint: boolean;
  tokenError: string | null;
  version: string;
  stamp: string;
  now: number;
  /// The phone layout is shown (viewport 700 px wide or less, M4.0 handoff).
  phone: boolean;
  /// The keyword row the cursor is on (the keyword list keeps its own cursor, since a keyword
  /// joins the query only on Enter or a click).
  keyword: string | null;
  /// The level whose heading the cursor is on; it counts only while `keyword` is null (D133).
  level: number | null;
  /// The levels folded in the desktop keyword list, kept per device.
  foldedLevels: number[];
  /// The tree's root row is folded (D134), until the next start.
  rootFolded: boolean;
  /// The keywords offered for the text being typed, and the one ↑↓ marked.
  suggest: { rows: Completion[]; at: number | null } | null;
  /// The chips that found no room are open.
  moreChips: boolean;
  /// The phone's place and filters, put aside while 收件匣 or 健康 shows (D134).
  aside: { tag: string | null; root: boolean; pivot: { keyword: string; path: string[] } | null; query: string; text: string } | null;
  /// The phone's keyword sheet is open (page 13).
  keywordSheet: boolean;
  /// Bookmark rows a phone list shows (one page more per 再顯示).
  shown: number;
  /// The order of every bookmark list, kept per device (D79).
  sort: Sort;
  /// The phone Inbox's select mode (pages 11, 32): rows show the checkbox, the tab bar becomes
  /// 已選 N 個 · 加 tag.
  selecting: boolean;
  /// The phone health finding drilled into (page 33), found again in each snapshot by its check and
  /// label; its first bookmark titles and how many more there are.
  finding: { check: string; label: string; titles: string[]; more: number } | null;
  /// The phone `⋯` menu (page 31), on a tag or a bookmark; `dim` after a long-press.
  phoneMenu:
    | ({ kind: "sort" } | { kind: "tag"; tag: string } | { kind: "bookmark"; id: number } | { kind: "keyword"; name: string; chip?: boolean } | { kind: "saved"; name: string }) & {
      top: number;
      dim: boolean;
    }
    | null;
};

export const ROW_HEIGHT = 52;

// ---- Formatting -------------------------------------------------------------------------------

/// `M/D` this year, `YYYY/M/D` before (M2.1 handoff).
export function shortDate(iso: string, now: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

/// "剛剛", "N 分鐘前", "今天 09:12", or "12/10 21:04".
export function when(iso: string | null, now: number): string {
  if (iso === null) return S.never;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return S.never;
  const minutes = Math.floor((now - d.getTime()) / 60_000);
  if (minutes < 1) return S.justNow;
  if (minutes < 60) return S.minutesAgo(minutes);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (new Date(now).toDateString() === d.toDateString()) return S.today(hm);
  return `${shortDate(iso, now)} ${hm}`;
}

export function domainOf(b: Bookmark): string {
  if (b.domain) return b.domain;
  try {
    return new URL(b.link).host;
  } catch {
    return b.link;
  }
}

// ---- Derived positions --------------------------------------------------------------------------

/// The list cursor: the core's selection when it is in the list, else the first row.
/// The export file name (spec §8.7) on the owner's local date.
export function exportName(now: number): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  return `wenmarks-export-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}

export function cursor(snap: Snapshot): number {
  const id = snap.view.selection[0];
  const at = id === undefined ? -1 : snap.list.findIndex((b) => b._id === id);
  return at >= 0 ? at : 0;
}

/// The bookmark the keys and the detail panel act on: the cursor row, unless nothing is selected (D78).
export function current(snap: Snapshot, ui: Ui): Bookmark | undefined {
  return ui.unselected ? undefined : snap.list[cursor(snap)];
}

/// The list's identity: a new one starts at the top; the same one keeps its scroll.
export function listKey(snap: Snapshot, ui: Ui): string {
  const v = snap.view;
  return JSON.stringify([ui.screen, v.mode, v.tag, v.root, v.pivot?.keyword, v.pivot?.path, v.query, v.text, v.exact, v.collection]);
}

export type BodyKind = "connect" | "shell" | "settings" | "health";

export function bodyKind(snap: Snapshot, ui: Ui): BodyKind {
  if (snap.auth !== "set" && snap.total === 0) return "connect";
  if (ui.screen === "settings") return "settings";
  return snap.view.mode === "health" ? "health" : "shell";
}

// ---- Top bar and banner -------------------------------------------------------------------------

export function status(snap: Snapshot, ui: Ui): Markup {
  const line = snap.status;
  const tone = line?.tone ?? "info";
  const icon: IconName = snap.auth === "missing"
    ? "key"
    : !snap.online
    ? "offline"
    : tone === "danger"
    ? "alert"
    : "sync";
  const text = line === null
    ? snap.sync.lastDelta === null ? S.syncedNever : `${S.synced} · ${when(snap.sync.lastDelta, ui.now)}`
    : line.meter === null
    ? line.text
    : `${line.text} ${line.meter}%`;
  const ink = tone === "warn" ? "text-warn" : tone === "danger" ? "text-danger" : "text-muted";
  return (
    <span class={`flex items-center gap-1.5 text-caption ${ink}`}>
      <Icon name={icon} size="size-3.5" />
      {text}
    </span>
  );
}

export function banner(snap: Snapshot, size?: "phone"): Markup | "" {
  const b = snap.banner;
  if (b === null) return "";
  return (
    <Banner
      tone={b.tone}
      icon={b.tone === "danger" ? "key" : "sync"}
      action={b.action ?? undefined}
      act="go_settings"
      size={size}
    >
      <span>{b.text}</span>
      {b.meter === null ? "" : (
        <span class={size === "phone" ? "w-full" : "w-96"}>
          <Meter percent={b.meter} />
        </span>
      )}
    </Banner>
  );
}

// ---- Connect (page 40) --------------------------------------------------------------------------

export function connect(ui: Ui): Markup {
  return (
    <div class="flex flex-1 items-center justify-center bg-pane">
      <div class="flex w-120 flex-col gap-4 rounded-panel border border-border bg-canvas p-6 shadow-frame">
        <span class="flex items-center gap-2 text-title font-semibold">
          <span class="text-accent">
            <Icon name="key" size="size-5" />
          </span>
          {S.connect}
        </span>
        <span class="text-body text-muted">{S.connectBody}</span>
        <TokenInput error={ui.tokenError} />
        <div class="flex items-center gap-3">
          <Button label={S.connectButton} tone="primary" act="save_token" />
          <span class="text-caption text-muted">{S.connectNote}</span>
        </div>
      </div>
    </div>
  );
}

function TokenInput(props: { error: string | null }): Markup {
  return (
    <label class="flex w-full flex-col gap-1">
      <span class="text-caption font-medium text-muted">{S.token}</span>
      <span class={`${INPUT_FRAME} ${props.error ? "border-danger" : ""}`}>
        <input
          id="token"
          type="password"
          autocomplete="off"
          spellcheck="false"
          class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
          placeholder={S.tokenPlaceholder}
          data-key="save_token"
        />
      </span>
      {props.error ? <span class="text-caption text-danger">{props.error}</span> : ""}
    </label>
  );
}

// ---- Search bar (D134, page 12) -----------------------------------------------------------------

export function exactSwitch(snap: Snapshot): Markup {
  return (
    <Segmented
      options={[{ key: "off", label: S.fuzzy }, { key: "on", label: S.exact }]}
      active={snap.view.exact ? "on" : "off"}
      act="exact"
    />
  );
}

/// Every chip, then the `+N` button; the host hides what finds no room and counts it there.
export function chips(snap: Snapshot): Markup | "" {
  if (snap.chips.length === 0) return "";
  return (
    <>
      {snap.chips.map((c) => <KeywordChip chip={c} />)}
      <button
        id="chips-more"
        type="button"
        class="inline-flex h-6 shrink-0 items-center rounded-chip bg-hover px-1.5 text-caption font-medium text-text hover:bg-selected focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        data-act="more_chips"
        hidden
      />
    </>
  );
}

/// The chips from the `from`th on, under the `+N`.
export function moreChips(snap: Snapshot, from: number): Markup {
  return (
    <div class="absolute right-0 top-full z-20 mt-1 flex max-w-full flex-wrap items-center gap-2 rounded-panel border border-border bg-canvas p-2 shadow-menu">
      {snap.chips.slice(from).map((c) => <KeywordChip chip={c} />)}
    </div>
  );
}

export function suggestions(ui: Ui): Markup | "" {
  return ui.suggest === null ? "" : <Suggestions rows={ui.suggest.rows} at={ui.suggest.at} />;
}

// ---- Sidebar ------------------------------------------------------------------------------------

/// The destinations; with none of them shown, the one view is (D134).
export function nav(snap: Snapshot, ui: Ui): Markup {
  const active = ui.screen === "settings" ? "settings" : snap.view.mode;
  const item = (name: keyof typeof NAV, icon: IconName, count?: number) => (
    <NavItem icon={icon} label={NAV[name]} count={count} state={active === name ? "active" : "default"} act="nav" arg={name} />
  );
  return (
    <>
      {item("inbox", "inbox", snap.inbox_count)}
      {item("health", "health", snap.health?.findings.length)}
      {item("settings", "settings")}
    </>
  );
}

/// The heading of a section of the side panel: it folds and opens it (page 10, D121).
export function sectionHead(name: "tags" | "keywords" | "saved" | "facet", label: string, open: boolean): Markup {
  return (
    <button
      type="button"
      class="flex h-7 min-w-0 flex-1 items-center gap-1 pl-2 text-left text-caption font-medium text-muted hover:text-text focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      data-act="toggle_section"
      data-arg={name}
      aria-expanded={String(open)}
      aria-controls={name === "tags" ? "side" : name}
    >
      <Icon name={open ? "chevronDown" : "chevronRight"} size="size-3.5" />
      <span class="min-w-0 truncate">{label}</span>
    </button>
  );
}

/// The button beside an open heading that folds or opens every branch below it (D144). Its icon is what a
/// click does: fold while `anyOpen`, else open.
function foldAllButton(name: "tags" | "keywords", anyOpen: boolean): Markup {
  const label = anyOpen ? S.foldAll : S.openAll;
  return (
    <button
      type="button"
      class="flex size-5 shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-text focus-visible:text-text focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      data-act="fold_all"
      data-arg={name}
      title={label}
      aria-label={label}
    >
      <Icon name={anyOpen ? "foldAll" : "openAll"} size="size-3.5" />
    </button>
  );
}

/// Keywords or text are on (D134); a query that does not parse filters nothing.
export function filtered(snap: Snapshot): boolean {
  return (snap.view.query.trim() !== "" && snap.query_error === null) || snap.view.text.trim() !== "";
}

/// Whether a level of the keyword list is open.
export function anyLevelOpen(snap: Snapshot, ui: Ui): boolean {
  return snap.keywords.some((k) => !ui.foldedLevels.includes(k.tier));
}

/// The heading over the keyword list.
export function keywordHead(snap: Snapshot, ui: Ui, open: boolean): Markup {
  return (
    <>
      {sectionHead("keywords", S.keywords, open)}
      {open ? foldAllButton("keywords", anyLevelOpen(snap, ui)) : ""}
    </>
  );
}

/// The heading over the Tag tree, or over the pivot in its place.
export function sideHead(snap: Snapshot, ui: Ui, open: boolean): Markup {
  if (snap.pivot !== null) return sectionHead("tags", S.pivotGroup(snap.pivot.name), open);
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  const add = tag === null ? S.newTopTag : `${S.createTitle(tag)}…`;
  return (
    <>
      {sectionHead("tags", filtered(snap) ? S.tagTreeFiltered : S.tagTree, open)}
      {open ? foldAllButton("tags", !ui.rootFolded) : ""}
      {open && snap.can_edit
        ? (
          <button
            type="button"
            class="shrink-0 text-muted hover:text-text"
            data-act="new_tag"
            data-arg={tag ?? ""}
            title={add}
            aria-label={add}
          >
            <Icon name="plus" size="size-3.5" />
          </button>
        )
        : ""}
    </>
  );
}

/// The heading over the collections; folded, it names the chosen one, so no filter is out of sight.
export function facetHead(snap: Snapshot, open: boolean): Markup {
  const chosen = snap.collections.find((c) => c.id === snap.view.collection);
  return sectionHead("facet", open || chosen === undefined ? S.collections : `${S.collections} · ${chosen.title}`, open);
}

/// The rows of the desktop keyword list: a heading per level, and the keywords of the open ones (D133).
export type KeywordListRow = { level: number } | { keyword: Snapshot["keywords"][number] };

export function keywordRows(snap: Snapshot, ui: Ui): KeywordListRow[] {
  return snap.keywords.flatMap((k, i) => [
    ...(i === 0 || snap.keywords[i - 1].tier !== k.tier ? [{ level: k.tier }] : []),
    ...(ui.foldedLevels.includes(k.tier) ? [] : [{ keyword: k }]),
  ]);
}

/// Whether the cursor of the keyword list is on this row.
export function onKeywordRow(ui: Ui, row: KeywordListRow): boolean {
  return "keyword" in row ? row.keyword.name === ui.keyword : ui.keyword === null && row.level === ui.level;
}

/// Whether the keys go to this part of the side panel.
function focused(ui: Ui, pane: Pane): boolean {
  return ui.pane === pane && ui.screen === "main" && !ui.typing && ui.dialog === null;
}

/// The Tag tree under its root, or the pivot's merged tree; the row under the cursor is focused when
/// the tree pane has focus, selected otherwise (wens-dev-principles ui.focus-visible).
export function side(snap: Snapshot, ui: Ui): Markup {
  const focus = focused(ui, "tree");
  const mark = (on: boolean): RowState => (on ? (focus ? "focus" : "selected") : "default");
  if (snap.pivot !== null) {
    const at = JSON.stringify(snap.pivot.path);
    return (
      <>
        {pivotRows(snap).map((r) => {
          const key = JSON.stringify(r.path);
          return (
            <TreeRow
              name={r.name}
              count={r.count}
              depth={r.depth}
              leaf={!r.has_children}
              open={r.expanded}
              state={mark(key === at)}
              act="pivot"
              arg={key}
              toggle={key}
            />
          );
        })}
      </>
    );
  }
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  const drop = (path: string) => dropState(ui, path);
  const label = (path: string) => drop(path) === null ? undefined : ui.drop?.copy ? copyLabel(ui) : S.dropMove;
  return (
    <>
      {/* The top of the tree; a tag dropped here goes to the top level (D48, D134). */}
      <TreeRow
        name="root"
        count={snap.root_count}
        depth={0}
        leaf={snap.tree.length === 0}
        open={!ui.rootFolded}
        state={drop("") ?? mark(snap.view.mode === "tree" && snap.view.root)}
        act="root"
        toggle=""
        drop="root"
        dropLabel={label("")}
      />
      {(ui.rootFolded ? [] : snap.tree).map((r) => (
        <TreeRow
          name={r.name}
          count={r.count}
          depth={r.depth + 1}
          leaf={!r.has_children}
          open={r.expanded}
          state={drop(r.path) ?? mark(r.path === tag || (ui.menu?.kind === "tag" && ui.menu.tag === r.path))}
          act="tag"
          arg={r.path}
          toggle={r.path}
          title={r.description ?? undefined}
          draggable={snap.can_edit}
          dropLabel={label(r.path)}
        />
      ))}
    </>
  );
}

/// The keyword list, under a heading per level (D133).
export function keywordSide(snap: Snapshot, ui: Ui): Markup {
  const focus = focused(ui, "keywords");
  return (
    <>
      {keywordRows(snap, ui).map((r) => {
        const state = focus && onKeywordRow(ui, r) ? "focus" : undefined;
        if ("level" in r) {
          return (
            <LevelRow
              label={S.tier(r.level)}
              open={!ui.foldedLevels.includes(r.level)}
              state={state}
              act="toggle_level"
              arg={String(r.level)}
            />
          );
        }
        const k = r.keyword;
        return (
          <KeywordRow
            name={k.name}
            count={k.count}
            mark={k.mark}
            level={k.level}
            state={state}
            title={k.description ?? undefined}
            both={k.tier === 0 && k.placed}
            act="keyword"
            arg={k.name}
          />
        );
      })}
    </>
  );
}

/// Saved queries, under the keyword list; none beside the pivot. One
/// that names missing tags has a warning icon and a second line with them (D115).
export function savedSide(snap: Snapshot, ui: Ui): Markup {
  if (snap.pivot !== null || snap.saved.length === 0) return <></>;
  return (
    <>
      {snap.saved.map((q) => (
        <button
          type="button"
          class={`flex w-full shrink-0 flex-col rounded-control pl-1 pr-2 text-left text-body hover:bg-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus ${
            ui.menu?.kind === "saved" && ui.menu.name === q.name ? "bg-selected" : ""
          }`}
          data-act="saved"
          data-arg={q.name}
          title={q.missing.length > 0 ? `${filterText(q.query)}\n${S.queryMissing(q.missing)}` : filterText(q.query)}
        >
          <span class="flex h-7 w-full items-center gap-1">
            <span class={`flex size-4 shrink-0 items-center justify-center ${q.missing.length > 0 ? "text-warn" : "text-muted"}`}>
              <Icon name={q.missing.length > 0 ? "alert" : "search"} size="size-3.5" />
            </span>
            <span class={`min-w-0 flex-1 truncate ${q.count === 0 ? "text-muted" : "text-text"}`}>{q.name}</span>
            <span class={`shrink-0 text-caption tabular-nums ${q.count === 0 ? "text-dim" : "text-muted"}`}>{num(q.count)}</span>
          </span>
          {q.missing.length > 0
            ? <span class="-mt-1 w-full truncate pb-1 pl-5 text-caption text-warn">{S.queryMissing(q.missing)}</span>
            : ""}
        </button>
      ))}
    </>
  );
}

/// The pivot's rows that show: none below a closed one.
export function pivotRows(snap: Snapshot): NonNullable<Snapshot["pivot"]>["rows"] {
  let closed: number | null = null;
  return (snap.pivot?.rows ?? []).filter((r) => {
    if (closed !== null && r.depth > closed) return false;
    closed = r.has_children && !r.expanded ? r.depth : null;
    return true;
  });
}

/// The names along the pivot's shown row, the keyword first.
export function pivotNames(pivot: NonNullable<Snapshot["pivot"]>): string[] {
  return Array.from({ length: pivot.path.length + 1 }, (_, depth) => {
    const path = JSON.stringify(pivot.path.slice(0, depth));
    return pivot.rows.find((r) => JSON.stringify(r.path) === path)?.name ?? pivot.name;
  });
}

/// How many more bookmarks match below, when 只列這層 lists fewer (D134), else null.
export function below(snap: Snapshot): number | null {
  const more = snap.view.mode === "tree" && !snap.view.subtree && filtered(snap) && snap.matches > snap.list.length;
  return more ? snap.matches : null;
}

/// Where a tag that holds the pivot's keyword sits: its parent, the top level, or no place.
export function contextName(c: { tag: string; parent: string | null }): string {
  return c.parent ?? (placed(c.tag) ? S.pivotTop : S.plainTag);
}

/// The line over the list. In the pivot: where its keyword sits, each opening the real tag. In the
/// one view: how many more bookmarks match below than 只列這層 lists (D134).
export function contexts(snap: Snapshot): Markup | "" {
  if (snap.pivot === null) {
    const more = below(snap);
    return more === null ? "" : <BelowLine count={more} />;
  }
  return (
    <div class="flex min-h-9 shrink-0 flex-wrap items-center gap-2 border-b border-border bg-pane px-3 py-0.5 text-caption">
      <span class="text-muted">{S.appearsIn(snap.pivot.name)}</span>
      {snap.pivot.contexts.map((c) => (
        <Button label={`${contextName(c)} · ${num(c.count)}`} tone="secondary" act="chip" arg={c.tag} />
      ))}
    </div>
  );
}

export function facet(snap: Snapshot): Markup {
  const on = snap.view.collection;
  return (
    <>
      {snap.collections.map((c) => (
        <div
          class={`flex h-7 shrink-0 cursor-default items-center gap-2 rounded-control px-2 text-body ${
            on === c.id ? "bg-selected text-accent-on-soft" : "hover:bg-hover"
          }`}
          data-act="collection"
          data-arg={String(c.id)}
        >
          <span class="text-muted">
            <Icon name="folder" />
          </span>
          <span class="flex-1 truncate">{c.title}</span>
          <Count value={c.count} />
        </div>
      ))}
    </>
  );
}

// ---- List ---------------------------------------------------------------------------------------

/// The header path; a crumb with `open` opens that tag ("" is the root) (D41). The root alone has none.
function crumbs(snap: Snapshot): { label: string; open?: string; act?: string }[] {
  const v = snap.view;
  const root = { label: "root", open: "" };
  if (snap.pivot !== null) {
    const { path } = snap.pivot;
    const names = pivotNames(snap.pivot);
    return [
      root,
      ...names.map((label, i) => ({
        label: i === 0 ? S.pivotGroup(label) : label,
        open: i < path.length ? JSON.stringify(path.slice(0, i)) : undefined,
        act: "pivot",
      })),
    ];
  }
  if (v.mode === "inbox") return [{ label: NAV.inbox }];
  if (v.tag === null) return [];
  const above: string[] = [];
  for (let tag = parentPath(v.tag); tag !== null; tag = parentPath(tag)) above.unshift(tag);
  return [root, ...tagSegments(v.tag).map((label, i) => ({ label, open: above[i] }))];
}

/// The tree view lists the shown tag's whole subtree (view.subtree-mode).
export function subtreeShown(snap: Snapshot): boolean {
  return snap.view.mode === "tree" && snap.view.tag !== null && snap.view.subtree;
}

export function head(snap: Snapshot, ui: Ui): Markup {
  const path = crumbs(snap);
  const tree = snap.view.mode === "tree";
  const leaf = tree && snap.view.tag !== null;
  // With no place selected, every bookmark is listed and there is no level to switch (D146).
  const place = leaf || (tree && snap.view.root);
  const alone = !tree && !canSaveQuery(snap) && !snap.query_error;
  return (
    <>
      {path.map((segment, index) => (
        <>
          {index > 0 ? <span class="shrink-0 text-dim">/</span> : ""}
          {/* Every crumb but the current tag is a drop target; `root` is the top level (D48, D58). */}
          <span
            class={`flex items-baseline gap-2 whitespace-nowrap rounded-control ${index === path.length - 1 ? "min-w-0" : "shrink-0"} ${
              segment.open !== undefined && ui.drop?.tag === segment.open ? `bg-accent-soft ring-2 ${ui.drop.copy ? "ring-ok" : "ring-accent"}` : ""
            }`}
            data-drop={segment.open === undefined || snap.view.mode !== "tree" ? undefined : index === 0 ? "root" : "tag"}
            data-arg={index > 0 ? segment.open : undefined}
          >
            {segment.open !== undefined
              ? <button type="button" class={`text-title text-muted hover:text-text ${index > 0 ? "max-w-40 truncate" : ""}`} title={index > 0 && segment.act === undefined ? segment.open : undefined} data-act={segment.act ?? "crumb"} data-arg={segment.open}>{segment.label}</button>
              : <span class={index === path.length - 1 ? "truncate text-title font-semibold" : "text-title text-muted"} title={leaf ? snap.view.tag ?? undefined : undefined}>{segment.label}</span>}
          </span>
        </>
      ))}
      {/* 只列這層 lists no bookmark at the root. */}
      {place && !leaf && !snap.view.subtree
        ? ""
        : <span class="shrink-0 whitespace-nowrap text-caption text-muted">{S.bookmarks(snap.list.length)}</span>}
      <span class="flex-1" />
      {canSaveQuery(snap) ? <Button label={S.saveQuery} tone="secondary" act="save_query" /> : ""}
      {snap.query_error
        ? <span class="text-caption text-danger">{snap.query_error}</span>
        : place
        ? (
          <Segmented
            options={[{ key: "off", label: S.subtreeOff }, { key: "on", label: S.subtreeOn }]}
            active={snap.view.subtree ? "on" : "off"}
            act="subtree"
          />
        )
        : ""}
      {/* It names the order when it stands alone, and is an icon beside another control. */}
      {snap.list.length > 0 ? <SortButton sort={ui.sort} label={alone} /> : ""}
    </>
  );
}

/// What a saved query keeps of the view (D134).
export function shownFilter({ view: v }: Snapshot): SavedFilter {
  return { q: v.query, in: (v.mode === "tree" ? v.tag : null) ?? undefined, text: v.text, exact: v.exact };
}

/// A saved query in words: the place, the keywords, the text.
export function filterText(f: SavedFilter): string {
  const text = f.text?.trim() ? [S.textRow(f.text.trim()), f.exact ? S.exact : ""] : [];
  return [f.in, f.q?.trim(), ...text].filter(Boolean).join(" · ");
}

/// Keywords that read, or a text, can be saved from the one view.
export function canSaveQuery(snap: Snapshot): boolean {
  return snap.can_edit && (snap.view.query.trim() !== "" || snap.view.text.trim() !== "") && snap.query_error === null &&
    snap.view.mode === "tree";
}

/// Why the list is empty, and what to do next (page 41).
export function empty(snap: Snapshot, size?: "phone"): Markup {
  const v = snap.view;
  if (snap.total === 0) return <EmptyState size={size} icon="tree" title={S.noBookmarks}>{S.noBookmarksBody}</EmptyState>;
  if (v.query.trim() !== "" || v.text.trim() !== "") {
    const clear = <Button label={S.clearFilters} tone="secondary" act="clear_filters" />;
    return <EmptyState size={size} icon="search" title={S.noMatch} action={clear}>{S.noMatchBody(v.mode === "tree" ? v.tag : null)}</EmptyState>;
  }
  if (v.collection !== null) {
    const title = snap.collections.find((c) => c.id === v.collection)?.title ?? String(v.collection);
    const off = <Button label={S.allCollections} tone="secondary" act="collection" arg={String(v.collection)} />;
    return <EmptyState size={size} icon="folder" title={S.noMatch} action={off}>{S.noMatchCollection(title)}</EmptyState>;
  }
  if (v.mode === "pivot") {
    const here = JSON.stringify(snap.pivot?.path);
    const row = snap.pivot?.rows.find((r) => JSON.stringify(r.path) === here);
    return row !== undefined && row.count > 0
      ? <EmptyState size={size} icon="tree" title={S.emptyParent}>{S.emptyParentBody}</EmptyState>
      : <EmptyState size={size} icon="tag" title={S.emptyTag}>{S.emptyTagBody}</EmptyState>;
  }
  if (v.mode === "inbox") return <EmptyState size={size} icon="check" title={S.inboxEmpty}>{S.inboxEmptyBody}</EmptyState>;
  if (v.mode === "tree" && v.tag !== null) {
    const row = snap.tree.find((r) => r.path === v.tag);
    return row !== undefined && row.count > 0
      ? <EmptyState size={size} icon="tree" title={S.emptyParent}>{S.emptyParentBody}</EmptyState>
      : <EmptyState size={size} icon="tag" title={S.emptyTag}>{S.emptyTagBody}</EmptyState>;
  }
  return <EmptyState size={size} icon="tree" title={S.noTagsYet}>{S.noTagsYetBody}</EmptyState>;
}

function dropState(ui: Ui, path: string): RowState | null {
  return ui.drop?.tag === path ? (ui.drop.copy ? "dropCopy" : "dropMove") : null;
}

/// The list cursor's folder row (D42), or -1 when the cursor is on a bookmark.
export function folderAt(snap: Snapshot, ui: Ui): number {
  return ui.folder === null || ui.unselected ? -1 : snap.folders.findIndex((r) => r.path === ui.folder);
}

/// The rows from `start` to `end` (exclusive) of the folders then the bookmarks; the list renders
/// only what is in view.
export function rows(snap: Snapshot, ui: Ui, start: number, end: number): Markup {
  const folders = snap.folders.length;
  const onFolder = folderAt(snap, ui) >= 0;
  const at = onFolder || ui.unselected ? -1 : cursor(snap);
  const focus = ui.pane === "list" && !ui.typing && ui.picker === null;
  const from = Math.max(0, start - folders);
  return (
    <>
      {snap.folders.slice(Math.min(start, folders), Math.min(end, folders)).map((r) => {
        const drop = dropState(ui, r.path);
        return (
          <FolderRow
            name={r.name}
            count={r.count}
            title={r.description ?? undefined}
            state={drop ??
              (r.path === ui.folder && !ui.unselected ? (focus ? "focus" : "selected") : ui.picked.has(r.path) ? "selected" : "default")}
            dropLabel={drop === null ? undefined : ui.drop?.copy ? copyLabel(ui) : S.dropMove}
            draggable={snap.can_edit}
            act="folder"
            arg={r.path}
          />
        );
      })}
      {snap.list.slice(from, Math.max(0, end - folders)).map((b, i) => (
        <BookmarkRow
          bookmark={{ title: b.title || b.link, domain: domainOf(b), tags: b.tags, date: shortDate(b.created, ui.now) }}
          state={from + i === at ? (focus ? "focus" : "selected") : "default"}
          checkbox={snap.view.mode === "inbox"}
          checked={ui.checked.has(b._id)}
          draggable={snap.can_edit}
          under={snap.under[from + i]?.join(", ") || undefined}
          chip="chip"
          act="row"
          arg={String(b._id)}
        />
      ))}
    </>
  );
}

/// What an operation acts on: the checked bookmarks in list order, else the cursor row.
export function targets(snap: Snapshot, ui: Ui): number[] {
  if (ui.checked.size > 0) return snap.list.filter((b) => ui.checked.has(b._id)).map((b) => b._id);
  const b = current(snap, ui);
  return b === undefined ? [] : [b._id];
}

// ---- Detail ---------------------------------------------------------------------------------------

/// The link when it is http or https, else null: a `javascript:` link must never get an href or
/// be opened, since the token lives in this origin (spec §9).
export function safeLink(link: string): string | null {
  try {
    const { protocol } = new URL(link);
    return protocol === "http:" || protocol === "https:" ? link : null;
  } catch {
    return null;
  }
}

export function detail(snap: Snapshot, ui: Ui): Markup | "" {
  // Folder rows picked (D55): the panel counts what the drag, menu and keys act on.
  if (ui.picked.size > 0) {
    return (
      <>
        <span class="text-title font-semibold">{S.picked(ui.picked.size, ui.checked.size)}</span>
        <span class="text-caption text-muted">{S.pickedNote}</span>
      </>
    );
  }
  const f = ui.folder === null || ui.unselected ? undefined : snap.folders.find((r) => r.path === ui.folder);
  // On a folder row (D42) the panel shows that tag, not the bookmark under the core cursor (D49).
  if (f !== undefined) {
    return (
      <>
        <span class="truncate text-title font-semibold">{f.name}</span>
        <span class="break-all text-caption text-muted">{f.path}</span>
        <span class="text-caption text-muted">{S.bookmarks(f.count)}</span>
        <ShownField label={S.describeLabel} value={f.description ?? undefined} placeholder={S.none} />
      </>
    );
  }
  const b = current(snap, ui);
  // The panel shows what its buttons and T act on: the checked rows unless they are just this one.
  if (ui.checked.size > 0 && !(ui.checked.size === 1 && b !== undefined && ui.checked.has(b._id))) {
    return selection(snap, targets(snap, ui).length);
  }
  if (b === undefined) return "";
  const href = safeLink(b.link);
  const box = "flex h-8 items-center truncate rounded-control border border-border bg-pane px-2.5 text-body";
  const collection = snap.collections.find((c) => c.id === b.collection)?.title ?? String(b.collection);
  const owner = String(b._id);
  const open = href === null ? "" : (
    <a class="text-caption text-accent hover:underline" href={href} target="_blank" rel="noopener noreferrer">
      {S.open}
    </a>
  );
  return (
    <>
      <span class="text-title font-semibold">{S.bookmark}</span>
      {snap.can_edit ? <EditField id="edit-title" label={S.title} value={b.title} owner={owner} /> : (
        <ShownField label={S.title} value={b.title} />
      )}
      {snap.can_edit
        ? (
          <div class="flex w-full flex-col gap-1">
            <EditField id="edit-link" label={S.url} value={b.link} owner={owner} />
            {open}
          </div>
        )
        : (
          <div class="flex w-full flex-col gap-1">
            <span class="text-caption font-medium text-muted">{S.url}</span>
            {href === null ? <span class={`${box} text-muted`}>{b.link}</span> : (
              <a class={`${box} text-accent hover:underline`} href={href} target="_blank" rel="noopener noreferrer">
                {b.link}
              </a>
            )}
          </div>
        )}
      <TagsField label={S.tags} tags={b.tags} empty={S.noTags} add={S.tagAdd} readOnly={!snap.can_edit} chip="chip" />
      {snap.can_edit
        ? <EditField id="edit-note" label={S.note} value={b.note} owner={owner} placeholder={S.none} multiline />
        : <ShownField label={S.note} value={b.note} placeholder={S.none} />}
      {b.excerpt
        ? (
          <div class="flex flex-col gap-1">
            <span class="text-caption font-medium text-muted">{S.excerpt}</span>
            <span class="text-caption text-muted">{b.excerpt}</span>
          </div>
        )
        : ""}
      <span class="text-caption text-muted">{S.collectionAt(collection, shortDate(b.created, ui.now))}</span>
      <span class="flex-1" />
      <div class="flex flex-wrap gap-2">
        <Button label={S.save} tone="primary" state={snap.can_edit ? "default" : "disabled"} act="save_edit" />
        {removeButton(snap)}
        <Button label={S.delete} tone="danger" state={snap.can_edit ? "default" : "disabled"} act="delete_selected" />
      </div>
    </>
  );
}

/// 移除「tag」 beside 儲存 and 刪除 at a tag, the same as Del (D59); named by the tag's last segment,
/// cut to 12 characters so the button row keeps to the panel's width.
function removeButton(snap: Snapshot): Markup | "" {
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  if (tag === null) return "";
  const leaf = [...(tagSegments(tag).at(-1) ?? "")];
  const name = leaf.length > 12 ? `${leaf.slice(0, 11).join("")}…` : leaf.join("");
  return <Button label={PHONE.remove(name)} tone="secondary" state={snap.can_edit ? "default" : "disabled"} act="remove_selected" />;
}

/// The multi-select summary (page 21): what tagging does, and the two operations.
function selection(snap: Snapshot, n: number): Markup {
  const state = snap.can_edit ? "default" : "disabled";
  return (
    <>
      <span class="text-title font-semibold">{S.selected(n)}</span>
      <span class="text-caption text-muted">{S.selectedNote}</span>
      <div class="flex flex-wrap gap-2">
        <Button label={S.addTags} icon="tag" tone="primary" state={state} act="open_picker" />
        {removeButton(snap)}
        <Button label={S.delete} tone="danger" state={state} act="delete_selected" />
      </div>
    </>
  );
}

// ---- Health (page 25, read parts) ---------------------------------------------------------------

/// How many tags Clean up empty tags removes: one empty-tag finding each.
export function emptyTags(snap: Snapshot): number {
  return snap.health?.findings.filter((f) => f.finding.check === "empty_tag").length ?? 0;
}

export function health(snap: Snapshot, ui: Ui): Markup {
  const h = snap.health;
  const findings = h?.findings ?? [];
  return (
    <>
      <div class="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
        <span class="text-title font-semibold">{NAV.health}</span>
        <span class="flex-1" />
        <span class="text-caption text-muted">{S.findings(findings.length)}</span>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto" data-scroll="health">
        {findings.length === 0
          ? <EmptyState icon="check" title={S.noFindings}>{S.noFindingsBody}</EmptyState>
          : findings.map((f, i) => {
            const o = f.finding.offer;
            return (
              <div class="flex h-10 shrink-0 items-center gap-3 border-b border-border px-3">
                <span class="w-40 shrink-0 truncate text-caption font-medium text-muted">
                  {i === 0 || findings[i - 1].check !== f.check ? f.check : ""}
                </span>
                <div class="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                  {f.finding.tags.map((tag) => <TagChip path={tag} />)}
                  {f.note ? <span class="truncate text-caption text-muted">{f.note}</span> : ""}
                  {f.finding.tags.length === 0 && !f.note ? <span class="truncate text-caption text-muted">{f.finding.label}</span> : ""}
                </div>
                {f.finding.check === "empty_tag" && findings[i - 1]?.finding.check !== "empty_tag"
                  ? (
                    <Button
                      label={S.cleanupAll(emptyTags(snap))}
                      tone="secondary"
                      state={snap.can_edit ? "default" : "disabled"}
                      act="cleanup"
                    />
                  )
                  : ""}
                <Button
                  label={f.action}
                  tone="secondary"
                  state={o.offer === "view" || snap.can_edit ? "default" : "disabled"}
                  act="offer"
                  arg={String(i)}
                />
              </div>
            );
          })}
      </div>
    </>
  );
}

// ---- Settings (page 25) -------------------------------------------------------------------------

/// The 語言 choices, 跟瀏覽器 first (key ""), naming what it resolves to on this device; each
/// language in its own writing.
export function langChoices(): { key: string; label: string }[] {
  return [
    { key: "", label: S.followBrowser(LANG_NAMES[browserLang(navigator.languages ?? [])]) },
    ...LANGS.map((l) => ({ key: l, label: LANG_NAMES[l] })),
  ];
}

/// The 主題 choices, 跟系統 first (key "").
export function themeChoices(): { key: string; label: string }[] {
  return [{ key: "", label: S.followSystem }, { key: "light", label: S.light }, { key: "dark", label: S.dark }];
}

export function settings(snap: Snapshot, ui: Ui): Markup {
  const online = snap.online && snap.auth === "set";
  const used = snap.catalog_used;
  return (
    <div class="grid min-h-0 flex-1 grid-cols-2 content-start gap-4 overflow-y-auto p-6" data-scroll="settings">
      <SettingsGroup title={S.sectionLook}>
        <label class="flex w-full flex-col gap-1">
          <span class="text-caption font-medium text-muted">{S.language}</span>
          <span class={INPUT_FRAME}>
            <select id="set-lang" class="min-w-0 flex-1 bg-transparent outline-none">
              {langChoices().map((c) => <option value={c.key} selected={c.key === (snap.settings.lang ?? "")}>{c.label}</option>)}
            </select>
          </span>
        </label>
        <div class="flex flex-col gap-1">
          <span class="text-caption font-medium text-muted">{S.theme}</span>
          <Segmented options={themeChoices()} active={snap.settings.theme ?? ""} act="set_theme" />
        </div>
        <span class="text-caption text-muted">{S.lookNote}</span>
      </SettingsGroup>
      <SettingsGroup title={S.sectionConnection}>
        {snap.auth === "missing" || ui.replacingToken
          ? (
            <>
              <TokenInput error={ui.tokenError} />
              <div>
                <Button label={S.tokenSave} tone="primary" act="save_token" />
              </div>
            </>
          )
          : (
            <>
              <ShownField label={S.token} value={"•".repeat(24)} message={S.tokenSaved} />
              <div>
                <Button label={S.tokenReplace} tone="secondary" act="replace_token" />
              </div>
            </>
          )}
      </SettingsGroup>
      <SettingsGroup title={S.sectionCache}>
        <dl class="grid grid-cols-2 gap-y-1 text-body">
          <dt class="text-muted">{S.bookmark}</dt>
          <dd class="tabular-nums">{num(snap.total)}</dd>
          <dt class="text-muted">{S.lastPull}</dt>
          <dd>{when(snap.sync.lastPull, ui.now)}</dd>
          <dt class="text-muted">{S.lastDelta}</dt>
          <dd>{when(snap.sync.lastDelta, ui.now)}</dd>
          <dt class="text-muted">{S.lastReconcile}</dt>
          <dd>{when(snap.sync.lastReconcile, ui.now)}</dd>
        </dl>
        <div class="flex flex-wrap gap-2">
          <Button label={S.syncNow} tone="secondary" state={online ? "default" : "disabled"} act="sync_now" />
          <Button
            label={S.reconcile(snap.reconcile_calls)}
            tone="secondary"
            state={online ? "default" : "disabled"}
            act="reconcile_now"
          />
        </div>
      </SettingsGroup>
      <SettingsGroup title={S.sectionCatalog}>
        <span class="text-body">{S.catalogSpace(used, snap.catalog_limit)}</span>
        <Meter percent={(used * 100) / Math.max(1, snap.catalog_limit)} />
        <span class="text-caption text-muted">{S.catalogNote}</span>
      </SettingsGroup>
      <SettingsGroup title={S.sectionExport}>
        <span class="text-caption text-muted">{S.exportNote(exportName(ui.now))}</span>
        <div>
          <Button label={S.exportJson} tone="secondary" state={snap.auth === "set" ? "default" : "disabled"} act="export" />
        </div>
      </SettingsGroup>
      <SettingsGroup title={S.sectionHealth}>
        <label class="flex w-full flex-col gap-1">
          <span class="text-caption font-medium text-muted">{S.maxDepth}</span>
          <span class={INPUT_FRAME}>
            <input
              id="max-depth"
              type="number"
              min="1"
              max="12"
              class="min-w-0 flex-1 bg-transparent outline-none"
              value={String(snap.view.max_depth)}
              data-key="set_max_depth"
            />
          </span>
          <span class="text-caption text-muted">{S.maxDepthNote}</span>
        </label>
      </SettingsGroup>
      <SettingsGroup title={S.sectionAbout}>
        <span class="text-body">{S.about(ui.version)}</span>
        <span class="text-caption text-muted">{S.build(ui.stamp)}</span>
        <a class="self-start text-caption text-accent hover:underline" href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          {S.privacy}
        </a>
      </SettingsGroup>
      <SettingsGroup title={S.sectionSignOut}>
        <span class="text-caption text-muted">{S.signOutNote}</span>
        <div>
          <Button label={S.signOut} tone="danger" act="ask_sign_out" />
        </div>
      </SettingsGroup>
    </div>
  );
}

// ---- Layers: dialogs, the popup, toasts and batch progress ---------------------------------------
// Three regions, so a toast or a progress step never replaces a dialog's or the picker's input.

export function toasts(snap: Snapshot, ui: Ui): Markup | "" {
  const list = ui.toasts.map((t) => (
    <Toast tone={t.tone}>
      {t.text}
      {t.action === undefined ? "" : (
        <button
          type="button"
          class="pointer-events-auto font-semibold underline underline-offset-2"
          data-act={t.action.undo ? "undo" : "redo"}
          data-arg={String(t.action.record)}
        >
          {t.action.label}
        </button>
      )}
    </Toast>
  ));
  if (snap.batch !== null) {
    // Phone (page 43): no status line, so a rate-limit wait rides on the batch's toast.
    const wait = ui.phone && snap.online && snap.status?.tone === "warn" ? ` · ${snap.status.text}` : "";
    list.push(<Toast tone={snap.batch.failed ? "danger" : "info"}>{snap.batch.text + wait}</Toast>);
  }
  if (list.length === 0) return "";
  // Phone: above the tab bar, or at the top while a sheet or dialog covers the bottom.
  const bottom = !ui.phone
    ? "bottom-11"
    : ui.dialog !== null || ui.picker !== null
    ? "top-2 mt-[env(safe-area-inset-top)]"
    : "bottom-18 mb-[env(safe-area-inset-bottom)]";
  return <div class={`pointer-events-none absolute inset-x-0 ${bottom} z-30 flex flex-col items-center gap-2`}>{list}</div>;
}

/// The picker's frame (its chips and options are the regions below), or the tag menu.
export function popup(snap: Snapshot, ui: Ui): Markup | "" {
  const p = ui.picker;
  if (p !== null) {
    const target = p.mode === "move"
      ? S.moveTarget(p.tag ?? "")
      : p.mode === "merge"
      ? S.mergeTarget(p.tag ?? "")
      : p.mode === "form"
      ? S.addTagsTarget
      : p.mode === "group"
      ? (p.copy ? S.groupLinkTarget : S.groupMoveTarget)(S.picked(p.group?.folders.length ?? 0, p.group?.ids.length ?? 0))
      : p.mode === "retag"
      ? PHONE.retagTarget(p.ids.length === 1 ? (snap.list.find((b) => b._id === p.ids[0])?.title ?? "") : S.bookmarks(p.ids.length), p.tag ?? "")
      : S.pickerTarget(p.ids.length);
    return (
      <TagPicker
        target={target}
        placeholder={S.pickerPlaceholder}
        top={p.top}
        left={p.left}
        raised={p.mode === "form"}
      />
    );
  }
  const m = ui.menu;
  if (m === null) return "";
  return <Menu items={menuItems(snap, ui)} title={menuTitle(snap, m)} highlighted={m.highlighted} top={m.top} left={m.left} width={m.kind === "sort" ? "w-40" : undefined} />;
}

function menuTitle(snap: Snapshot, m: MenuOn): string {
  if (m.kind === "sort") return "";
  if (m.kind === "tag") return S.menuTitle(m.tag, snap.tree.find((r) => r.path === m.tag)?.count ?? 0);
  if (m.kind === "keyword" || m.kind === "saved") return m.name;
  if (m.kind === "group") return S.picked(m.group.folders.length, m.group.ids.length);
  if (m.ids.length > 1) return S.bookmarks(m.ids.length);
  const b = snap.list.find((x) => x._id === m.ids[0]);
  return b === undefined ? "" : b.title || b.link;
}

/// The sort menu's rows, desktop and phone (pages 29, 37).
export function sortItems(ui: Ui): { key: string; label: string; checked: boolean }[] {
  return SORTS.map((key) => ({ key, label: S.sorts[key], checked: key === ui.sort }));
}

/// The group a keyword is in; one no tag carries any more shows only as a chip.
export function keywordMark(snap: Snapshot, name: string): Mark {
  return (snap.keywords.find((k) => k.name === name) ?? snap.chips.find((c) => c.plain && c.name === name))?.mark ?? "none";
}

/// What a keyword's menu edits (D146): the name in every tag, and the plain tag of that name.
export function keywordEdits(snap: Snapshot, name: string, off: boolean) {
  const row = snap.keywords.find((k) => k.name === name);
  if (row === undefined) return [];
  return [
    "separator" as const,
    { key: "rename_all", label: S.renameEverywhere(row.tags), disabled: off },
    ...(row.plain === null ? [] : [
      { key: "describe", label: S.menuDescribePlain, disabled: off },
      { key: "delete", label: S.menuDeletePlain, tone: "danger" as const, disabled: off },
    ]),
  ];
}

/// The desktop menu's rows. A tag (page 23): Paste is disabled with nothing cut or copied. A
/// keyword (D39, D134): its group, and out of it; a chip has its × for that (D141). Bookmarks (D39): what their keys
/// do, Move and Remove only at a tag, and for one bookmark an entry per tag chip doing what the
/// chip's click does (D38).
export function menuItems(snap: Snapshot, ui: Ui): MenuItem[] {
  const m = ui.menu;
  if (m === null) return [];
  if (m.kind === "sort") return sortItems(ui);
  if (m.kind === "keyword") {
    const mark = keywordMark(snap, m.name);
    return [
      { key: "include", label: S.groupItems.include, checked: mark === "include" },
      { key: "any", label: S.groupItems.any, checked: mark === "any" },
      { key: "exclude", label: S.groupItems.exclude, checked: mark === "exclude" },
      ...(m.chip ? [] : [
        "separator" as const,
        { key: "none", label: PHONE.takeOut, disabled: mark === "none" },
        "separator" as const,
        { key: "pivot", label: S.pivotMenu(m.name) },
        ...keywordEdits(snap, m.name, !snap.can_edit),
      ]),
    ];
  }
  if (m.kind === "saved") {
    const off = !snap.can_edit;
    return [
      { key: "rename", label: S.menuRename, shortcut: "F2", disabled: off },
      { key: "update", label: S.updateQuery, disabled: off || !canSaveQuery(snap) },
      "separator",
      { key: "delete", label: S.deleteQuery, tone: "danger", disabled: off },
    ];
  }
  if (m.kind === "group") {
    // Several picks (D55): what all of them can do; delete only for folders alone.
    return [
      { key: "move", label: S.menuMove },
      { key: "link", label: PHONE.copyTo },
      "separator",
      { key: "cut", label: S.menuCut, shortcut: "⌘X" },
      { key: "copy", label: S.menuCopy, shortcut: "⌘C" },
      ...(m.group.ids.length === 0
        ? ["separator" as const, { key: "delete", label: S.menuDeleteTag, tone: "danger" as const }]
        : []),
    ];
  }
  if (m.kind === "bookmark") {
    const off = !snap.can_edit;
    const tag = snap.view.mode === "tree" ? snap.view.tag : null;
    const one = m.ids.length === 1 ? snap.list.find((x) => x._id === m.ids[0]) : undefined;
    const at = tag !== null && (snap.view.subtree || m.ids.every((id) => snap.list.find((x) => x._id === id)?.tags.includes(tag)));
    const chips: MenuItem[] = (one?.tags ?? []).map((t) => ({
      key: `chip:${t}`,
      label: placed(t) ? S.chipOpen(t) : S.chipFilter(tagSegments(t)[0]),
    }));
    return [
      { key: "open", label: S.menuOpen, shortcut: "Enter", disabled: one === undefined },
      { key: "edit", label: PHONE.edit, shortcut: "E", disabled: off || one === undefined },
      "separator",
      ...(at ? [{ key: "retag", label: PHONE.moveTo, disabled: off }] : []),
      { key: "add", label: PHONE.addTag, shortcut: "T", disabled: off },
      ...(at && tag !== null ? [{ key: "remove", label: PHONE.remove(tag), shortcut: "Del", disabled: off }] : []),
      ...(chips.length > 0 ? ["separator" as const, ...chips] : []),
      "separator",
      { key: "delete", label: PHONE.deleteBookmark, shortcut: "⌘⌫", tone: "danger", disabled: off },
    ];
  }
  return [
    { key: "rename", label: S.menuRename, shortcut: "F2" },
    { key: "move", label: S.menuMove },
    { key: "merge", label: S.menuMerge },
    { key: "describe", label: S.menuDescribe },
    { key: "create", label: S.menuCreateChild },
    "separator",
    { key: "cut", label: S.menuCut, shortcut: "⌘X" },
    { key: "copy", label: S.menuCopy, shortcut: "⌘C" },
    { key: "paste", label: S.menuPaste, shortcut: "⌘V", disabled: ui.clip === null },
    "separator",
    { key: "delete", label: S.menuDeleteTag, shortcut: "⌫", tone: "danger" },
  ];
}

/// A ⇧-drop of bookmarks only adds a tag (加 tag); with a tag or child tags in it, it links (D60).
function copyLabel(ui: Ui): string {
  return ui.drag?.what === "bookmarks" || (ui.drag?.what === "group" && ui.drag.group.folders.length === 0) ? S.dropAdd : S.dropCopy;
}

export function pickerChips(ui: Ui): Markup | "" {
  return ui.picker === null ? "" : <PickerChips chosen={ui.picker.chosen} />;
}

export function pickerOptions(ui: Ui): Markup | "" {
  const p = ui.picker;
  if (p === null) return "";
  return (
    <PickerOptions options={p.options} highlighted={p.highlighted} createLabel={S.pickerCreate} topLabel={S.topLevel} />
  );
}

export function layer(snap: Snapshot, ui: Ui): Markup {
  const d = ui.dialog;
  return (
    <>
      {d === null || ("host" in d && d.host === "edit") ? "" : "host" in d && d.host === "add"
        ? <AddDialog snap={snap} d={d} />
        : "host" in d && d.host === "bookmarks"
        ? <BookmarksDialog ui={ui} d={d} />
        : "host" in d && d.host !== "sign_out"
        ? <TextDialog snap={snap} d={d} />
        : "host" in d
        ? (
          <Dialog
            title={S.signOutTitle}
            actions={
              <>
                <Button label={S.cancel} tone="secondary" act="dismiss" autofocus />
                <Button label={S.signOutConfirm} tone="danger" act="confirm" />
              </>
            }
          >
            <span>{S.signOutBody}</span>
          </Dialog>
        )
        : (
          <Dialog
            title={d.title}
            dialogKey={String(d.id)}
            unasked={d.unasked}
            actions={
              <>
                <Button label={d.cancel} tone="secondary" act="dismiss" autofocus={d.danger && !d.unasked} />
                <Button
                  label={d.confirm}
                  tone={d.danger ? "danger" : "primary"}
                  act="confirm"
                  autofocus={!d.danger && !d.unasked}
                />
              </>
            }
          >
            {d.tags.length > 0
              ? <div class="flex flex-wrap items-center gap-1">{d.tags.map((t) => <TagChip path={t} />)}</div>
              : ""}
            {d.lines.map((l) => <span>{l}</span>)}
            {d.note === null ? "" : <CallNote>{d.note}</CallNote>}
          </Dialog>
        )}
    </>
  );
}

/// The add form (page 22): URL, optional title, tags (none: the Inbox), collection (default
/// Unsorted). Enter in a field adds; Esc cancels.
function AddDialog(props: { snap: Snapshot; d: Extract<HostDialog, { host: "add" }> }): Markup {
  const { snap, d } = props;
  const collections = [
    { id: -1, title: "Unsorted" },
    ...snap.collections.filter((c) => c.id !== -1).map((c) => ({ id: c.id, title: c.title })),
  ];
  const field = (id: string, label: string, placeholder: string, autofocus: boolean) => (
    <label class="flex w-full flex-col gap-1">
      <span class="text-caption font-medium text-muted">{label}</span>
      <span class={INPUT_FRAME}>
        <input
          id={id}
          type="text"
          autocomplete="off"
          spellcheck="false"
          class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
          placeholder={placeholder}
          data-keep="true"
          data-for="add"
          autofocus={autofocus}
        />
      </span>
    </label>
  );
  return (
    <Dialog
      title={S.addTitle}
      wide
      actions={
        <>
          <Button label={S.cancel} tone="secondary" act="dismiss" />
          <span id="add-confirm" class="contents" />
        </>
      }
    >
      {field("add-link", S.url, "https://", true)}
      <div id="add-duplicates" class="contents" />
      {field("add-title", S.addTitleLabel, S.addTitlePlaceholder, false)}
      <div id="add-tags" />
      <label class="flex w-full flex-col gap-1">
        <span class="text-caption font-medium text-muted">{S.addCollection}</span>
        <span class={INPUT_FRAME}>
          <select id="add-collection" class="min-w-0 flex-1 bg-transparent outline-none">
            {collections.map((c) => (
              <option value={String(c.id)} selected={c.id === d.collection}>{c.title}</option>
            ))}
          </select>
        </span>
      </label>
    </Dialog>
  );
}

export function addFormOf(ui: Ui): Extract<HostDialog, { host: "add" }> | null {
  const d = ui.dialog;
  return d !== null && "host" in d && d.host === "add" ? d : null;
}

/// The bookmarks the typed URL already matches (spec §8.5), shown before saving.
export function addDuplicates(ui: Ui): Markup | "" {
  const d = addFormOf(ui);
  if (d === null || d.duplicates.length === 0) return "";
  return (
    <div class="flex flex-col gap-2 rounded-control bg-warn-soft p-3">
      <span class="text-caption font-medium text-warn">{S.addDuplicates}</span>
      <div class="overflow-hidden rounded-control border border-border bg-canvas">
        {d.duplicates.map((b) => (
          <BookmarkRow
            bookmark={{ title: b.title || b.link, domain: domainOf(b), tags: b.tags, date: shortDate(b.created, ui.now) }}
          />
        ))}
      </div>
    </div>
  );
}

export function addTags(ui: Ui): Markup | "" {
  const d = addFormOf(ui);
  if (d === null) return "";
  return <TagsField label={S.tags} tags={d.tags} empty={S.addNoTags} add={S.tagAdd} remove="add_untag" open="add_picker" />;
}

export function addConfirm(ui: Ui): Markup | "" {
  const d = addFormOf(ui);
  if (d === null) return "";
  return <Button label={d.duplicates.length > 0 ? S.addAnyway : S.add} tone="primary" act="confirm" />;
}

/// A duplicate-URL finding's bookmarks; a row goes to its bookmark.
function BookmarksDialog(props: { ui: Ui; d: Extract<HostDialog, { host: "bookmarks" }> }): Markup {
  const { ui, d } = props;
  return (
    <Dialog
      title={S.duplicatesTitle}
      wide
      actions={<Button label={S.close} tone="secondary" act="dismiss" autofocus />}
    >
      <span class="text-caption text-muted">{d.label}</span>
      <div class="overflow-hidden rounded-control border border-border">
        {d.bookmarks.map((b) => (
          <button
            type="button"
            class="block w-full text-left focus:outline-none focus:ring-2 focus:ring-focus"
            data-act="goto"
            data-arg={String(b._id)}
          >
            <BookmarkRow
              bookmark={{ title: b.title || b.link, domain: domainOf(b), tags: b.tags, date: shortDate(b.created, ui.now) }}
            />
          </button>
        ))}
      </div>
      <span class="text-caption text-muted">{S.duplicatesNote}</span>
    </Dialog>
  );
}

/// The saved-query dialog's words (page 28): naming the current query, or renaming a saved one.
export function queryText(snap: Snapshot, d: Extract<HostDialog, { host: "query" }>) {
  const taken = snap.saved.find((q) => q.name === d.taken);
  return d.rename !== undefined
    ? { title: S.renameQueryTitle(d.rename), confirm: S.renameConfirm, label: S.queryName, value: d.name, note: S.queryCalls }
    : {
      title: S.saveQueryTitle,
      confirm: taken === undefined ? S.save : S.overwrite,
      label: S.queryName,
      value: d.name,
      note: taken === undefined ? `${S.queryLine(filterText(shownFilter(snap)))} · ${S.queryCalls}` : S.queryTaken(filterText(taken.query)),
    };
}

/// Rename, describe, create and saved queries: one field, Enter runs, Esc cancels.
function TextDialog(props: { snap: Snapshot; d: Extract<HostDialog, { host: "rename" | "rename_keyword" | "describe" | "create" | "query" }> }): Markup {
  const d = props.d;
  const text = d.host === "query"
    ? queryText(props.snap, d)
    : d.host === "rename"
    ? { title: S.renameTitle(d.tag), confirm: S.renameConfirm, label: S.renameLabel, value: d.name, note: S.renameNote }
    : d.host === "rename_keyword"
    ? { title: S.renameEverywhereTitle(d.keyword), confirm: S.next, label: S.renameLabel, value: d.name, note: S.renameEverywhereNote }
    : d.host === "describe"
    ? { title: S.describeTitle(d.tag), confirm: S.save, label: S.describeLabel, value: d.description, note: S.describeNote }
    : { title: S.createTitle(d.parent), confirm: S.add, label: S.createLabel, value: d.name ?? "", note: S.createNote };
  const error = d.host === "describe" ? undefined : d.error;
  return (
    <Dialog
      title={text.title}
      actions={
        <>
          <Button label={S.cancel} tone="secondary" act="dismiss" />
          <Button label={text.confirm} tone="primary" act="confirm" />
        </>
      }
    >
      <label class="flex w-full flex-col gap-1">
        <span class="text-caption font-medium text-muted">{text.label}</span>
        <span class={error === undefined ? INPUT_FRAME : INPUT_FRAME.replace(/ focus-within:\S+/g, "").replace("border-border", "border-danger ring-2 ring-danger-soft")}>
          <input
            id="dialog-input"
            type="text"
            autocomplete="off"
            spellcheck="false"
            class="min-w-0 flex-1 bg-transparent outline-none"
            value={text.value}
            autofocus
          />
        </span>
      </label>
      {error === undefined
        ? <span class="text-caption text-muted">{text.note}</span>
        : <span class="text-caption text-danger">{error}</span>}
    </Dialog>
  );
}

export function hints(snap: Snapshot, ui: Ui): Markup {
  const set = ui.picker?.mode === "form"
    ? HINTS.picker
    : ui.dialog !== null
    ? HINTS.dialog
    : ui.drag !== null
    ? HINTS.drag
    : ui.menu !== null
    ? HINTS.menu
    : ui.picker !== null
    ? ui.picker.mode === "add" ? HINTS.picker : HINTS.pickOne
    : ui.typing
    ? ui.suggest !== null ? HINTS.suggest : HINTS.query
    : ui.editing
    ? HINTS.edit
    : ui.screen === "settings"
    ? HINTS.settings
    : snap.view.mode === "health"
    ? HINTS.health
    : ui.pane === "tree"
    ? snap.view.mode === "pivot" ? HINTS.pivot : snap.can_edit ? HINTS.treeEdit : HINTS.tree
    : ui.pane === "keywords"
    ? ui.keyword === null && ui.level !== null ? HINTS.level : HINTS.keywords
    : snap.can_edit && folderAt(snap, ui) >= 0
    ? HINTS.listFolder
    : snap.can_edit
    ? snap.view.mode === "tree" && snap.view.tag !== null ? HINTS.listSubtree : HINTS.listEdit
    : HINTS.list;
  return <KeyHints hints={bodyKind(snap, ui) === "connect" ? [] : set} />;
}
