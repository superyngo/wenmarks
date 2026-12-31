// The web host (spec §3.2): turns each gesture into one intent, renders the snapshot, and runs the
// effects: requests one at a time through the limiter (spec §7.4), cache writes to IndexedDB
// (spec §6), toasts and dialogs. It keeps no data of its own; `Ui` is only what is focused and
// shown.
import init, { Session } from "../pkg/wenmarks_ffi.js";
import "./failed.ts";
import * as http from "./http.ts";
import * as synclog from "./synclog.ts";
import * as idb from "./idb.ts";
import { Limiter } from "./limiter.ts";
import * as R from "./render.tsx";
import * as P from "./phone.tsx";
import { Button, INPUT_FRAME, parentPath, placed, tagSegments } from "./ui/parts.tsx";
import { Icon } from "./ui/icon.tsx";
import type { Markup } from "@app/jsx/jsx-runtime";
import { type Sort, sorted, SORTS } from "./sort.ts";
import { APP_NAME, browserLang, S, setLang } from "./strings.ts";
import type { Bookmark, Completion, Effect, Intent, Lang, Mark, Op, RequestEffect, Settings, Snapshot, Tone } from "./types.ts";

declare const __VERSION__: string;
declare const __STAMP__: string;

/// Spec §7.2: a delta every 5 minutes while visible is the core's call; the host only ticks.
const TICK_MS = 5_000;
const TOAST_MS = 4_000;
/// A toast with a 復原 or 重做 button stays long enough to reach it (D46).
const ACTION_TOAST_MS = 8_000;
const QUERY_DEBOUNCE_MS = 200;
const PICKER_OPTIONS = 8;
/// More than an account has: for a search whose hits are filtered afterwards.
const ALL_TAGS = 100_000;
/// Keywords the search box offers at most, and the least width of its text while chips are in it (D134).
const SUGGESTIONS = 8;
const TEXT_MIN = 140;
/// Duplicates the add form lists at most (page 22 shows one).
const ADD_DUPLICATES = 3;

const ui: R.Ui = {
  screen: "main",
  pane: "list",
  typing: false,
  checked: new Set(),
  picked: new Set(),
  anchor: null,
  folder: null,
  unselected: false,
  editing: false,
  picker: null,
  menu: null,
  clip: null,
  drag: null,
  drop: null,
  toasts: [],
  dialog: null,
  replacingToken: false,
  homeHint: !(matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)),
  tokenError: null,
  version: __VERSION__,
  stamp: __STAMP__,
  now: Date.now(),
  phone: false,
  keyword: null,
  level: null,
  foldedLevels: [],
  rootFolded: false,
  suggest: null,
  moreChips: false,
  aside: null,
  keywordSheet: false,
  shown: P.PHONE_PAGE,
  sort: "newest",
  selecting: false,
  finding: null,
  phoneMenu: null,
  settingsPage: null,
};
/// The phone layout's media query (M4.0 handoff).
const NARROW = matchMedia("(max-width: 700px)");
/// 跟系統 (spec §8.10): followed live while the page is open.
const DARK = matchMedia("(prefers-color-scheme: dark)");
/// The last applied settings (spec §6), so the next start paints in them before the cache loads.
const PREFS = "wenmarks.prefs";
/// Side tree and detail panel: open and width, per device (D36).
const LAYOUT = "wenmarks.layout";
type Side = "side" | "detail";
const PANES = { side: { min: 180, max: 400, base: 240 }, detail: { min: 260, max: 520, base: 340 } };
/// The list keeps this much between the panels.
const LIST_MIN = 480;
/// 只列這層 / 含子 tag and 模糊 / 精確, per device (D134).
const VIEW = "wenmarks.view";
/// The folding sections of the side panel (pages 10 and 12, D121). `tags` holds the Tag tree, or the
/// pivot. `height` is one the owner dragged; without it the tags and the keywords share what is left,
/// and the others are as high as their rows.
const SECTIONS = ["tags", "keywords", "saved", "facet"] as const;
type Section = typeof SECTIONS[number];
const SECTION_BODY = { tags: "side", keywords: "keywords", saved: "saved", facet: "facet" };
/// Its divider, its heading and the space under its rows; then with three rows, and with six.
const SECTION_FRAME = 37;
const SECTION_MIN = SECTION_FRAME + 88;
const SECTION_MAX = SECTION_FRAME + 178;
/// The destinations above them: two rows and a half, so the cut one shows there is more, and all three.
const NAV_MIN = 82;
const NAV_MAX = 104;
type Layout = Record<Side, { open: boolean; width: number }> & {
  sections: Record<Section, { open: boolean; height: number | null }>;
  /// The dragged height of the destinations; without it all of them show (D132).
  nav: number | null;
  /// The folded levels of the keyword list (D133), by number.
  levels: number[];
};
const layout = loadLayout();
ui.foldedLevels = layout.levels;

function loadLayout(): Layout {
  const kept = localStorage.getItem(LAYOUT);
  // The one view starts with these two folded; a device that kept its layout goes on as it was (D134).
  const open = kept !== null;
  const l: Layout = {
    side: { open: true, width: PANES.side.base },
    detail: { open: true, width: PANES.detail.base },
    sections: {
      tags: { open: true, height: null },
      keywords: { open: true, height: null },
      saved: { open, height: null },
      facet: { open, height: null },
    },
    nav: null,
    levels: [],
  };
  try {
    const p = JSON.parse(kept ?? "{}");
    for (const s of ["side", "detail"] as const) {
      if (typeof p[s]?.open === "boolean") l[s].open = p[s].open;
      if (typeof p[s]?.width === "number") l[s].width = p[s].width;
    }
    for (const s of SECTIONS) {
      const kept = p.sections?.[s];
      if (typeof kept?.open === "boolean") l.sections[s].open = kept.open;
      if (typeof kept?.height === "number") l.sections[s].height = kept.height;
    }
    if (typeof p.nav === "number") l.nav = navHeight(p.nav);
    if (Array.isArray(p.levels)) l.levels = p.levels.filter((n: unknown) => typeof n === "number");
  } catch { /* defaults */ }
  return l;
}

/// A height for the destinations within their bounds, null when all of them show.
function navHeight(height: number): number | null {
  return height >= NAV_MAX ? null : Math.round(Math.max(NAV_MIN, height));
}

/// Widths within their bounds, and the list at least LIST_MIN: the `keep` panel shrinks last, so
/// the panel being dragged or opened gives way first.
function fitLayout(keep: Side = "side"): void {
  for (const s of ["side", "detail"] as const) layout[s].width = Math.round(Math.min(PANES[s].max, Math.max(PANES[s].min, layout[s].width)));
  const other: Side = keep === "side" ? "detail" : "side";
  for (const s of [other, keep]) {
    const over = (layout.side.open ? layout.side.width : 0) + (layout.detail.open ? layout.detail.width : 0) + LIST_MIN -
      innerWidth;
    if (over > 0 && layout[s].open) layout[s].width = Math.max(PANES[s].min, layout[s].width - over);
  }
}

/// Puts the panels' state on the page; `save` keeps it for the next start.
function applyLayout(save = false, keep: Side = "side"): void {
  if (ui.phone) return;
  fitLayout(keep);
  for (const s of ["side", "detail"] as const) {
    const el = $(s === "side" ? "sidebar" : "detail");
    if (el !== null) {
      el.hidden = !layout[s].open;
      el.style.width = `${layout[s].width}px`;
    }
    const grip = document.querySelector<HTMLElement>(`[data-resize=${s}]`);
    if (grip !== null) grip.hidden = !layout[s].open;
    const button = document.querySelector<HTMLElement>(`[data-act=toggle_${s}]`);
    if (button !== null) {
      button.innerHTML = paneIcon(s).html;
      button.ariaExpanded = String(layout[s].open);
      // Only the list pages have a detail panel, and the token page has neither.
      button.hidden = s === "side" ? bodyKind === "connect" : bodyKind !== "shell";
    }
  }
  applySections();
  if (save) localStorage.setItem(LAYOUT, JSON.stringify(layout));
}

/// The sections the side panel has now: none for saved queries when there are none, or in the pivot.
function sectionsShown(): Section[] {
  return SECTIONS.filter((s) => s !== "saved" || ($("saved")?.childElementCount ?? 0) > 0);
}

/// The open section that takes the height left: the tags, else the keywords, else the last one.
function fillingSection(): Section | undefined {
  const open = sectionsShown().filter((s) => layout.sections[s].open);
  return open.includes("tags") ? "tags" : open.includes("keywords") ? "keywords" : open.at(-1);
}

/// Until a divider beside them is dragged, the tags and the keywords share the height left.
function fills(s: Section): boolean {
  return s === fillingSection() || (s === "keywords" && layout.sections.keywords.height === null);
}

/// The section over the divider of `s`, when both are open and the divider can be dragged.
function sectionAbove(s: Section): Section | undefined {
  const all = sectionsShown();
  const above = all[all.indexOf(s) - 1];
  return above !== undefined && layout.sections[s].open && layout.sections[above].open ? above : undefined;
}

/// Folds the sections and shares the height among the open ones. In a short window each keeps three
/// rows, or all it has, and then the whole panel scrolls (D118).
function applySections(): void {
  const all = sectionsShown();
  const nav = $("nav");
  if (nav !== null) nav.style.height = layout.nav === null ? "" : `${layout.nav}px`;
  for (const s of SECTIONS) {
    const el = $(`${s}-section`);
    const body = $(SECTION_BODY[s]);
    if (el === null || body === null) return;
    const { open, height } = layout.sections[s];
    el.hidden = !all.includes(s);
    body.hidden = !open;
    const top = body.firstElementChild?.getBoundingClientRect().top ?? 0;
    const whole = SECTION_FRAME + (body.lastElementChild?.getBoundingClientRect().bottom ?? 0) - top;
    el.style.flex = !open ? "none" : fills(s) ? "1 1 0px" : `0 1 ${height ?? Math.min(whole, SECTION_MAX)}px`;
    el.style.minHeight = !open ? "" : `${s === "tags" || s === "keywords" ? SECTION_MIN : Math.min(whole, SECTION_MIN)}px`;
    const divider = document.querySelector<HTMLElement>(`[data-divider=${s}]`);
    if (divider !== null) divider.hidden = s === "tags" ? !open : sectionAbove(s) === undefined;
  }
}

/// Scrolls the destinations until the shown one is in sight. Not `scrollIntoView`, which would move
/// the panel around them too.
function showDestination(): void {
  const nav = $("nav");
  const row = nav?.querySelector("[aria-current]");
  if (!nav || !row) return;
  const box = nav.getBoundingClientRect();
  const { top, bottom } = row.getBoundingClientRect();
  // With the 8 px around the rows.
  if (top < box.top + 8) nav.scrollTop += top - box.top - 8;
  else if (bottom > box.bottom - 8) nav.scrollTop += bottom - box.bottom + 8;
}

function toggleSection(s: Section): void {
  layout.sections[s].open = !layout.sections[s].open;
  applyLayout(true);
  render();
}

/// Folds or opens a level of the keyword list; the cursor goes to its heading (D133).
function toggleLevel(level: number): void {
  layout.levels = layout.levels.includes(level) ? layout.levels.filter((n) => n !== level) : [...layout.levels, level];
  ui.foldedLevels = layout.levels;
  ui.keyword = null;
  ui.level = level;
  applyLayout(true);
  render();
}

/// Folds the Tag tree to its root or every level of the keywords, or opens all when none is open (D144). The
/// root is a branch too: open, there is something to fold.
function foldAll(what: string): void {
  if (what === "tags") {
    ui.rootFolded = !ui.rootFolded;
    dispatch({ intent: "open_all", on: !ui.rootFolded });
    return;
  }
  layout.levels = R.anyLevelOpen(snap, ui) ? [...new Set(snap.keywords.map((k) => k.tier))] : [];
  ui.foldedLevels = layout.levels;
  applyLayout(true);
  render();
}

/// Dragging the divider over `s` moves height between it and the section above, or the destinations.
function dragDivider(divider: HTMLElement, ev: PointerEvent): void {
  const s = divider.dataset.divider as Section;
  if (s === "tags") {
    const from = $("nav")?.offsetHeight ?? NAV_MAX;
    return followDivider(divider, ev, (by) => {
      layout.nav = navHeight(from + by);
      applySections();
      showDestination();
    });
  }
  const above = sectionAbove(s);
  if (above === undefined) return;
  const height = (x: Section) => $(`${x}-section`)?.offsetHeight ?? 0;
  const least = (x: Section) => Number.parseFloat($(`${x}-section`)?.style.minHeight ?? "0");
  const from = { above: height(above), below: height(s) };
  const range = [least(above) - from.above, from.below - least(s)];
  followDivider(divider, ev, (dragged) => {
    const by = Math.round(Math.max(range[0], Math.min(range[1], dragged)));
    const fill = fillingSection();
    if (above !== fill) layout.sections[above].height = from.above + by;
    if (s !== fill) layout.sections[s].height = from.below - by;
    applySections();
  });
}

/// Calls `drag` with the distance from `ev` until the pointer lets go, then keeps the layout.
function followDivider(divider: HTMLElement, ev: PointerEvent, drag: (by: number) => void): void {
  const move = (e: PointerEvent) => drag(e.clientY - ev.clientY);
  const up = () => {
    divider.removeEventListener("pointermove", move);
    applyLayout(true);
  };
  divider.setPointerCapture(ev.pointerId);
  divider.addEventListener("pointermove", move);
  divider.addEventListener("lostpointercapture", up, { once: true });
}

/// A double-click on the divider over `s` gives both sections, or the destinations, their own height back.
function resetDivider(s: Section): void {
  if (s === "tags") {
    layout.nav = null;
    return applyLayout(true);
  }
  const above = sectionAbove(s);
  if (above === undefined) return;
  layout.sections[above].height = null;
  layout.sections[s].height = null;
  applyLayout(true);
}

function paneIcon(s: Side): Markup {
  return <Icon name={layout[s].open ? `${s}Open` : `${s}Closed`} />;
}

/// The button of one panel at its end of the top bar (page 10, D119); applyLayout() fills it.
function paneButton(s: Side): Markup {
  return (
    <button
      type="button"
      class="rounded-control p-1 text-muted hover:bg-hover hover:text-text"
      data-act={`toggle_${s}`}
      title={s === "side" ? S.toggleSide : S.toggleDetail}
      hidden
    />
  );
}

function togglePanel(s: Side): void {
  layout[s].open = !layout[s].open;
  const focused = document.activeElement;
  if (!layout[s].open && s === "detail" && focused instanceof HTMLElement && $("detail")?.contains(focused)) focused.blur();
  applyLayout(true, s === "side" ? "detail" : "side");
  render();
}
/// The two switches this device kept.
function loadView(): { subtree: boolean; exact: boolean } {
  try {
    const p = JSON.parse(localStorage.getItem(VIEW) ?? "{}");
    return { subtree: p.subtree === true, exact: p.exact === true };
  } catch {
    return { subtree: false, exact: false };
  }
}

function keepView(): void {
  const { subtree, exact } = snap.view;
  localStorage.setItem(VIEW, JSON.stringify({ subtree, exact }));
}

/// The order of every bookmark list, per device (D79).
const SORT = "wenmarks.sort";

function loadSort(): Sort {
  const kept = localStorage.getItem(SORT);
  return SORTS.find((s) => s === kept) ?? "newest";
}

/// Another order for every list. The cursor, the checked rows and unsaved edits stay: the select
/// keeps the cursor on its row even when it was only the first one.
function setSort(sort: Sort): void {
  const at = snap.list[R.cursor(snap)];
  if (sort === ui.sort || at === undefined) return render();
  ui.sort = sort;
  localStorage.setItem(SORT, sort);
  ui.shown = P.PHONE_PAGE;
  dispatch({ intent: "select", ids: [at._id] });
  if (!ui.phone) return showCursor();
  $("p-body")?.scrollTo(0, 0);
}

const dialogs: Exclude<R.Ui["dialog"], null>[] = [];
const requests: RequestEffect[] = [];
/// A request the limiter kept back for longer goes back to the core, which may have to read again
/// before it writes (D113). The pace alone takes at most a second.
const HELD_MS = 2_000;
const limiter = new Limiter();
let session: Session;
let db: IDBDatabase;
let snap: Snapshot;
/// The request under way. After `until` it counts as failed, whether the browser ends it or not.
let sending: { id: number; until: number; stop: AbortController } | null = null;
/// An answer that came while the app was in the background gets this long to be read.
const LATE_MS = 1_000;
let nextToast = 0;
/// The cursor row last rendered, so a row that leaves the list hands the cursor to the next one.
let last: { id: number; index: number; title: string } | null = null;
let checkedKey = "";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

// ---- Skeleton -----------------------------------------------------------------------------------

function skeleton(): string {
  return (
    <div id="app" class="relative flex h-dvh w-full flex-col overflow-hidden bg-canvas font-sans text-text">
      <header class="flex h-12 shrink-0 items-center gap-4 border-b border-border px-4">
        {paneButton("side")}
        <span class="flex items-baseline gap-1.5">
          <span class="text-title font-semibold">{APP_NAME}</span>
          <span class="text-micro text-dim" title={__STAMP__}>{__VERSION__}</span>
        </span>
        <div class="relative min-w-60 flex-1">
          <div id="search" class={`gap-2 ${INPUT_FRAME}`}>
            <label class="flex min-w-0 flex-1 items-center gap-2">
              <span class="text-muted">
                <Icon name="search" />
              </span>
              <input
                id="query"
                type="text"
                enterkeyhint="search"
                autocomplete="off"
                spellcheck="false"
                class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
                placeholder={S.textPlaceholder}
              />
            </label>
            <span id="exact" class="contents" />
            <span id="chips" class="contents" />
            <button
              id="query-clear"
              type="button"
              class="hidden text-muted hover:text-text"
              data-act="clear_filters"
              title={S.clearFilters}
              aria-label={S.clearFilters}
            >
              <Icon name="close" />
            </button>
          </div>
          <div id="chip-more" />
          <div id="suggest" />
        </div>
        <span id="status" />
        <span id="add-button" class="shrink-0 whitespace-nowrap" />
        {paneButton("detail")}
      </header>
      <div id="banner" />
      <div id="body" class="flex min-h-0 flex-1" />
      <footer
        id="hints"
        class="flex h-7 shrink-0 items-center gap-4 border-t border-border bg-pane px-4 text-caption text-muted"
      />
      <div id="popup" />
      <div id="layer" />
      <div id="toasts" />
    </div>
  ).html;
}

/// The phone page (page 11): nav bar, search field, banner, one scrolling body, tab bar.
function phoneSkeleton(): string {
  return (
    <div id="app" class="relative flex h-dvh w-full flex-col overflow-hidden bg-canvas font-sans text-text">
      <div id="p-nav" />
      <div id="p-search" />
      <div id="banner" />
      <div id="p-body" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" />
      <div id="p-tabs" />
      <div id="p-sheet" />
      <div id="popup" />
      <div id="layer" />
      <div id="toasts" />
    </div>
  ).html;
}

/// Puts the desktop or the phone page in place; every region draws afresh.
function mount(): void {
  ui.phone = NARROW.matches;
  document.body.innerHTML = ui.phone ? phoneSkeleton() : skeleton();
  shown.clear();
  bodyKind = null;
  lastListKey = "";
  phoneListKey = "";
}

function frame(kind: R.BodyKind): string {
  if (kind === "connect") return "";
  const center = kind === "shell"
    ? (
      <>
        <main class="flex min-w-0 flex-1 flex-col">
          <div class="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
            <div id="head" class="flex min-w-0 flex-1 items-center gap-2" />
          </div>
          <div id="context" class="empty:hidden" />
          <div id="list" class="relative min-h-0 flex-1 overflow-y-auto" />
        </main>
        <div data-resize="detail" class="relative z-10 -mx-0.5 w-1 shrink-0 cursor-col-resize hover:bg-accent" title={S.resizeHint} />
        <aside id="detail" class="flex shrink-0 flex-col gap-3 overflow-y-auto border-l border-border p-4" />
      </>
    )
    : <main id="center" class="flex min-w-0 flex-1 flex-col" />;
  const section = (name: Section) => (
    <section id={`${name}-section`} class="relative flex shrink-0 flex-col border-t border-border">
      <div data-divider={name} class="absolute inset-x-0 -top-0.5 z-10 h-1 cursor-row-resize hover:bg-accent" title={S.dividerHint} />
      <div id={`${name}-head`} class="flex h-7 shrink-0 items-center gap-1 pr-4" />
      <div id={SECTION_BODY[name]} class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2" />
    </section>
  );
  return (
    <>
      <aside id="sidebar" class="flex shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-border bg-pane">
        <div id="nav" class="flex shrink-0 flex-col gap-0.5 overflow-y-auto p-2" />
        {SECTIONS.map(section)}
      </aside>
      <div data-resize="side" class="relative z-10 -mx-0.5 w-1 shrink-0 cursor-col-resize hover:bg-accent" title={S.resizeHint} />
      {center}
    </>
  ).html;
}

// ---- Rendering ----------------------------------------------------------------------------------

const shown = new Map<string, string>();

/// Puts a region's markup into the page when it changed, keeping its scroll position, typed
/// input values and focus (wens-dev-principles ui.confirm-destructive: never silently reset).
function put(id: string, html: string): boolean {
  const el = $(id);
  if (el === null || shown.get(id) === html) return false;
  const scroll = [el, ...el.querySelectorAll<HTMLElement>("[data-scroll]")].map((e) => e.scrollTop);
  const active = document.activeElement;
  const kept = (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && el.contains(active) &&
      active.id !== ""
    ? {
      id: active.id,
      owner: active.dataset.for,
      // A focused bookmark field left as it was takes the new saved value (D82), an edited one is
      // put back with the other edits below.
      value: active.dataset.for !== undefined && (isEditField(active.id) || !edited(active)) ? null : active.value,
      at: active.selectionStart,
    }
    : null;
  const typed = [...el.querySelectorAll<HTMLInputElement>("input[type=password]")].map((i) => [i.id, i.value]);
  // Edited fields survive a redraw while they still belong to the same bookmark.
  const edits = [...el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-keep]")]
    .filter(edited)
    .map((i) => ({ id: i.id, owner: i.dataset.for, base: i.defaultValue, value: i.value }));
  const hadFocus = active !== null && active !== el && el.contains(active);
  const acted = hadFocus && kept === null && active instanceof HTMLElement && active.dataset.act !== undefined
    ? { act: active.dataset.act, arg: active.dataset.arg, key: active.closest<HTMLElement>("[data-key]")?.dataset.key }
    : null;
  el.innerHTML = html;
  shown.set(id, html);
  [el, ...el.querySelectorAll<HTMLElement>("[data-scroll]")].forEach((e, i) => (e.scrollTop = scroll[i] ?? 0));
  for (const [tid, value] of typed) {
    const input = $<HTMLInputElement>(tid);
    if (input !== null) input.value = value;
  }
  let dropped = false;
  let changed = false;
  for (const e of edits) {
    const field = $<HTMLInputElement | HTMLTextAreaElement>(e.id);
    if (field !== null && field.dataset.for === e.owner) {
      if (field.defaultValue === e.base) field.value = e.value;
      else if (isEditField(e.id)) {
        // The saved value changed. By this page's own save, only what was typed after it stays;
        // elsewhere, the typed text stays and the owner is told (D103).
        const key = `${e.owner} ${e.id}`;
        const own = saved.get(key);
        if (own !== undefined && own.trim() === field.defaultValue.trim()) {
          saved.delete(key);
          if (e.value !== own) field.value = e.value;
        } else {
          field.value = e.value;
          if (edited(field)) changed = true;
        }
      }
    } // A detail edit that could not stay (another bookmark, the panel gone) is reported, never
    // dropped silently. The edit sheet reports its own in `settle`: closing it is not a loss.
    else if (EDIT_FIELDS.includes(e.id)) dropped = true;
  }
  if (dropped) queueMicrotask(() => hostToast(S.editsDropped, "warn"));
  if (changed) queueMicrotask(() => hostToast(S.editsKept, "warn"));
  if (kept !== null) {
    const input = $<HTMLInputElement | HTMLTextAreaElement>(kept.id);
    // A detail field now showing another bookmark never takes the old one's text or focus.
    if (input !== null && input.dataset.for === kept.owner) {
      if (kept.value !== null) input.value = kept.value;
      input.focus();
      if (kept.at !== null && input.type !== "number") input.setSelectionRange(kept.at, kept.at);
    }
  }
  // Focus goes back to the control acted on, never into another dialog (that one's autofocus wins).
  const back = acted === null ? undefined : [...el.querySelectorAll<HTMLElement>(`[data-act="${CSS.escape(acted.act)}"]`)]
    .find((e) => e.dataset.arg === acted.arg && e.closest<HTMLElement>("[data-key]")?.dataset.key === acted.key);
  back?.focus();
  // A dialog that held the focus itself passes it on (D89).
  const box = hadFocus && active.getAttribute("role") === "dialog";
  if (!hadFocus || box || (acted !== null && back === undefined)) el.querySelector<HTMLElement>("[autofocus]")?.focus();
  return true;
}

let bodyKind: R.BodyKind | null = null;
/// A saved query being renamed from its row, to focus again under the new name.
let renamedQuery: string | null = null;
let lastListKey = "";
let phoneListKey = "";

function renderPhone(): void {
  const key = P.listKey(snap, ui);
  const body = $("p-body");
  if (key !== phoneListKey) {
    phoneListKey = key;
    ui.shown = P.PHONE_PAGE;
    if (body !== null) body.scrollTop = 0;
  }
  put("p-nav", P.nav(snap, ui).html);
  if (put("p-search", (P.search(snap, ui) || { html: "" }).html)) {
    shown.delete("p-exact");
    shown.delete("chips");
  }
  put("p-exact", P.exact(snap).html);
  put("chips", P.chips(snap).html);
  put("banner", (P.banner(snap, ui) || { html: "" }).html);
  put("p-body", P.body(snap, ui).html);
  put("p-tabs", (P.tabs(snap, ui) || { html: "" }).html);
  put("p-sheet", (P.keywordSheet(snap, ui) || { html: "" }).html);
  if (put("popup", (P.popup(snap, ui) || { html: "" }).html)) {
    shown.delete("picker-chips");
    shown.delete("picker-options");
  }
  put("picker-chips", (R.pickerChips(ui) || { html: "" }).html);
  put("picker-options", (P.pickerOptions(ui) || { html: "" }).html);
  if (put("layer", (P.layer(snap, ui) || { html: "" }).html)) {
    for (const id of ["add-duplicates", "add-tags", "add-confirm"]) shown.delete(id);
  }
  put("add-duplicates", (P.addDuplicates(ui) || { html: "" }).html);
  put("add-tags", (P.addTags(ui) || { html: "" }).html);
  put("add-confirm", (P.addConfirm(ui) || { html: "" }).html);
  put("toasts", (R.toasts(snap, ui) || { html: "" }).html);
  const q = $<HTMLInputElement>("query");
  if (q !== null && typed === null && document.activeElement !== q && q.value !== snap.view.text) q.value = snap.view.text;
  showQueryClear();
}

/// The phone's edit sheet, if it is open.
function editSheet(): Extract<R.HostDialog, { host: "edit" }> | null {
  const d = ui.dialog;
  return d !== null && "host" in d && d.host === "edit" ? d : null;
}

/// 儲存 in the edit sheet: one `edit_bookmark` for the sheet's bookmark; a refusal (a bad URL, offline)
/// keeps the sheet open with what was typed, and the core's toast says why.
function savePhoneEdit(): void {
  const d = editSheet();
  if (d === null) return;
  const fields = SHEET_FIELDS.map((id) => $<HTMLInputElement | HTMLTextAreaElement>(id));
  if (accepted({ op: "edit_bookmark", id: d.id, ...typedFields(fields) }) && editSheet() === d) closeDialog(false);
}

/// Phone: a tab. The other lists show nothing of the filters, so 書籤 puts its place and filters aside
/// and takes them back (D134); a tap on it while it shows goes to the root.
function phoneTab(to: P.PhoneTabKey): void {
  runTyped();
  const from = P.tab(snap, ui);
  ui.screen = to === "settings" ? "settings" : "main";
  ui.settingsPage = null;
  ui.keywordSheet = false;
  if (to !== "inbox") ui.selecting = false;
  if (to === "health" && from === "health") ui.finding = null;
  if (to === "inbox" || to === "health") {
    putAside();
    dispatch({ intent: to === "inbox" ? "show_inbox" : "show_health" });
  } else if (to === "settings") render();
  else if (ui.aside !== null) {
    const { tag, root, pivot, query, text } = ui.aside;
    ui.aside = null;
    if (pivot !== null) dispatch({ intent: "show_pivot", ...pivot });
    else if (tag !== null) drill(tag);
    else dispatch({ intent: "show_tree", tag: null, root });
    setFilters(query, text);
  } else if (from === "settings" && (snap.view.mode === "tree" || snap.view.mode === "pivot")) render();
  else dispatch({ intent: "show_tree", tag: null });
}

/// Phone: keeps the place and the filters of 書籤 while another list shows.
function putAside(): void {
  if (ui.aside !== null) return;
  const { mode, tag, root, pivot, query, text } = snap.view;
  ui.aside = {
    tag: mode === "tree" ? tag : null,
    root,
    pivot: mode === "pivot" && pivot !== null ? { keyword: pivot.keyword, path: pivot.path } : null,
    query,
    text,
  };
  clearFilters();
}

function setFilters(query: string, text: string): void {
  setQuery(query);
  setBox(text);
}

/// Phone: one level down; the level is kept open so its child tags are in the snapshot's tree.
function drill(tag: string): void {
  dispatch({ intent: "show_tree", tag });
  const row = snap.tree.find((r) => r.path === tag);
  if (row !== undefined && row.has_children && !snap.view.open.includes(tag)) {
    dispatch({ intent: "toggle_open", tag });
  }
}

/// Phone: a health finding's detail, with the first titles of its bookmarks.
function openFinding(index: number): void {
  const f = snap.health?.findings[index]?.finding;
  if (f === undefined) return;
  const titles = session.bookmarks(f.bookmarks.slice(0, 3)).map((b: Bookmark) => b.title || b.link);
  ui.finding = { check: f.check, label: f.label, titles, more: Math.max(0, f.bookmarks.length - titles.length) };
  render();
}

/// Another row of the pivot shown (view.derived).
function showPivot(path: string[]): void {
  const at = snap.view.pivot;
  if (at !== null) dispatch({ intent: "show_pivot", keyword: at.keyword, path });
}

/// Phone: one level up; above the pivot is the root.
function back(): void {
  if (ui.settingsPage !== null && P.tab(snap, ui) === "settings") {
    ui.settingsPage = null;
    return render();
  }
  if (ui.finding !== null && P.tab(snap, ui) === "health") {
    ui.finding = null;
    return render();
  }
  if (snap.pivot !== null) {
    const { path } = snap.pivot;
    if (path.length === 0) dispatch({ intent: "show_tree", tag: null });
    else showPivot(path.slice(0, -1));
    return;
  }
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  if (tag === null) return;
  dispatch({ intent: "show_tree", tag: parentPath(tag) });
}

// ---- Phone menus and sheets (page 31) -----------------------------------------------------------

/// How long a press on a row lasts before it opens the row's menu (spec §8.8).
const LONG_PRESS_MS = 500;

/// Opens the `⋯` menu below `anchor`, or above it when it would not fit.
function openPhoneMenu(
  target: { kind: "sort" } | { kind: "tag"; tag: string } | { kind: "bookmark"; id: number } | { kind: "keyword"; name: string; chip?: boolean } | { kind: "saved"; name: string },
  anchor: Element, dim: boolean): void {
  const app = $("app")?.getBoundingClientRect();
  if (app === undefined) return;
  const r = anchor.getBoundingClientRect();
  ui.picker = null;
  ui.phoneMenu = { ...target, top: 0, dim };
  const height = 38 + P.menuItems(snap, ui).reduce((n, i) => n + (i === "separator" ? 9 : 44), 0);
  const below = r.bottom - app.top + 4;
  ui.phoneMenu.top = below + height <= app.height - 8 ? below : Math.max(8, r.top - app.top - height - 4);
  render();
}

function closePhoneMenu(): void {
  ui.phoneMenu = null;
  render();
}

/// A long-press on a row outside its link: the row's `⋯` menu, with what is behind it dimmed.
function longPress(row: HTMLElement): void {
  if (row.dataset.row !== undefined) openPhoneMenu({ kind: "bookmark", id: Number(row.dataset.row) }, row, true);
  else if (row.dataset.act === "saved") openPhoneMenu({ kind: "saved", name: row.dataset.arg ?? "" }, row, true);
  else if (row.dataset.act === "keyword") openPhoneMenu({ kind: "keyword", name: row.dataset.arg ?? "" }, row, true);
  else if (row.dataset.arg !== undefined) openPhoneMenu({ kind: "tag", tag: row.dataset.arg }, row, true);
}

/// The picker as a sheet; it opens with the keyboard up.
function openSheet(p: Pick<R.Picker, "mode"> & Partial<R.Picker>): void {
  if (!snap.can_edit) return;
  ui.phoneMenu = null;
  ui.picker = { tag: null, ids: [], typed: "", chosen: [], options: [], highlighted: 0, top: 0, left: 0, ...p };
  complete("");
  render();
  $("picker-input")?.focus();
}

function runPhoneMenu(key: string): void {
  const m = ui.phoneMenu;
  ui.phoneMenu = null;
  if (m === null) return render();
  if (m.kind === "sort") return setSort(key as Sort);
  if (m.kind === "keyword") {
    if (editKeyword(key, m.name)) return;
    if (key !== "pivot") return pickKeyword(m.name, key as Mark);
    ui.keywordSheet = false;
    return void dispatch({ intent: "show_pivot", keyword: m.name, path: [] });
  }
  if (m.kind === "saved") return runSavedMenu(key, m.name);
  if (m.kind === "tag") {
    const tag = m.tag;
    switch (key) {
      case "rename":
        return askRename(tag);
      case "describe":
        return askDescribe(tag);
      case "create":
        return askCreate(tag);
      case "move":
      case "merge":
      case "copytag":
        return openSheet({ mode: key, tag });
      case "delete":
        return runOp({ op: "delete_tag", tag });
    }
    return render();
  }
  const ids = [m.id];
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  switch (key) {
    case "edit": {
      const b = snap.list.find((x) => x._id === m.id);
      if (b !== undefined && ui.dialog === null) openDialog({ host: "edit", id: b._id, bookmark: b });
      break;
    }
    case "retag":
      return openSheet({ mode: "retag", tag, ids });
    case "add":
      return openSheet({ mode: "add", ids, copy: tag !== null });
    case "remove":
      if (tag !== null && R.subtreeShown(snap)) return runOp({ op: "remove_within", ids, root: tag });
      if (tag !== null) return runOp({ op: "remove_tag", ids, tag });
      break;
    case "delete":
      return runOp({ op: "delete_bookmarks", ids });
  }
  render();
}

function render(): void {
  draw();
  // A change of layout or language that waited for typed text (D93).
  if ((NARROW.matches === ui.phone && snap.lang === lang) || unsaved()) return;
  if (NARROW.matches !== ui.phone) relayout();
  look(snap.lang, snap.settings.theme);
  draw();
}

/// Swaps the desktop and the phone page. The place and the filters go along (D134); only the desktop
/// filters its Inbox.
function relayout(): void {
  if (typed !== null) {
    // What was typed belongs to the page it was typed in.
    const { text } = typed;
    forgetTyped();
    snap = sorted(session.dispatch({ intent: "set_text", text, exact: snap.view.exact }), ui.sort);
  }
  ui.suggest = null;
  ui.moreChips = false;
  ui.menu = null;
  ui.phoneMenu = null;
  ui.picker = null;
  ui.keywordSheet = false;
  // The edit sheet has no desktop form; the desktop edits in its detail panel.
  if (editSheet() !== null) ui.dialog = dialogs.shift() ?? null;
  mount();
  const { mode, tag } = snap.view;
  if (!ui.phone && ui.aside !== null) {
    const { query, text } = ui.aside;
    ui.aside = null;
    setFilters(query, text);
  } else if (ui.phone && (mode === "inbox" || mode === "health")) putAside();
  else if (ui.phone && mode === "tree") tag !== null ? drill(tag) : dispatch({ intent: "show_tree", tag: null });
}

/// The part of the side panel the keys were in last; ← in the list goes back there.
let sidePane: "tree" | "keywords" = "tree";

function takesKeys(pane: "tree" | "keywords"): boolean {
  return layout.side.open && layout.sections[pane === "tree" ? "tags" : "keywords"].open;
}

/// The destination shown at the last draw; a new one is scrolled into sight (D132).
let destination = "";

function draw(): void {
  ui.now = Date.now();
  if (ui.phone) return renderPhone();
  // A hidden or folded section takes no keys (D36, D121).
  if (ui.pane !== "list" && !takesKeys(ui.pane)) ui.pane = "list";
  if (ui.pane !== "list") sidePane = ui.pane;
  // The cursor's keyword can come into a folded level, as when its tag moves; no key acts on it there.
  const hidden = snap.keywords.find((k) => k.name === ui.keyword && ui.foldedLevels.includes(k.tier));
  if (hidden !== undefined) {
    ui.keyword = null;
    ui.level = hidden.tier;
  }
  put("status", R.status(snap, ui).html);
  const add = <Button label={S.add} icon="plus" tone="primary" state={snap.can_edit ? "default" : "disabled"} act="open_add" />;
  put("add-button", add.html);
  put("banner", (R.banner(snap) || { html: "" }).html);
  const kind = R.bodyKind(snap, ui);
  if (kind !== bodyKind) {
    for (const id of ["nav", "tags-head", "side", "keywords-head", "keywords", "saved-head", "saved", "facet-head", "facet", "head", "context", "list", "detail", "center"]) shown.delete(id);
    const body = $("body");
    if (body !== null) body.innerHTML = kind === "connect" ? R.connect(ui).html : frame(kind);
    shown.set("body", "");
    bodyKind = kind;
    destination = "";
    applyLayout();
  }
  if (kind === "connect") {
    put("body", R.connect(ui).html);
  } else {
    put("nav", R.nav(snap, ui).html);
    const at = $("nav")?.querySelector<HTMLElement>("[aria-current]")?.dataset.arg ?? "";
    if (at !== destination) {
      destination = at;
      showDestination();
    }
    put("tags-head", R.sideHead(snap, ui, layout.sections.tags.open).html);
    put("keywords-head", R.keywordHead(snap, ui, layout.sections.keywords.open).html);
    put("saved-head", R.sectionHead("saved", S.savedQueries, layout.sections.saved.open).html);
    put("facet-head", R.facetHead(snap, layout.sections.facet.open).html);
    put("side", R.side(snap, ui).html);
    put("keywords", R.keywordSide(snap, ui).html);
    const rows = [put("saved", R.savedSide(snap, ui).html), put("facet", R.facet(snap).html)];
    if (rows.includes(true)) applySections();
    if (renamedQuery !== null) {
      const row = $("saved")?.querySelector<HTMLElement>(`[data-act="saved"][data-arg="${CSS.escape(renamedQuery)}"]`);
      if (row) {
        renamedQuery = null;
        const at = document.activeElement;
        if (at === document.body || (at instanceof HTMLElement && at.dataset.act === "saved")) row.focus();
      }
    }
    if (kind === "shell") {
      put("head", R.head(snap, ui).html);
      put("context", (R.contexts(snap) || { html: "" }).html);
      renderList();
      // Read-only (offline) shows plain text for the fields; typed text stays in them (D93).
      if (snap.can_edit || !editFields().some(edited)) put("detail", (R.detail(snap, ui) || { html: "" }).html);
    } else if (kind === "health") {
      put("center", R.health(snap, ui).html);
    } else {
      put("center", R.settings(snap, ui).html);
    }
  }
  put("hints", R.hints(snap, ui).html);
  if (put("popup", (R.popup(snap, ui) || { html: "" }).html)) {
    shown.delete("picker-chips");
    shown.delete("picker-options");
  }
  put("picker-chips", (R.pickerChips(ui) || { html: "" }).html);
  put("picker-options", (R.pickerOptions(ui) || { html: "" }).html);
  if (put("layer", R.layer(snap, ui).html)) {
    for (const id of ["add-duplicates", "add-tags", "add-confirm"]) shown.delete(id);
  }
  put("add-duplicates", (R.addDuplicates(ui) || { html: "" }).html);
  put("add-tags", (R.addTags(ui) || { html: "" }).html);
  put("add-confirm", (R.addConfirm(ui) || { html: "" }).html);
  put("toasts", (R.toasts(snap, ui) || { html: "" }).html);
  const q = $<HTMLInputElement>("query");
  if (q !== null && typed === null && document.activeElement !== q && q.value !== snap.view.text) q.value = snap.view.text;
  if (q !== null) q.disabled = kind === "connect";
  put("exact", kind === "connect" ? "" : R.exactSwitch(snap).html);
  put("chips", (R.chips(snap) || { html: "" }).html);
  put("suggest", (R.suggestions(ui) || { html: "" }).html);
  showQueryClear();
  fitChips();
}

/// Hides the last chips while the text has less than its least width; `+N` stands for them.
function fitChips(): void {
  const [bar, box, more] = [$("search"), $("query"), $("chips-more")];
  const all = [...document.querySelectorAll<HTMLElement>("#chips [data-chip]")];
  let fits = all.length;
  if (bar !== null && box !== null && more !== null) {
    for (const c of all) c.hidden = false;
    more.hidden = true;
    while (fits > 0 && (box.offsetWidth < TEXT_MIN || bar.scrollWidth > bar.clientWidth)) {
      all[--fits].hidden = true;
      more.hidden = false;
      more.textContent = `+${all.length - fits}`;
      more.title = S.moreChips(all.length - fits);
      more.ariaExpanded = String(ui.moreChips);
    }
  }
  if (fits === all.length) ui.moreChips = false;
  put("chip-more", ui.moreChips ? R.moreChips(snap, fits).html : "");
}

/// The list renders only the rows in view, plus a margin.
function renderList(): void {
  const list = $("list");
  if (list === null) return;
  const key = R.listKey(snap, ui);
  if (key !== lastListKey) {
    lastListKey = key;
    list.scrollTop = 0;
  }
  // Folder rows (D42) come first, then the bookmarks.
  const total = snap.folders.length + snap.list.length;
  if (total === 0) {
    put("list", R.empty(snap).html);
    return;
  }
  const first = Math.max(0, Math.floor(list.scrollTop / R.ROW_HEIGHT) - 10);
  const last = Math.min(total, Math.ceil((list.scrollTop + list.clientHeight) / R.ROW_HEIGHT) + 10);
  put(
    "list",
    `<div style="height:${total * R.ROW_HEIGHT}px"><div style="transform:translateY(${
      first * R.ROW_HEIGHT
    }px)">${R.rows(snap, ui, first, last).html}</div></div>`,
  );
}

/// Brings the cursor row into view after the list changed its order.
function showCursor(): void {
  const f = R.folderAt(snap, ui);
  keepVisible(ui.unselected ? 0 : f >= 0 ? f : snap.folders.length + R.cursor(snap));
}

/// Sticky cursor (wens-dev-principles ui.sticky-cursor): scroll only when the row leaves the view.
function keepVisible(index: number): void {
  const list = $("list");
  if (list === null) return;
  const top = index * R.ROW_HEIGHT;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (top + R.ROW_HEIGHT > list.scrollTop + list.clientHeight) {
    list.scrollTop = top + R.ROW_HEIGHT - list.clientHeight;
  }
}

// ---- Core and effects ---------------------------------------------------------------------------

/// The intents that show another list, or another bookmark in the detail panel.
const MOVES: Intent["intent"][] = [
  "show_tree", "show_inbox", "show_health", "show_pivot",
  "set_keyword", "drop_term", "set_query", "set_text", "clear_filters", "set_collection", "set_subtree",
];

/// The intents no press or key asks for: their drawing waits while the mouse is down (D116).
const UNASKED: Intent["intent"][] = ["response", "network_error", "held", "tick", "online", "persist_failed"];

function dispatch(intent: Intent): Snapshot {
  // The phone's first page is the tree's top: it has no row to clear a place with (D146).
  if (ui.phone && intent.intent === "show_tree" && intent.tag === null) intent = { ...intent, root: true };
  // Unsaved detail edits hold the view where it is (D93); selecting their own bookmark is no move.
  const moves = intent.intent === "select"
    ? String(intent.ids[0]) !== editFields()[0]?.dataset.for
    : MOVES.includes(intent.intent);
  if (moves && blockedByEdits()) return { ...snap, effects: [] };
  // The place picked stays in view.
  if (intent.intent === "show_tree" && intent.tag !== null) ui.rootFolded = false;
  const next: Snapshot = session.dispatch(intent);
  snap = sorted(next, ui.sort);
  for (const e of next.effects) run(e);
  const moved = settle();
  if (snap.auth === "set") savePrefs(snap.settings);
  const show = () => {
    look(snap.lang, snap.settings.theme);
    render();
    if (moved) showCursor();
  };
  if (UNASKED.includes(intent.intent)) whenReleased(show);
  else show();
  return next;
}

// ---- Language and theme (spec §8.10) ------------------------------------------------------------

let lang: Lang | null = null;

/// Applies a language and a theme: the string tables, `<html lang>`, the `theme-dark` class and the
/// status bar colour. A new language redraws every region from scratch, so it waits for typed text.
function look(next: Lang, theme: Settings["theme"]): void {
  const root = document.documentElement;
  const dark = theme === "dark" || (theme === null && DARK.matches);
  if (root.classList.contains("theme-dark") !== dark) {
    root.classList.toggle("theme-dark", dark);
    const pane = getComputedStyle(root).getPropertyValue("--color-pane").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", pane);
  }
  if (next === lang || (lang !== null && unsaved())) return;
  const first = lang === null;
  lang = next;
  setLang(next);
  root.lang = next;
  if (!first) mount();
}

function savePrefs(settings: Settings): void {
  const text = JSON.stringify({ lang: settings.lang, theme: settings.theme });
  if (localStorage.getItem(PREFS) !== text) localStorage.setItem(PREFS, text);
}

function loadPrefs(): Settings {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
    return { lang: typeof p.lang === "string" ? p.lang : null, theme: p.theme === "light" || p.theme === "dark" ? p.theme : null };
  } catch {
    return { lang: null, theme: null };
  }
}

/// After a snapshot: a new list drops the checked set; checked rows that left the list are
/// dropped; a cursor row that left the list (tagged out of the Inbox) hands the cursor to the row
/// now at its index (page 21: "焦點移到下一列"). True when a new title moved the cursor row.
function settle(): boolean {
  const key = R.listKey(snap, ui);
  if (key !== checkedKey) {
    checkedKey = key;
    ui.checked.clear();
    ui.picked.clear();
    ui.anchor = null;
    ui.unselected = false;
  }
  if (ui.picked.size > 0) {
    const paths = new Set(snap.folders.map((r) => r.path));
    for (const p of ui.picked) if (!paths.has(p)) ui.picked.delete(p);
  }
  if (ui.checked.size > 0) {
    const ids = new Set(snap.list.map((b) => b._id));
    for (const id of ui.checked) if (!ids.has(id)) ui.checked.delete(id);
  }
  const id = snap.view.selection[0];
  if (id !== undefined && last?.id === id && snap.list.length > 0 && !snap.list.some((b) => b._id === id)) {
    const next = { intent: "select", ids: [snap.list[Math.min(last.index, snap.list.length - 1)]._id] };
    snap = sorted(session.dispatch(next), ui.sort);
    for (const e of snap.effects) run(e);
  }
  const at = R.cursor(snap);
  const b = snap.list[at];
  const moved = ui.sort === "title" && last !== null && b !== undefined && last.id === b._id && last.title !== b.title;
  last = b === undefined ? null : { id: b._id, index: at, title: b.title };
  // The edit sheet follows its bookmark wherever the list goes; deleted, it closes.
  const sheet = editSheet();
  if (sheet !== null) {
    const now: Bookmark | undefined = session.bookmarks([sheet.id])[0];
    if (now === undefined) {
      if (SHEET_FIELDS.some((f) => {
        const field = $<HTMLInputElement | HTMLTextAreaElement>(f);
        return field !== null && edited(field);
      })) queueMicrotask(() => hostToast(S.editsDropped, "warn"));
      ui.dialog = dialogs.shift() ?? null;
    } else sheet.bookmark = now;
  }
  if (snap.view.mode !== "inbox" || snap.list.length === 0) ui.selecting = false;
  if (ui.finding !== null && (snap.view.mode !== "health" || P.findingIndex(snap, ui) < 0)) ui.finding = null;
  return moved;
}

function runOp(op: Op): void {
  dispatch({ intent: "run", now: Date.now(), op });
}

// ---- Edit (page 22) -----------------------------------------------------------------------------

const EDIT_FIELDS = ["edit-title", "edit-link", "edit-note"];
/// The same three in the phone's edit sheet.
const SHEET_FIELDS = ["p-edit-title", "p-edit-link", "p-edit-note"];
/// The text last sent for a bookmark's field, so its own save is not taken for a change elsewhere.
const saved = new Map<string, string>();

function isEditField(id: string): boolean {
  return EDIT_FIELDS.includes(id) || SHEET_FIELDS.includes(id);
}

function editFields(): (HTMLInputElement | HTMLTextAreaElement)[] {
  return EDIT_FIELDS.flatMap((id) => {
    const f = $<HTMLInputElement | HTMLTextAreaElement>(id);
    return f === null ? [] : [f];
  });
}

/// Whether the owner changed a field. A control's value has its line breaks normalized, the saved
/// text it was drawn with does not.
function edited(f: HTMLInputElement | HTMLTextAreaElement): boolean {
  const saved = f instanceof HTMLInputElement ? f.defaultValue.replace(/[\r\n]/g, "") : f.defaultValue.replace(/\r\n?/g, "\n");
  return f.value !== saved;
}

/// The title, link and note fields the owner changed. The others stay out of the op, since another
/// device may have changed them since they were drawn (D82).
function typedFields(fields: (HTMLInputElement | HTMLTextAreaElement | null)[]): { title?: string; link?: string; note?: string } {
  const [title, link, note] = fields.map((f) => {
    if (f === null || !edited(f)) return undefined;
    saved.set(`${f.dataset.for} ${f.id}`, f.value);
    return f.value;
  });
  return { title, link, note };
}

/// Unsaved detail edits block moving the cursor, so typed text is never dropped silently
/// (wens-dev-principles ui.confirm-destructive); the toast says how to go on.
function blockedByEdits(): boolean {
  if (!editFields().some(edited)) return false;
  // Typing a search asks at every pause; one toast is enough.
  if (!ui.toasts.some((t) => t.text === S.unsaved)) hostToast(S.unsaved);
  return true;
}

/// Typed text that lives only in the page: detail edits, the edit sheet, the forms and the picker.
/// While there is any, the page is not redrawn from scratch (D93).
function unsaved(): boolean {
  const ids = [...EDIT_FIELDS, ...SHEET_FIELDS, "add-link", "add-title", "dialog-input"];
  const fields = ids.map((id) => $<HTMLInputElement | HTMLTextAreaElement>(id));
  const d = ui.dialog;
  // A name sent back with a reason is drawn as the field's own value.
  const sentBack = d !== null && (("error" in d && d.error !== undefined) || ("taken" in d && d.taken !== undefined));
  return fields.some((f) => f !== null && edited(f)) || sentBack || (R.addFormOf(ui)?.tags.length ?? 0) > 0 ||
    (ui.picker !== null && (ui.picker.chosen.length > 0 || ui.picker.typed.trim() !== ""));
}

function saveEdit(): void {
  const fields = EDIT_FIELDS.map((id) => $<HTMLInputElement | HTMLTextAreaElement>(id));
  // The fields' owner, not the cursor row: the edit goes to the bookmark it was typed for.
  const owner = fields[0]?.dataset.for;
  const b = snap.list.find((x) => String(x._id) === owner);
  if (b === undefined || fields.some((f) => f?.dataset.for !== owner)) return;
  const typed = typedFields(fields);
  // Under 標題 a new title moves the row; selected, the cursor goes with it (see `settle`).
  if (ui.sort === "title" && typed.title !== undefined) dispatch({ intent: "select", ids: [b._id] });
  runOp({ op: "edit_bookmark", id: b._id, ...typed });
}

/// Esc in a field: every field goes back to the saved value.
function revertEdits(): void {
  for (const f of editFields()) f.value = f.defaultValue;
  (document.activeElement as HTMLElement | null)?.blur();
  ui.pane = "list";
  render();
}

/// Cache writes in the order the core sent them. One that failed holds back the later ones, and is
/// tried again with the next write or tick; until it lands, a reload shows the old state (D120).
const cacheWrites: Extract<Effect, { effect: "persist" }>[] = [];
let saving = false;
let saveFailed = false;

async function save(): Promise<void> {
  if (saving || cacheWrites.length === 0) return;
  saving = true;
  try {
    if (saveFailed) {
      // A storage failure can close the connection for good.
      const fresh = await idb.open();
      db.close();
      db = fresh;
    }
    while (cacheWrites.length > 0) {
      const next = cacheWrites[0];
      await idb.persist(db, next);
      // Signing out empties the queue meanwhile.
      if (cacheWrites[0] === next) cacheWrites.shift();
    }
    saveFailed = false;
  } catch (err) {
    // Said once, not at each try.
    if (!saveFailed && cacheWrites.length > 0) {
      dispatch({ intent: "persist_failed", id: cacheWrites[0].id, message: err instanceof Error ? err.message : String(err) });
    }
    saveFailed = true;
  } finally {
    saving = false;
  }
}

function run(e: Effect): void {
  switch (e.effect) {
    case "request":
      requests.push(e);
      void pump();
      break;
    case "persist":
      cacheWrites.push(e);
      void save();
      break;
    case "toast": {
      const id = nextToast++;
      ui.toasts.push({ id, text: e.text, tone: e.tone, action: e.action });
      setTimeout(() => {
        ui.toasts = ui.toasts.filter((t) => t.id !== id);
        whenReleased(render);
      }, e.action === undefined ? TOAST_MS : ACTION_TOAST_MS);
      break;
    }
    case "confirm":
      openDialog(e);
      break;
  }
}

/// One request at a time (the core sends the next only after this one is answered).
async function pump(): Promise<void> {
  if (sending !== null) return;
  const e = requests.shift();
  if (e === undefined) return;
  const one = { id: e.id, until: Infinity, stop: new AbortController() };
  sending = one;
  const asked = Date.now();
  const wait = limiter.delay(e.path, asked);
  if (wait > 0) await sleep(wait);
  if (Date.now() - asked > HELD_MS) {
    sending = null;
    dispatch({ intent: "held", now: Date.now(), id: e.id });
    return void pump();
  }
  // Requests go out one at a time, so one that never ends would stop every other (D87).
  one.until = Date.now() + http.TIMEOUT_MS;
  const timer = setTimeout(() => one.stop.abort(new DOMException("timed out", "TimeoutError")), http.TIMEOUT_MS);
  const line = synclog.begin(e.method, e.path, e.query);
  let intent: Intent;
  try {
    const reply = await http.send(e, one.stop.signal);
    synclog.done(line, String(reply.status), reply.headers["x-ratelimit-remaining"]);
    limiter.observe(e.path, reply.headers);
    if (reply.status === 429) {
      const reset = Number(reply.headers["x-ratelimit-reset"]) * 1000;
      if (Number.isFinite(reset)) setTimeout(tick, Math.max(1000, reset - Date.now() + 500));
    }
    intent = { intent: "response", now: Date.now(), id: e.id, ...reply };
  } catch (err) {
    synclog.done(line, http.reason(err));
    intent = { intent: "network_error", now: Date.now(), id: e.id };
  }
  clearTimeout(timer);
  // Given up meanwhile.
  if (sending !== one) return;
  sending = null;
  dispatch(intent);
  void pump();
}

/// Gives up a request the browser neither answers nor ends (D123). `again`: the app is back in front,
/// so a sync goes on at once.
function giveUpLate(again: boolean): void {
  const one = sending;
  if (one === null || Date.now() < one.until) return;
  setTimeout(() => {
    if (sending !== one) return;
    sending = null;
    one.stop.abort();
    synclog.event("gave up");
    dispatch({ intent: "network_error", now: Date.now(), id: one.id });
    if (again) dispatch({ intent: "focus", now: Date.now() });
    void pump();
  }, LATE_MS);
}

function focused(): void {
  dispatch({ intent: "focus", now: Date.now() });
  giveUpLate(true);
}

function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

function tick(): void {
  void save();
  giveUpLate(false);
  if (document.visibilityState === "visible") dispatch({ intent: "tick", now: Date.now() });
}

function openDialog(d: Exclude<R.Ui["dialog"], null>): void {
  if (ui.dialog === null) ui.dialog = d;
  else dialogs.push(d);
}

/// Runs an op at once; false when the core refused it, its reason in a toast.
function accepted(op: Op): boolean {
  const { effects } = dispatch({ intent: "run", now: Date.now(), op });
  return !effects.some((e) => e.effect === "toast" && (e.tone === "warn" || e.tone === "danger"));
}

/// Runs a form's op and closes the form. A refused one (offline, a bad link, no room in the Tag
/// catalog) stays open with what was typed (D92).
function submit(op: Op): boolean {
  if (!accepted(op)) {
    ($("add-link") ?? $("dialog-input"))?.focus();
    return false;
  }
  ui.dialog = dialogs.shift() ?? null;
  render();
  return true;
}

function closeDialog(confirmed: boolean): void {
  const d = ui.dialog;
  if (d === null) return;
  if (confirmed && "host" in d && confirmForm(d)) return;
  ui.dialog = dialogs.shift() ?? null;
  if ("host" in d) {
    if (confirmed && d.host === "sign_out") return void signOut();
    render();
    if (d.host === "query" && d.rename !== undefined) focusSaved(d.rename);
    return;
  }
  if (d.id === cutAsk) {
    cutAsk = null;
    if (confirmed) ui.clip = null;
  }
  dispatch(confirmed ? { intent: "confirmed", now: Date.now(), id: d.id } : { intent: "dismissed", id: d.id });
}

/// A form's confirm button; false when there is nothing to run and the dialog just closes.
function confirmForm(d: R.HostDialog): boolean {
  if (d.host === "add") {
    const link = $<HTMLInputElement>("add-link")?.value.trim() ?? "";
    const title = $<HTMLInputElement>("add-title")?.value.trim() ?? "";
    submit({ op: "create_bookmark", link, title, tags: d.tags, collection: d.collection });
    return true;
  }
  const value = $<HTMLInputElement>("dialog-input")?.value ?? "";
  const name = value.trim();
  if (d.host === "query") return confirmQuery(d, value);
  if (d.host === "create") {
    if (name === "") return false;
    const tag = `${d.parent ?? ""}/${name.replace(/^\//, "")}`;
    const why = session.tag_refusal(tag);
    if (why !== undefined) keepDialog({ ...d, name: value, error: why });
    else submit({ op: "create_tag", tag, description: null });
  } else if (d.host === "rename") {
    const parent = parentPath(d.tag);
    const segment = escaped(value);
    const why = session.tag_refusal(placed(d.tag) ? `${parent ?? ""}/${segment}` : segment);
    if (why !== undefined) keepDialog({ ...d, name: value, error: why });
    else submit({ op: "rename", tag: d.tag, name });
  } else if (d.host === "rename_keyword") {
    if (name === "") return false;
    const why = session.tag_refusal(escaped(name));
    if (why !== undefined) keepDialog({ ...d, name: value, error: why });
    else submit({ op: "rename_keyword", name: d.keyword, to: name });
  } else if (d.host === "describe") submit({ op: "describe", tag: d.tag, description: name === "" ? null : name });
  else return false;
  return true;
}

/// A name as one segment of a tag.
function escaped(name: string): string {
  return name.replaceAll("\\", "\\\\").replaceAll("/", "\\/");
}

/// Saves or renames a query under the typed name. A save onto another query's name is confirmed
/// once; a rename onto one is refused. Both keep the dialog with what was typed.
function confirmQuery(d: Extract<R.HostDialog, { host: "query" }>, value: string): boolean {
  const name = value.normalize("NFC").trim();
  const exists = snap.saved.some((q) => q.name === name);
  if (name === "") return false;
  if (d.rename !== undefined) {
    if (exists && name !== d.rename) keepDialog({ ...d, name: value, error: S.queryExists(name) });
    else if (submit({ op: "rename_query", from: d.rename, to: name }) && ui.dialog === null) {
      // The new name's row is drawn only once the write is in; render() moves to it then.
      renamedQuery = name;
      focusSaved(d.rename);
    }
  } else if (exists && d.taken !== name) keepDialog({ ...d, name: value, taken: name });
  else submit({ op: "save_query", name, query: R.shownFilter(snap) });
  return true;
}

/// A rename or its cancel goes back to the row, so the tree's cursor stays on the saved query (D68).
function focusSaved(name: string): void {
  if (ui.dialog === null) $("saved")?.querySelector<HTMLElement>(`[data-act="saved"][data-arg="${CSS.escape(name)}"]`)?.focus();
}

function askQuery(rename?: string): void {
  if (!snap.can_edit) return;
  openDialog({ host: "query", name: rename ?? "", rename });
  render();
}

/// Opens a saved query (page 28) in its place, else in all bookmarks, instead of the filters that were on.
/// One without text leaves 模糊 / 精確 as it is.
function openSaved(name: string): void {
  const saved = snap.saved.find((q) => q.name === name);
  if (saved === undefined) return;
  // The clicked row gives up focus, so the list's keys act on the bookmarks (D69).
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  ui.screen = "main";
  ui.pane = "list";
  clearFilters();
  const { q = "", in: place, text = "", exact = false } = saved.query;
  if (ui.phone && place !== undefined) drill(place);
  else dispatch({ intent: "show_tree", tag: place ?? null });
  setQuery(q);
  if (text !== "") dispatch({ intent: "set_text", text, exact });
}

function runSavedMenu(key: string, name: string): void {
  runTyped();
  if (key === "rename") return askQuery(name);
  if (key === "update") {
    return R.canSaveQuery(snap) ? runOp({ op: "save_query", name, query: R.shownFilter(snap) }) : render();
  }
  if (key === "delete") return runOp({ op: "delete_query", name });
  render();
}

/// A refused name (spec §8.9): the dialog stays with what was typed, the core's reason under it.
function keepDialog(d: R.HostDialog): void {
  ui.dialog = d;
  render();
  $("dialog-input")?.focus();
}

/// The core forgets every request before the cache is cleared, so a response landing during the
/// clear is ignored instead of being persisted after it (spec §8.7).
async function signOut(): Promise<void> {
  http.clearToken();
  requests.length = 0;
  cacheWrites.length = 0;
  dialogs.length = 0;
  ui.dialog = null;
  ui.screen = "main";
  ui.aside = null;
  ui.keywordSheet = false;
  ui.replacingToken = false;
  localStorage.removeItem(PREFS);
  localStorage.removeItem(LAYOUT);
  localStorage.removeItem(VIEW);
  localStorage.removeItem(SORT);
  synclog.clear();
  ui.sort = "newest";
  dispatch({ intent: "sign_out" });
  await idb.clear(db);
}

function saveToken(): void {
  const input = $<HTMLInputElement>("token");
  if (input === null) return;
  if (!http.saveToken(input.value)) {
    ui.tokenError = S.tokenEmpty;
    render();
    return;
  }
  input.value = "";
  ui.tokenError = null;
  ui.replacingToken = false;
  dispatch({ intent: "token_saved", now: Date.now() });
}

/// The search box's ✕ shows while the box holds text, on the desktop chips too (F1, page 12); on the
/// phone 模糊 / 精確 with it (page 13).
function showQueryClear(): void {
  const q = $<HTMLInputElement>("query");
  const empty = q === null || (q.value === "" && (ui.phone || snap.chips.length === 0));
  $("query-clear")?.classList.toggle("hidden", empty || q?.disabled === true);
  $("p-exact")?.classList.toggle("hidden", empty);
}

/// A keyword is picked, or leaves its group (spec §8.2, D134): a click or Enter includes, ⇧ excludes.
function toggleKeyword(name: string, exclude: boolean): void {
  const now = R.keywordMark(snap, name);
  const want: Mark = exclude ? "exclude" : "include";
  pickKeyword(name, now === want || (!exclude && now !== "none") ? "none" : want);
}

/// Sets a keyword's group from a list of keywords. On the desktop its result shows in the one view.
function pickKeyword(name: string, mark: Mark): void {
  runTyped();
  if (blockedByEdits()) return;
  if (!ui.phone) {
    ui.screen = "main";
    if (snap.view.mode !== "tree" && snap.view.mode !== "pivot") dispatch({ intent: "show_tree", tag: null });
  }
  dispatch({ intent: "set_keyword", name, mark });
}

/// The edits of a keyword's menu (D146); false for its other rows.
function editKeyword(key: string, name: string): boolean {
  const row = snap.keywords.find((k) => k.name === name);
  if (key === "rename_all") {
    if (snap.can_edit) openDialog({ host: "rename_keyword", keyword: name, name });
    render();
  } else if (key === "describe" && row?.plain) askDescribe(row.plain);
  else if (key === "delete" && row?.plain) runOp({ op: "delete_tag", tag: row.plain });
  else return false;
  return true;
}

/// A chip's tag: a path tag opens its place, a plain tag has none and filters by its name (D146).
function openTag(tag: string): void {
  if (!placed(tag)) {
    if (snap.view.mode !== "tree") dispatch({ intent: "show_tree", tag: null });
    return pickKeyword(tagSegments(tag)[0], "include");
  }
  if (ui.phone) return drill(tag);
  ui.pane = "tree";
  dispatch({ intent: "show_tree", tag });
}

/// Takes an offered keyword in place of the text typed for it; the focus stays in the box.
function takeSuggestion(name: string): void {
  if (blockedByEdits()) return;
  const q = $<HTMLInputElement>("query");
  if (q !== null) q.value = "";
  ui.suggest = null;
  setBox("");
  pickKeyword(name, "include");
}

/// Clears the keywords and the text; the place, the collection and the switches stay (D134).
function clearFilters(): void {
  const waited = forgetTyped();
  const q = $<HTMLInputElement>("query");
  if (q !== null) q.value = "";
  ui.suggest = null;
  if (snap.view.query !== "" || snap.view.text !== "") dispatch({ intent: "clear_filters" });
  else if (waited) render();
}

/// A move of bookmarks off `from`: in subtree mode at that tag it moves every tag inside the
/// subtree (`view.subtree-mode`), else the one tag.
function moveOp(ids: number[], from: string, to: string, within: boolean): Op {
  return within ? { op: "move_within", ids, root: from, to } : { op: "move_tag", ids, from, to };
}

/// A redraw between the press and the release of the mouse replaces the pressed row, and then no
/// `click` comes (D105, D116); what would redraw by itself waits here for the release.
let mouseDown = false;
const late: (() => void)[] = [];

function whenReleased(f: () => void): void {
  if (mouseDown) late.push(f);
  else f();
}

/// Text typed in the search box that has not run yet; until it has, a redraw leaves the box alone
/// (D99).
let typed: { text: string; timer: number } | null = null;

function typeQuery(text: string): void {
  if (typed !== null) clearTimeout(typed.timer);
  typed = { text, timer: window.setTimeout(() => whenReleased(runTyped), QUERY_DEBOUNCE_MS) };
}

/// Drops text that has not run; whether there was any.
function forgetTyped(): boolean {
  if (typed === null) return false;
  clearTimeout(typed.timer);
  typed = null;
  return true;
}

/// Runs what is typed now, before an action that reads or changes the filters.
function runTyped(): void {
  if (typed !== null) setBox(typed.text);
}

/// Filters by what the search box holds.
function setBox(text: string): void {
  const waited = forgetTyped();
  if (text !== snap.view.text) dispatch({ intent: "set_text", text, exact: snap.view.exact });
  else if (waited) render();
}

/// Sets the query; typed text that has not run gives way to it.
function setQuery(query: string): void {
  const waited = forgetTyped();
  if (query !== snap.view.query) dispatch({ intent: "set_query", query });
  else if (waited) render();
}

function openLink(): void {
  const b = R.current(snap, ui);
  const href = b === undefined ? null : R.safeLink(b.link);
  if (href !== null) window.open(href, "_blank", "noopener,noreferrer");
}

// ---- Multi-select and the tag picker (page 21) ----------------------------------------------------

function toggleCheck(id: number): void {
  if (blockedByEdits()) return;
  if (!ui.checked.delete(id)) ui.checked.add(id);
  ui.anchor = id;
  render();
}

/// ⌘-click or Space on a folder row (D55): picks it or drops it.
function togglePick(path: string): void {
  if (blockedByEdits()) return;
  if (!ui.picked.delete(path)) ui.picked.add(path);
  ui.anchor = path;
  render();
}

/// The row index of a bookmark id or a folder path among the folder rows then the bookmarks.
function rowIndex(key: number | string): number {
  if (typeof key === "string") return snap.folders.findIndex((r) => r.path === key);
  const i = snap.list.findIndex((b) => b._id === key);
  return i < 0 ? -1 : snap.folders.length + i;
}

/// Shift-click: picks every row from the anchor to `key`, folder rows and bookmarks alike (D55).
function checkRange(key: number | string): void {
  const from = rowIndex(ui.anchor ?? key);
  const to = rowIndex(key);
  if (from < 0 || to < 0) return typeof key === "string" ? togglePick(key) : toggleCheck(key);
  if (blockedByEdits()) return;
  const n = snap.folders.length;
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    if (i < n) ui.picked.add(snap.folders[i].path);
    else ui.checked.add(snap.list[i - n]._id);
  }
  render();
}

/// The picks when a folder row is among them (D55), else null.
function pickedGroup(): R.Group | null {
  if (ui.picked.size === 0) return null;
  return {
    folders: snap.folders.filter((r) => ui.picked.has(r.path)).map((r) => r.path),
    ids: snap.list.filter((b) => ui.checked.has(b._id)).map((b) => b._id),
    from: treeTag(),
    within: R.subtreeShown(snap),
  };
}

/// One op for the picks moved (or, `copy`, linked) to `target` (D55): folders move or link with
/// their subtrees, bookmarks move off the tag shown or gain the tag; one part stays a plain op.
function groupOp(g: R.Group, target: string | null, copy: boolean): Op | null {
  const ops: Op[] = g.folders.map((tag) =>
    copy ? { op: "link_folder", tag, parent: target } : { op: "reparent", tag, parent: target }
  );
  if (g.ids.length > 0) {
    if (target === null) {
      hostToast(S.groupNoTop, "danger");
      return null;
    }
    ops.push(!copy && g.from !== null ? moveOp(g.ids, g.from, target, g.within) : { op: "add_tag", ids: g.ids, tag: target });
  }
  return ops.length === 1 ? ops[0] : { op: "group", ops };
}

/// Clears every pick (D55).
/// Drops the multi-select and every row highlight (D78); false when the list shows neither.
function unselect(): boolean {
  const lit = !ui.unselected && (R.folderAt(snap, ui) >= 0 || snap.list.length > 0);
  if (!lit && ui.checked.size === 0 && ui.picked.size === 0) return false;
  if (blockedByEdits()) return true;
  clearPicks();
  ui.anchor = null;
  ui.unselected = true;
  render();
  return true;
}

function clearPicks(): void {
  ui.checked.clear();
  ui.picked.clear();
}

/// 移動到… or 連結到… on the picks (D55): one target from the picker.
function openGroupPicker(g: R.Group, copy: boolean): void {
  if (!snap.can_edit) return;
  const app = $("app")?.getBoundingClientRect();
  const row = $("list")?.querySelector(`[data-act=folder][data-arg="${CSS.escape(g.folders[g.folders.length - 1] ?? "")}"]`);
  const r = (row ?? $("list"))?.getBoundingClientRect();
  if (app === undefined || r === undefined) return;
  const top = Math.max(56, Math.min(r.bottom - app.top + 4, app.height - 360));
  ui.picker = { mode: "group", tag: null, ids: [], typed: "", chosen: [], options: [], highlighted: 0, top, left: r.left - app.left + 80, copy, group: g };
  complete("");
  render();
  $("picker-input")?.focus();
}

/// ⌘X or ⌘C on the picks (D55).
function clipGroup(g: R.Group, cut: boolean): void {
  ui.clip = { what: "group", cut, ...g };
  const what = S.picked(g.folders.length, g.ids.length);
  hostToast(cut ? S.cutGroup(what) : S.copyGroup(what));
  render();
}

/// The tag picker on the targets: `add` links tags (T), `retag` moves them off the shown tag (the
/// bookmark menu's 移動到…, D39).
function openPicker(mode: "add" | "retag" = "add"): void {
  const ids = R.targets(snap, ui);
  if (!snap.can_edit || ids.length === 0) return;
  const app = $("app")?.getBoundingClientRect();
  const anchor = $("list")?.querySelector(`[data-act=row][data-arg="${ids[ids.length - 1]}"]`) ?? $("detail");
  const r = anchor?.getBoundingClientRect();
  if (app === undefined || r === undefined) return;
  const fromDetail = anchor?.id === "detail";
  const top = fromDetail ? r.top - app.top + 120 : Math.min(r.bottom - app.top + 4, app.height - 360);
  const left = fromDetail ? r.left - app.left - 400 : r.left - app.left + 80;
  const tag = mode === "retag" && snap.view.mode === "tree" ? snap.view.tag : null;
  if (mode === "retag" && tag === null) return;
  ui.picker = { mode, tag, ids, typed: "", chosen: [], options: [], highlighted: 0, top: Math.max(56, top), left };
  complete("");
  render();
  $("picker-input")?.focus();
}

/// 移動到… and 合併到…: the picker chooses one existing tag for `tag`, beside its tree row.
function openTargetPicker(mode: "move" | "merge", tag: string, suggest: string[] = []): void {
  if (!snap.can_edit) return;
  if (ui.phone) return openSheet({ mode, tag, suggest });
  const app = $("app")?.getBoundingClientRect();
  const row = $("side")?.querySelector(`[data-act=tag][data-arg="${CSS.escape(tag)}"]`) ?? $("side");
  const r = row?.getBoundingClientRect();
  if (app === undefined || r === undefined) return;
  const top = Math.max(56, Math.min(r.top - app.top, app.height - 360));
  ui.picker = { mode, tag, ids: [], typed: "", chosen: [], options: [], highlighted: 0, top, left: r.right - app.left + 8, suggest };
  complete("");
  render();
  $("picker-input")?.focus();
}

function closePicker(): void {
  const mode = ui.picker?.mode;
  if (mode !== "form") ui.pane = mode === "add" || mode === "group" ? "list" : "tree";
  ui.picker = null;
  render();
  if (mode === "form") $("app")?.querySelector<HTMLElement>("[data-act=add_picker]")?.focus();
}

// ---- Add form (page 22) ---------------------------------------------------------------------------

function openAdd(): void {
  if (!snap.can_edit || ui.dialog !== null) return;
  openDialog({ host: "add", tags: [], collection: -1, duplicates: [] });
  render();
}

/// The tag picker over the add form: its tags go to the form, not to bookmarks.
function openFormPicker(): void {
  if (ui.phone) return openSheet({ mode: "form" });
  const app = $("app")?.getBoundingClientRect();
  const r = $("app")?.querySelector("[data-act=add_picker]")?.getBoundingClientRect();
  if (app === undefined || r === undefined) return;
  const top = Math.max(56, Math.min(r.bottom - app.top + 4, app.height - 360));
  ui.picker = { mode: "form", tag: null, ids: [], typed: "", chosen: [], options: [], highlighted: 0, top, left: r.left - app.left };
  complete("");
  render();
  $("picker-input")?.focus();
}

/// The tags a typed text can make (D146): as it is with a leading `/`; else a plain tag and a path tag, or
/// the path tag alone where only a place fits. `a/b` is no tag, so its plain form is the one name `a\/b`.
function typedTags(t: string, places: boolean): string[] {
  if (t === "") return [];
  if (placed(t)) return [t];
  if (places) return [`/${t}`];
  return t.replace(/\\./g, "").includes("/") ? [`/${t}`, escaped(t)] : [t, `/${t}`];
}

/// Completions for what is typed; the last rows create the typed tag when it is new.
function complete(typed: string): void {
  const p = ui.picker;
  if (p === null) return;
  p.typed = typed;
  const t = typed.trim();
  if (p.mode === "group") {
    // One existing target outside every picked folder (D55); the top level only for folders alone.
    const folders = p.group?.folders ?? [];
    const outside = (path: string) => !folders.some((f) => path === f || path.startsWith(`${f}/`));
    p.options = session.complete(typed, true, PICKER_OPTIONS + 8)
      .filter((h: Completion) => outside(h.path))
      .slice(0, PICKER_OPTIONS)
      .map((h: Completion) => ({ path: h.path, count: h.count }));
    if (t === "" && !p.copy && (p.group?.ids.length ?? 0) === 0) p.options.unshift({ path: "", top: true });
    p.highlighted = 0;
    return;
  }
  if (p.mode === "move" || p.mode === "merge") {
    // One existing target of its own kind; never the tag itself or a tag below it (the core refuses those).
    const tag = p.tag ?? "";
    const hits: Completion[] = session.complete(typed, placed(tag), placed(tag) ? PICKER_OPTIONS + 4 : ALL_TAGS);
    p.options = hits
      .filter((h) => placed(h.path) === placed(tag) && h.path !== tag && !h.path.startsWith(`${tag}/`))
      .slice(0, PICKER_OPTIONS)
      .map((h) => ({ path: h.path, count: h.count }));
    if (p.mode === "move" && t === "" && tagSegments(tag).length > 1) p.options.unshift({ path: "", top: true });
    if (t === "" && p.suggest !== undefined && p.suggest.length > 0) {
      const count = (path: string) => session.complete(path, false, 4).find((h: Completion) => h.path === path)?.count;
      const first = p.suggest.map((path) => ({ path, count: count(path) }));
      p.options = [...first, ...p.options.filter((o) => !p.suggest?.includes(o.path))].slice(0, PICKER_OPTIONS);
    }
    p.highlighted = 0;
    return;
  }
  const places = p.mode === "retag" || p.mode === "copytag";
  const hits: Completion[] = session.complete(typed, places, PICKER_OPTIONS);
  p.options = hits.filter((h) => !p.chosen.includes(h.path)).map((h) => ({ path: h.path, count: h.count }));
  for (const path of typedTags(t, places)) {
    if (!hits.some((h) => h.path === path) && !p.chosen.includes(path)) p.options.push({ path, create: true });
  }
  // One target for the phone's 移動到… and 連結到… on a tag; never the tag itself.
  if (p.mode === "retag" || p.mode === "copytag") p.options = p.options.filter((o) => o.path !== p.tag);
  p.highlighted = 0;
}

/// Tab: keeps the highlighted tag as a chip and clears the input for another.
function chooseHighlighted(): void {
  const p = ui.picker;
  const o = p?.options[p.highlighted];
  if (p === null || o === undefined || p.mode === "move" || p.mode === "merge" || p.mode === "group") return;
  if (p.mode === "retag" || p.mode === "copytag") return;
  if (!tagsOk([o.path])) return;
  p.chosen.push(o.path);
  const input = $<HTMLInputElement>("picker-input");
  if (input !== null) input.value = "";
  complete("");
  render();
}

/// Enter or a click: adds the collected tags, plus the highlighted one when something is typed
/// (or `pick`, the option clicked), to every target. A refused pick keeps the picker (D92).
function applyPicker(pick?: number): void {
  const p = ui.picker;
  if (p === null) return;
  if (p.mode === "move" || p.mode === "merge") {
    const o = p.options[pick ?? p.highlighted];
    const tag = p.tag;
    if (o === undefined || tag === null) return;
    const parent = o.top ? null : o.path;
    if (!accepted(p.mode === "move" ? { op: "reparent", tag, parent } : { op: "merge", from: tag, into: o.path })) return;
    ui.picker = null;
    ui.pane = "tree";
    return render();
  }
  if (p.mode === "group") {
    const o = p.options[pick ?? p.highlighted];
    if (o === undefined || p.group === undefined) return;
    const op = groupOp(p.group, o.top ? null : o.path, p.copy === true);
    if (op === null || !accepted(op)) return;
    ui.picker = null;
    ui.pane = "list";
    return render();
  }
  if (p.mode === "retag" || p.mode === "copytag") {
    const o = p.options[pick ?? p.highlighted];
    const tag = p.tag;
    if (o === undefined || tag === null || !tagsOk([o.path])) return;
    const op: Op = p.mode === "retag"
      ? moveOp(p.ids, tag, o.path, R.subtreeShown(snap) && snap.view.tag === tag)
      : { op: "link_folder", tag, parent: o.path };
    if (!accepted(op)) return;
    ui.picker = null;
    return render();
  }
  const tags = [...p.chosen];
  const extra = pick ?? (p.typed.trim() !== "" ? p.highlighted : undefined);
  const o = extra === undefined ? undefined : p.options[extra];
  if (o !== undefined && !tags.includes(o.path)) tags.push(o.path);
  if (tags.length === 0 || !tagsOk(tags)) return;
  if (p.mode === "form") {
    ui.picker = null;
    const form = R.addFormOf(ui);
    if (form !== null) form.tags = [...form.tags, ...tags.filter((t) => !form.tags.includes(t))];
    render();
    $("app")?.querySelector<HTMLElement>("[data-act=add_picker]")?.focus();
    return;
  }
  for (const tag of tags) if (!accepted({ op: "add_tag", ids: p.ids, tag })) return;
  ui.picker = null;
  ui.pane = "list";
  clearPicks();
  ui.anchor = null;
  ui.selecting = false;
  render();
}

function onPickerKey(ev: KeyboardEvent, input: HTMLInputElement): void {
  const p = ui.picker;
  if (p === null) return;
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    const n = p.options.length;
    if (n > 0) p.highlighted = (p.highlighted + (ev.key === "ArrowDown" ? 1 : n - 1)) % n;
    render();
  } else if (ev.key === "Enter") applyPicker();
  else if (ev.key === "Tab") chooseHighlighted();
  else if (ev.key === "Escape") closePicker();
  else if (ev.key === "Backspace" && input.value === "" && p.chosen.length > 0) {
    p.chosen.pop();
    complete("");
    render();
  } else return;
  ev.preventDefault();
}

// ---- Tag menu, Cut/Copy/Paste, drag (pages 23, 24) ----------------------------------------------

/// Downloads the core's backup file (spec §8.7); the token never reaches the core.
function exportJson(): void {
  const now = Date.now();
  const name = R.exportName(now);
  const url = URL.createObjectURL(new Blob([session.export(now)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  hostToast(S.exported(snap.total, name));
}

function hostToast(text: string, tone: Tone = "info"): void {
  run({ effect: "toast", id: -1, text, tone });
  render();
}

/// Typed tag paths the core would refuse are toasted with its reason before anything closes.
function tagsOk(tags: string[]): boolean {
  for (const t of tags) {
    const why = session.tag_refusal(t);
    if (why !== undefined) {
      hostToast(why, "danger");
      return false;
    }
  }
  return true;
}

/// Opens the tag menu at a point in the app, or beside the tag's tree row.
/// Opens the desktop menu on a tag, a keyword or bookmarks (D39), at the pointer or, from the
/// keyboard, under the row it is on.
function openMenu(on: R.MenuOn, at?: { x: number; y: number }): void {
  const app = $("app")?.getBoundingClientRect();
  if (app === undefined) return;
  let top: number;
  let left: number;
  if (at !== undefined) {
    top = at.y - app.top;
    left = at.x - app.left;
  } else {
    const row = on.kind === "sort"
      ? null
      : on.kind === "tag"
      ? $("side")?.querySelector(`[data-act=tag][data-arg="${CSS.escape(on.tag)}"]`)
      : on.kind === "keyword"
      ? $("keywords")?.querySelector(`[data-act=keyword][data-arg="${CSS.escape(on.name)}"]`)
      : on.kind === "saved"
      ? $("saved")?.querySelector(`[data-act=saved][data-arg="${CSS.escape(on.name)}"]`)
      : on.kind === "group"
      ? $("list")?.querySelector(`[data-act=folder][data-arg="${CSS.escape(on.group.folders.at(-1) ?? "")}"]`)
      : $("list")?.querySelector(`[data-act=row][data-arg="${on.ids[on.ids.length - 1]}"]`);
    const r = row?.getBoundingClientRect();
    top = (r?.bottom ?? 120) - app.top;
    left = (r?.left ?? 0) - app.left + 120;
  }
  ui.menu = { ...on, highlighted: null, top: 0, left: 0 };
  const height = 40 + R.menuItems(snap, ui).length * 28;
  ui.menu.top = Math.max(8, Math.min(top, app.height - height));
  ui.menu.left = Math.min(left, app.width - (on.kind === "sort" ? 176 : 240));
  ui.picker = null;
  render();
}

/// The sort menu, hanging from its button's right edge; `key` opens it on the order in use.
function openSortMenu(button: Element, key: boolean): void {
  const r = button.getBoundingClientRect();
  openMenu({ kind: "sort" }, { x: r.right - 160, y: r.bottom + 4 });
  if (!key || ui.menu === null) return;
  ui.menu.highlighted = ui.sort;
  render();
}

/// The bookmark menu (D39) on the targets: a right-click on a row outside them picks that row first.
function openBookmarkMenu(at?: { x: number; y: number }): void {
  const g = pickedGroup();
  if (g !== null) return openMenu({ kind: "group", group: g }, at);
  const ids = R.targets(snap, ui);
  if (ids.length > 0) openMenu({ kind: "bookmark", ids }, at);
}

function closeMenu(): void {
  ui.menu = null;
  render();
}

function onMenuKey(ev: KeyboardEvent): void {
  const m = ui.menu;
  if (m === null) return;
  const keys = R.menuItems(snap, ui).flatMap((i) => (i === "separator" || i.disabled ? [] : [i.key]));
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    const at = m.highlighted === null ? -1 : keys.indexOf(m.highlighted);
    const n = keys.length;
    m.highlighted = keys[ev.key === "ArrowDown" ? (at + 1) % n : (at <= 0 ? n - 1 : at - 1)];
    render();
  } else if ((ev.key === "Enter" || (ev.key === " " && m.kind === "sort")) && m.highlighted !== null) runMenu(m.highlighted);
  else if (ev.key === "Escape" || ev.key === "Tab") closeMenu();
  else return;
  ev.preventDefault();
}

function runMenu(key: string): void {
  const m = ui.menu;
  ui.menu = null;
  if (m === null) return;
  if (m.kind === "sort") return setSort(key as Sort);
  if (m.kind === "keyword") {
    if (key === "include" || key === "any" || key === "exclude" || key === "none") {
      if (key === R.keywordMark(snap, m.name)) return render();
      // A chip filters the page that is shown, the Inbox too.
      if (m.chip) return void dispatch({ intent: "set_keyword", name: m.name, mark: key });
      return pickKeyword(m.name, key);
    }
    if (editKeyword(key, m.name)) return;
    if (key === "pivot" && !blockedByEdits()) {
      ui.pane = "tree";
      ui.screen = "main";
      ui.keyword = m.name;
      return void dispatch({ intent: "show_pivot", keyword: m.name, path: [] });
    }
    return render();
  }
  if (m.kind === "saved") return runSavedMenu(key, m.name);
  if (m.kind === "bookmark") return runBookmarkMenu(key, m.ids);
  if (m.kind === "group") return runGroupMenu(key, m.group);
  const tag = m.tag;
  ui.pane = "tree";
  switch (key) {
    case "rename":
      return askRename(tag);
    case "move":
    case "merge":
      return openTargetPicker(key, tag);
    case "describe":
      return askDescribe(tag);
    case "create":
      return askCreate(tag);
    case "cut":
    case "copy":
      return clipTag(tag, key === "cut");
    case "paste":
      return paste(tag);
    case "delete":
      return runOp({ op: "delete_tag", tag });
  }
  render();
}

/// A menu row on several picks (D55).
function runGroupMenu(key: string, g: R.Group): void {
  ui.pane = "list";
  switch (key) {
    case "move":
    case "link":
      return openGroupPicker(g, key === "link");
    case "cut":
    case "copy":
      return clipGroup(g, key === "cut");
    case "delete": {
      const ops: Op[] = g.folders.map((tag) => ({ op: "delete_tag", tag }));
      return runOp(ops.length === 1 ? ops[0] : { op: "group", ops });
    }
  }
  render();
}

/// A bookmark menu row (D39): each does what its key or click does.
function runBookmarkMenu(key: string, ids: number[]): void {
  ui.pane = "list";
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  if (key.startsWith("chip:")) {
    const path = key.slice(5);
    if (blockedByEdits()) return render();
    return openTag(path);
  }
  switch (key) {
    case "open":
      return openLink();
    case "edit": {
      render();
      const title = $<HTMLInputElement>("edit-title");
      title?.focus();
      title?.select();
      return;
    }
    case "add":
      return openPicker();
    case "retag":
      return openPicker("retag");
    case "remove":
      if (tag !== null) return runOp(R.subtreeShown(snap) ? { op: "remove_within", ids, root: tag } : { op: "remove_tag", ids, tag });
      break;
    case "delete":
      return runOp({ op: "delete_bookmarks", ids });
  }
  render();
}

function askRename(tag: string, name = tagSegments(tag).at(-1) ?? ""): void {
  if (!snap.can_edit) return;
  openDialog({ host: "rename", tag, name });
  render();
}

function askDescribe(tag: string): void {
  if (!snap.can_edit) return;
  // A tag row of the list may have no row in the tree, when its parent is closed there.
  const row = [...snap.tree, ...snap.folders].find((r) => r.path === tag) ?? snap.keywords.find((k) => k.plain === tag);
  openDialog({ host: "describe", tag, description: row?.description ?? "" });
  render();
}

/// 新增子 tag… (`parent`) or the sidebar's ＋ (top level): an empty tag in the Tag catalog.
function askCreate(parent: string | null): void {
  if (!snap.can_edit) return;
  openDialog({ host: "create", parent });
  render();
}

// ---- Health offers (spec §8.6, page 25) ---------------------------------------------------------

/// Each finding's single operation: a target picker for merge and move (the dialog the "…" names),
/// the rename dialog for a bad name, the core's confirmation for delete, the query or the
/// bookmarks for 檢視.
function runOffer(index: number): void {
  const f = snap.health?.findings[index]?.finding;
  if (f === undefined) return;
  const o = f.offer;
  switch (o.offer) {
    case "merge_into_parent": {
      const parent = parentPath(o.tag);
      return openTargetPicker("merge", o.tag, parent === null ? [] : [parent]);
    }
    case "merge":
      return openTargetPicker("merge", o.tags[0], o.tags.slice(1));
    case "move":
      return openTargetPicker("move", o.tag);
    case "delete_tag":
      return runOp({ op: "delete_tag", tag: o.tag });
    case "remove_tag":
      return runOp({ op: "remove_tag", ids: o.ids, tag: o.tag });
    case "rename":
      return askRename(o.tag);
    case "normalize":
      // The rename dialog confirms the normalized name; an existing tag so spelled absorbs it.
      return askRename(o.tag, o.name);
    case "view":
      if (o.query !== null) {
        clearFilters();
        ui.aside = null;
        dispatch({ intent: "show_tree", tag: null });
        return setQuery(o.query);
      }
      openDialog({ host: "bookmarks", label: f.label, bookmarks: session.bookmarks(o.ids) });
      return render();
  }
}

/// Shows a bookmark in a view that lists it: its first place in the tree, all bookmarks, or the Inbox.
function gotoBookmark(id: number): void {
  const b: Bookmark | undefined = session.bookmarks([id])[0];
  ui.dialog = dialogs.shift() ?? null;
  if (b === undefined) return render();
  ui.screen = "main";
  ui.pane = "list";
  const tag = b.tags.find(placed);
  if (b.tags.length === 0) dispatch({ intent: "show_inbox" });
  else if (tag === undefined) dispatch({ intent: "show_tree", tag: null });
  else {
    ui.aside = null;
    if (ui.phone) drill(tag);
    else dispatch({ intent: "show_tree", tag });
  }
  dispatch({ intent: "select", ids: [id] });
}

function clipTag(tag: string, cut: boolean): void {
  ui.clip = { what: "tag", cut, tag };
  hostToast(cut ? S.cutTag(tag) : S.copyTag(tag));
  render();
}

/// ⌘X or ⌘C in the list: bookmarks cut in the tree view remember the tag shown, so Paste moves
/// them; anywhere else there is no tag to replace, so Cut is a Copy (taganize-design guidance).
function clipBookmarks(cut: boolean): void {
  const ids = R.targets(snap, ui);
  if (ids.length === 0) return;
  const from = snap.view.mode === "tree" ? snap.view.tag : null;
  const moving = cut && from !== null;
  ui.clip = { what: "bookmarks", cut: moving, ids, from, within: moving && R.subtreeShown(snap) };
  hostToast(moving ? S.cutBookmarks(ids.length) : S.copyBookmarks(ids.length));
  render();
}

/// Paste onto a tag: a cut moves, a copy links (a copied tag links as a folder, D45). A cut is used once.
function paste(target: string | null): void {
  const c = ui.clip;
  if (c === null || !snap.can_edit) return;
  if (target === null) return hostToast(S.pasteNoTarget);
  let op: Op;
  if (c.what === "group") {
    const g = groupOp(c, target, !c.cut);
    if (g === null) return;
    op = g;
  } else if (c.what === "tag") {
    op = c.cut ? { op: "reparent", tag: c.tag, parent: target } : { op: "link_folder", tag: c.tag, parent: target };
  } else if (c.cut && c.from !== null) op = moveOp(c.ids, c.from, target, c.within);
  else op = { op: "add_tag", ids: c.ids, tag: target };
  const out = dispatch({ intent: "run", now: Date.now(), op });
  if (!c.cut) return;
  // A cut stays until its move is under way: not after a refusal or a paste where it already is,
  // and after a confirmation only once it is confirmed.
  const noop = c.what === "group" ? false : c.what === "tag" ? parentPath(c.tag) === target : c.from === target;
  const refused = out.effects.some((e) => e.effect === "toast" && e.tone === "danger");
  const ask = out.effects.find((e) => e.effect === "confirm");
  if (ask !== undefined) cutAsk = ask.id;
  else if (!noop && !refused) ui.clip = null;
  render();
}

/// The confirmation a pasted cut waits on; confirming it ends the cut.
let cutAsk: number | null = null;

/// The tag under the tree cursor, the target of Paste and of the tree keys.
function treeTag(): string | null {
  return snap.view.mode === "tree" ? snap.view.tag : null;
}

function onDragStart(ev: DragEvent): void {
  // A cancelled drag may have left its source here (D86); a drag of selected text starts at a text node.
  onDragEnd();
  const el = ev.target instanceof Element
    ? ev.target.closest<HTMLElement>("[data-act=row],[data-act=tag],[data-act=folder]")
    : null;
  if (el === null || !snap.can_edit || ev.dataTransfer === null) return;
  // The drop highlight redraws the side tree, so the dragged row may be off the page by the end of
  // the drag, where its `dragend` no longer reaches the document.
  el.addEventListener("dragend", onDragEnd, { once: true });
  const arg = el.dataset.arg ?? "";
  let label: string;
  const g = pickedGroup();
  const inGroup = g !== null &&
    (el.dataset.act === "folder" ? ui.picked.has(arg) : el.dataset.act === "row" && ui.checked.has(Number(arg)));
  if (g !== null && inGroup) {
    // A picked row drags every pick (D55).
    ui.drag = { what: "group", group: g };
    label = S.picked(g.folders.length, g.ids.length);
    ev.dataTransfer.setData("text/plain", [...g.folders, ...g.ids.map((i) => snap.list.find((b) => b._id === i)?.link ?? "")].join("\n"));
  } else if (el.dataset.act === "row") {
    const id = Number(arg);
    const ids = ui.checked.has(id) ? R.targets(snap, ui) : [id];
    ui.drag = { what: "bookmarks", ids, from: treeTag(), within: R.subtreeShown(snap) };
    label = S.dragCount(ids.length);
    ev.dataTransfer.setData("text/plain", ids.map((i) => snap.list.find((b) => b._id === i)?.link ?? "").join("\n"));
  } else {
    ui.drag = { what: "tag", tag: arg };
    label = arg;
    ev.dataTransfer.setData("text/plain", arg);
  }
  ev.dataTransfer.effectAllowed = "copyMove";
  // The drag image is the chip of page 23: a link icon and what is dragged.
  const chip = document.createElement("div");
  chip.className =
    "fixed -left-96 top-0 flex items-center gap-1.5 rounded-control border border-accent bg-canvas px-2 py-1 text-caption text-accent";
  chip.textContent = label;
  document.body.append(chip);
  ev.dataTransfer.setDragImage(chip, -8, -8);
  setTimeout(() => chip.remove(), 0);
  render();
}

function onDragOver(ev: DragEvent): void {
  const d = ui.drag;
  const row = (ev.target as Element | null)?.closest<HTMLElement>("[data-act=tag],[data-act=folder],[data-drop]");
  // The tree top is "" (D48): only a tag below the top level drops there; a bookmark cannot hold it.
  const tag = row?.dataset.drop === "root" ? "" : row?.dataset.arg;
  const inside = (f: string) => tag === f || (tag ?? "").startsWith(`${f}/`);
  const legal = d !== null && tag !== undefined &&
    (d.what === "group"
      ? (tag === "" ? d.group.ids.length === 0 : !d.group.folders.some(inside))
      : tag === ""
      ? d.what === "tag" && parentPath(d.tag) !== null
      : d.what !== "tag" || (tag !== d.tag && !tag.startsWith(`${d.tag}/`)));
  if (!legal) {
    if (ui.drop !== null) {
      ui.drop = null;
      render();
    }
    return;
  }
  ev.preventDefault();
  const copy = ev.shiftKey;
  if (ev.dataTransfer !== null) ev.dataTransfer.dropEffect = copy ? "copy" : "move";
  if (ui.drop?.tag !== tag || ui.drop.copy !== copy) {
    ui.drop = { tag, copy };
    render();
  }
}

/// Plain drag moves, ⇧-drag links, adding the tag (spec §8.8); a tag dragged onto a tag moves under it.
function onDrop(ev: DragEvent): void {
  const d = ui.drag;
  const drop = ui.drop;
  ui.drag = null;
  ui.drop = null;
  if (d === null || drop === null) return render();
  ev.preventDefault();
  if (d.what === "group") {
    const op = groupOp(d.group, drop.tag === "" ? null : drop.tag, drop.copy);
    if (op !== null) runOp(op);
    else render();
  } else if (d.what === "tag") {
    const parent = drop.tag === "" ? null : drop.tag;
    if (drop.copy) runOp({ op: "link_folder", tag: d.tag, parent });
    else runOp({ op: "reparent", tag: d.tag, parent });
  } else if (!drop.copy && d.from !== null) runOp(moveOp(d.ids, d.from, drop.tag, d.within));
  else runOp({ op: "add_tag", ids: d.ids, tag: drop.tag });
}

function onDragEnd(): void {
  if (ui.drag === null && ui.drop === null) return;
  ui.drag = null;
  ui.drop = null;
  render();
}

/// Del and the panel's 移除 button (D59): take the targets out of the viewed tag, never delete.
function removeSelected(): void {
  if (ui.picked.size > 0) return hostToast(S.deleteFoldersByMenu);
  const tag = snap.view.mode === "tree" ? snap.view.tag : null;
  const ids = R.targets(snap, ui);
  if (tag !== null && ids.length > 0) {
    runOp(snap.view.subtree ? { op: "remove_within", ids, root: tag } : { op: "remove_tag", ids, tag });
  }
}

function deleteSelected(): void {
  const ids = R.targets(snap, ui);
  if (ids.length > 0) runOp({ op: "delete_bookmarks", ids });
}

// ---- Gestures -----------------------------------------------------------------------------------

/// A click on a row of the tree ("" is root) selects it; on the selected row it clears the place, as a
/// keyword's does (D146). On a row that folds, the second click of a double-click never clears.
function clickPlace(tag: string, clicks: number): void {
  const here = ui.screen === "main" && onPlace(tag);
  const folds = tag === "" ? snap.tree.length > 0 : snap.tree.find((r) => r.path === tag)?.has_children;
  ui.screen = "main";
  ui.pane = "tree";
  if (here && !(folds && clicks > 1)) dispatch({ intent: "show_tree", tag: null });
  else dispatch({ intent: "show_tree", tag: tag || null, root: tag === "" });
}

/// Whether the tree's row `tag` is the selected one.
function onPlace(tag: string): boolean {
  const v = snap.view;
  return v.mode === "tree" && (tag === "" ? v.root : v.tag === tag);
}

function onClick(ev: MouseEvent): void {
  const target = ev.target as Element | null;
  if (ui.picker !== null && !target?.closest("#picker")) closePicker();
  const sorting = ui.menu?.kind === "sort";
  // A second click on a chip only closes its menu.
  const chipMenu = ui.menu?.kind === "keyword" && ui.menu.chip === true &&
    ui.menu.name === target?.closest<HTMLElement>("[data-act=chip_menu]")?.dataset.arg;
  if (ui.menu !== null && !target?.closest("#menu")) closeMenu();
  if (ui.moreChips && !target?.closest("#menu, #chip-more, #chips-more")) {
    ui.moreChips = false;
    render();
  }
  // A tap outside the phone menu only closes it (iOS).
  if (ui.phoneMenu !== null && !target?.closest("#menu")) return closePhoneMenu();
  const el = target?.closest<HTMLElement>("[data-act]");
  // A click on the list's empty space drops the multi-select and the row highlight (D54, D78).
  if ((el === null || el === undefined) && target?.closest("#list")) {
    unselect();
    return;
  }
  if (el === null || el === undefined) return;
  const arg = el.dataset.arg ?? "";
  const moves = ["nav", "root", "tag", "crumb", "chip", "keyword", "collection", "saved", "pivot"];
  if (moves.includes(el.dataset.act ?? "") && blockedByEdits()) return;
  switch (el.dataset.act) {
    case "undo":
    case "redo":
      dispatch({ intent: el.dataset.act, now: Date.now(), record: Number(arg) });
      break;
    case "nav":
      ui.screen = arg === "settings" ? "settings" : "main";
      if (arg === "inbox") dispatch({ intent: "show_inbox" });
      else if (arg === "health") dispatch({ intent: "show_health" });
      else render();
      break;
    case "root":
    case "tag":
      clickPlace(arg, ev.detail);
      break;
    case "folder":
      if (blockedByEdits()) break;
      ui.pane = "list";
      if (ev.metaKey || ev.ctrlKey) {
        // The first ⌘-click keeps the cursor's folder row too (D55).
        if (ui.picked.size === 0 && ui.checked.size === 0 && ui.folder !== null && ui.folder !== arg && R.folderAt(snap, ui) >= 0) {
          ui.picked.add(ui.folder);
        }
        togglePick(arg);
      } else if (ev.shiftKey) checkRange(arg);
      else {
        clearPicks();
        ui.anchor = arg;
      }
      ui.folder = arg;
      ui.unselected = false;
      render();
      break;
    case "chip":
      // The filters stay (D134).
      openTag(arg);
      break;
    case "pivot":
      if (!ui.phone) {
        ui.pane = "tree";
        ui.screen = "main";
      }
      showPivot(JSON.parse(arg));
      break;
    case "crumb":
      dispatch({ intent: "show_tree", tag: arg === "" ? null : arg, root: arg === "" });
      break;
    case "toggle":
      ev.stopPropagation();
      if (arg === "") {
        ui.rootFolded = !ui.rootFolded;
        render();
      } else if (snap.view.mode === "pivot") {
        dispatch({ intent: "toggle_pivot", path: JSON.parse(arg) });
        // Closing above the selected row moves the selection up to the closed row (D72).
        const here = JSON.stringify(snap.pivot?.path);
        if (!R.pivotRows(snap).some((r) => JSON.stringify(r.path) === here)) showPivot(JSON.parse(arg));
      } else dispatch({ intent: "toggle_open", tag: arg });
      break;
    case "keyword":
      if (!ui.phone) ui.pane = "keywords";
      ui.keyword = arg;
      toggleKeyword(arg, ev.shiftKey);
      break;
    case "suggest":
      takeSuggestion(arg);
      break;
    case "chip_menu":
      if (ui.phone) openPhoneMenu({ kind: "keyword", name: arg, chip: true }, el, true);
      if (ui.phone || chipMenu) break;
      openChipMenu(el, false);
      break;
    case "chip_drop":
    case "term_drop":
      runTyped();
      dispatch(el.dataset.act === "chip_drop" ? { intent: "set_keyword", name: arg, mark: "none" } : { intent: "drop_term", term: arg });
      // The pressed × is gone with its chip.
      if (tabbed) $("query")?.focus();
      break;
    case "more_chips":
      ui.moreChips = !ui.moreChips;
      render();
      break;
    case "toggle_level":
      ui.pane = "keywords";
      return toggleLevel(Number(arg));
    case "toggle_side":
    case "toggle_detail":
      return togglePanel(el.dataset.act === "toggle_side" ? "side" : "detail");
    case "fold_all":
      return foldAll(arg);
    case "toggle_section":
      return toggleSection(arg as Section);
    case "subtree":
      dispatch({ intent: "set_subtree", on: arg === "on" });
      keepView();
      break;
    case "exact":
      runTyped();
      dispatch({ intent: "set_text", text: snap.view.text, exact: arg === "on" });
      keepView();
      break;
    case "set_lang":
      runOp({ op: "set_lang", lang: arg === "" ? null : arg as Lang });
      break;
    case "set_theme":
      runOp({ op: "set_theme", theme: arg === "light" || arg === "dark" ? arg : null });
      break;
    case "settings_page":
      ui.settingsPage = arg === "lang" || arg === "theme" || arg === "log" ? arg : null;
      render();
      break;
    case "copy_log": {
      const about = `${APP_NAME} ${ui.version} · ${ui.stamp}\n${navigator.userAgent}\nhome screen: ${!ui.homeHint}`;
      // Without HTTPS there is no clipboard.
      Promise.resolve().then(() => navigator.clipboard.writeText([about, ...synclog.shown()].join("\n")))
        .then(() => hostToast(S.copied), () => hostToast(S.copyFailed));
      break;
    }
    case "collection": {
      const id = Number(arg);
      dispatch({ intent: "set_collection", id: snap.view.collection === id ? null : id });
      break;
    }
    case "row": {
      const id = Number(arg);
      if (id !== snap.list[R.cursor(snap)]?._id && blockedByEdits()) break;
      ui.pane = "list";
      const onFolder = ui.folder !== null && R.folderAt(snap, ui) >= 0 ? ui.folder : null;
      ui.folder = null;
      if (ev.metaKey || ev.ctrlKey) {
        // The first ⌘-click keeps the cursor row too, as a file manager does; a folder row too (D55).
        const at = R.current(snap, ui);
        if (ui.checked.size === 0 && ui.picked.size === 0) {
          if (onFolder !== null) ui.picked.add(onFolder);
          else if (at !== undefined && at._id !== id) ui.checked.add(at._id);
        }
        toggleCheck(id);
      }
      else if (ev.shiftKey) checkRange(id);
      else {
        clearPicks();
        ui.anchor = id;
      }
      ui.unselected = false;
      dispatch({ intent: "select", ids: [id] });
      break;
    }
    case "check":
      ui.pane = "list";
      ui.folder = null;
      toggleCheck(Number(arg));
      break;
    case "open_picker":
      if (ui.phone) openSheet({ mode: "add", ids: snap.list.filter((b) => ui.checked.has(b._id)).map((b) => b._id) });
      else openPicker();
      break;
    case "select_mode":
      ui.selecting = !ui.selecting;
      ui.checked.clear();
      render();
      break;
    case "edit_untag": {
      const d = editSheet();
      if (d !== null) runOp({ op: "remove_tag", ids: [d.id], tag: arg });
      break;
    }
    case "edit_tag": {
      const d = editSheet();
      if (d !== null) openSheet({ mode: "add", ids: [d.id] });
      break;
    }
    case "edit_delete": {
      const d = editSheet();
      if (d === null) break;
      closeDialog(false);
      runOp({ op: "delete_bookmarks", ids: [d.id] });
      break;
    }
    case "open_add":
      openAdd();
      break;
    case "new_tag":
      askCreate(arg === "" ? null : arg);
      break;
    case "cleanup":
      runOp({ op: "cleanup_empty" });
      break;
    case "offer":
      runOffer(Number(arg));
      break;
    case "goto":
      gotoBookmark(Number(arg));
      break;
    case "add_picker":
      openFormPicker();
      break;
    case "add_untag": {
      const form = R.addFormOf(ui);
      if (form !== null) form.tags = form.tags.filter((t) => t !== arg);
      render();
      break;
    }
    case "pick":
      applyPicker(Number(arg));
      break;
    case "unchoose":
      if (ui.picker !== null) {
        ui.picker.chosen = ui.picker.chosen.filter((t) => t !== arg);
        complete(ui.picker.typed);
        render();
        $("picker-input")?.focus();
      }
      break;
    case "remove_tag": {
      const b = snap.list[R.cursor(snap)];
      if (b !== undefined) runOp({ op: "remove_tag", ids: [b._id], tag: arg });
      break;
    }
    case "remove_selected":
      removeSelected();
      break;
    case "delete_selected":
      deleteSelected();
      break;
    case "menu":
      runMenu(arg);
      break;
    case "save_edit":
      if (ui.phone) savePhoneEdit();
      else saveEdit();
      break;
    case "saved":
      openSaved(arg);
      break;
    case "save_query":
      runTyped();
      // What was typed last may be no query to save.
      if (R.canSaveQuery(snap)) askQuery();
      break;
    case "clear_text": {
      // F1: the ✕ in the phone's search box keeps the focus in the box.
      const q = $<HTMLInputElement>("query");
      if (q !== null) q.value = "";
      ui.suggest = null;
      setBox("");
      render();
      q?.focus();
      break;
    }
    case "keyword_sheet":
      runTyped();
      // The keyboard would cover the sheet.
      $("query")?.blur();
      ui.keywordSheet = true;
      render();
      break;
    case "keyword_done":
    case "keyword_see":
      ui.keywordSheet = false;
      render();
      break;
    case "clear_keywords":
      setQuery("");
      break;
    case "clear_filters":
      clearFilters();
      showQueryClear();
      // F1: from the box's own ✕ the focus goes to the box.
      if (el.id === "query-clear") $("query")?.focus();
      break;
    case "save_token":
      saveToken();
      break;
    case "export":
      exportJson();
      break;
    case "replace_token":
      ui.replacingToken = true;
      render();
      $("token")?.focus();
      break;
    case "sync_now":
      synclog.event("sync now");
      dispatch({ intent: "sync_now", now: Date.now() });
      break;
    case "reconcile_now":
      synclog.event("full comparison");
      dispatch({ intent: "reconcile_now", now: Date.now() });
      break;
    case "ask_sign_out":
      openDialog({ host: "sign_out" });
      render();
      break;
    case "confirm":
      closeDialog(true);
      break;
    case "dismiss":
      closeDialog(false);
      break;
    case "hide_home_hint":
      ui.homeHint = false;
      render();
      break;
    case "tab":
      phoneTab(arg as P.PhoneTabKey);
      break;
    case "tag_more":
      openPhoneMenu({ kind: "tag", tag: arg }, el, false);
      break;
    case "row_more":
      openPhoneMenu({ kind: "bookmark", id: Number(arg) }, el, false);
      break;
    case "sort":
      if (ui.phone) openPhoneMenu({ kind: "sort" }, el, false);
      // A second click on the button only closes its menu.
      else if (!sorting) openSortMenu(el, false);
      break;
    case "pmenu":
      runPhoneMenu(arg);
      break;
    case "picker_apply":
      applyPicker();
      break;
    case "picker_cancel":
      closePicker();
      break;
    case "drill":
      drill(arg);
      break;
    case "back":
      back();
      break;
    case "finding":
      openFinding(Number(arg));
      break;
    case "phone_more":
      ui.shown += P.PHONE_PAGE;
      render();
      break;
    case "go_settings":
      if (blockedByEdits()) break;
      if (bodyKind === "connect") {
        $("token")?.focus();
        break;
      }
      ui.screen = "settings";
      // D21: the banner's 到設定 means the token needs replacing.
      if (snap.auth === "rejected") ui.replacingToken = true;
      render();
      $("token")?.focus();
      break;
  }
}

/// Moves the list cursor over the folder rows (D42), then the bookmarks.
function moveList(by: number): void {
  const folders = snap.folders.length;
  const total = folders + snap.list.length;
  if (total === 0 || blockedByEdits()) return;
  // With nothing selected (D78), or only folder rows and none of them marked yet, ↑ and ↓ first bring
  // the cursor row back.
  const back = Math.abs(by) === 1 && (ui.unselected || (snap.list.length === 0 && R.folderAt(snap, ui) < 0));
  ui.unselected = false;
  if (back) by = 0;
  const f = R.folderAt(snap, ui);
  const now = f >= 0 ? f : snap.list.length === 0 ? 0 : folders + R.cursor(snap);
  const at = Math.max(0, Math.min(total - 1, now + by));
  if (at < folders) {
    ui.folder = snap.folders[at].path;
    render();
  } else {
    ui.folder = null;
    dispatch({ intent: "select", ids: [snap.list[at - folders]._id] });
  }
  keepVisible(at);
}

/// Opens a folder row's tag (D42).
function openFolder(tag: string): void {
  if (blockedByEdits()) return;
  ui.folder = null;
  dispatch({ intent: "show_tree", tag });
}

/// The tag menu of the folder row at the cursor, under that row (D42).
function openFolderMenu(tag: string): void {
  const g = pickedGroup();
  if (g !== null && ui.picked.has(tag) && g.folders.length + g.ids.length > 1) return openMenu({ kind: "group", group: g });
  const r = $("list")?.querySelector(`[data-act=folder][data-arg="${CSS.escape(tag)}"]`)?.getBoundingClientRect();
  openMenu({ kind: "tag", tag }, r === undefined ? undefined : { x: r.left + 120, y: r.bottom });
}

/// Takes the side cursor on from one section into the next open one with rows (D134); false when
/// there is none.
function enterSection(from: "tags" | "keywords" | "saved", down: boolean): boolean {
  const rows = takesKeys("keywords") ? R.keywordRows(snap, ui) : [];
  if (from !== "keywords" && rows.length > 0) {
    ui.pane = "keywords";
    markKeyword(down ? rows[0] : rows.at(-1));
    return true;
  }
  if (down) {
    const first = layout.sections.saved.open ? $("saved")?.querySelector<HTMLElement>("[data-act=saved]") : null;
    first?.focus();
    return first != null;
  }
  if (takesKeys("tree")) ui.pane = "tree";
  return takesKeys("tree");
}

function markKeyword(r: R.KeywordListRow | undefined): void {
  if (r === undefined) return;
  ui.keyword = "keyword" in r ? r.keyword.name : null;
  if ("level" in r) ui.level = r.level;
}

function onTreeKey(key: string): boolean {
  if (snap.pivot !== null) {
    const rows = R.pivotRows(snap);
    const here = JSON.stringify(snap.pivot.path);
    const at = rows.findIndex((r) => JSON.stringify(r.path) === here);
    const row = rows[at];
    if (row === undefined) return false;
    if (key === "ArrowDown" && at === rows.length - 1) enterSection("tags", true);
    else if (key === "ArrowDown" || key === "ArrowUp") {
      const next = rows[Math.max(0, Math.min(rows.length - 1, at + (key === "ArrowDown" ? 1 : -1)))];
      showPivot(next.path);
    } else if (key === "Enter" || (key === "ArrowRight" && (!row.has_children || row.expanded))) ui.pane = "list";
    else if (key === "ArrowRight") dispatch({ intent: "toggle_pivot", path: row.path });
    else if (key === "ArrowLeft") {
      if (row.expanded) dispatch({ intent: "toggle_pivot", path: row.path });
      else if (row.depth > 0) showPivot(row.path.slice(0, -1));
    } else return false;
    return true;
  }
  // The root, then its tags; in the Inbox and with no place selected the cursor is on none of them.
  const rows = [null, ...(ui.rootFolded ? [] : snap.tree)];
  const at = rows.findIndex((r) => onPlace(r?.path ?? ""));
  const row = rows[at];
  if (key === "ArrowDown" && at === rows.length - 1) enterSection("tags", true);
  else if (key === "ArrowDown" || key === "ArrowUp") {
    const next = rows[Math.max(0, Math.min(rows.length - 1, at + (key === "ArrowDown" ? 1 : -1)))];
    if (next !== row) dispatch({ intent: "show_tree", tag: next?.path ?? null, root: next === null });
  } else if (key === "Enter" && row !== undefined) clickPlace(row?.path ?? "", 1);
  else if (key === "ArrowRight") {
    if (row === null && ui.rootFolded) ui.rootFolded = false;
    else if (row?.has_children && !row.expanded) dispatch({ intent: "toggle_open", tag: row.path });
    else ui.pane = "list";
  } else if (key === "ArrowLeft") {
    if (row === undefined) return true;
    if (row === null) ui.rootFolded = true;
    else if (row.has_children && row.expanded) dispatch({ intent: "toggle_open", tag: row.path });
    else {
      const parent = snap.tree.slice(0, at - 1).findLast((r) => r.depth < row.depth);
      dispatch({ intent: "show_tree", tag: parent?.path ?? null, root: parent === undefined });
    }
  } else return false;
  return true;
}

/// Keys on the keyword list. Its cursor only marks; Enter picks.
function onKeywordKey(key: string, shift: boolean): boolean {
  const rows = R.keywordRows(snap, ui);
  const at = rows.findIndex((r) => R.onKeywordRow(ui, r));
  const row = rows[at];
  const level = row !== undefined && "level" in row ? row.level : null;
  if (key === "ArrowDown" && at === rows.length - 1) enterSection("keywords", true);
  else if (key === "ArrowUp" && at <= 0) enterSection("keywords", false);
  else if (key === "ArrowDown" || key === "ArrowUp") markKeyword(rows[at + (key === "ArrowDown" ? 1 : -1)]);
  else if (key === "ArrowLeft") {
    if (level === null) markKeyword(rows.slice(0, Math.max(0, at)).findLast((r) => "level" in r));
    else if (!ui.foldedLevels.includes(level)) toggleLevel(level);
  } else if (level !== null && (key === "Enter" || (key === "ArrowRight" && ui.foldedLevels.includes(level)))) toggleLevel(level);
  else if (key === "Enter" && row !== undefined && "keyword" in row) toggleKeyword(row.keyword.name, shift);
  else if (key === "ArrowRight") ui.pane = "list";
  else return false;
  return true;
}

/// Scrolls the row the side cursor is on into sight.
function showSideCursor(): void {
  const row = ui.pane === "keywords"
    ? ui.keyword !== null
      ? `#keywords [data-act=keyword][data-arg="${CSS.escape(ui.keyword)}"]`
      : `#keywords [data-act=toggle_level][data-arg="${ui.level}"]`
    : ui.pane !== "tree"
    ? null
    : snap.pivot !== null
    ? `#side [data-act=pivot][data-arg="${CSS.escape(JSON.stringify(snap.pivot.path))}"]`
    : snap.view.tag === null
    ? snap.view.root ? "#side [data-act=root]" : null
    : `#side [data-act=tag][data-arg="${CSS.escape(snap.view.tag)}"]`;
  if (row !== null) document.querySelector(row)?.scrollIntoView({ block: "nearest" });
}

/// Whether Tab, not the pointer, put the focus where it is (D80). A clicked button keeps the focus
/// too, but the list keys go on after a click; `:focus-visible` cannot tell the two apart, as it
/// turns on with the next key.
let tabbed = false;

/// Keys in the search box. The offered keywords (D134) take ↑↓, Enter on a marked one, and the first
/// Esc.
function onBoxKey(ev: KeyboardEvent, box: HTMLInputElement): void {
  const offer = ui.suggest;
  if (offer !== null && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
    // Above the first row the cursor is back in the text.
    const at = (offer.at ?? -1) + (ev.key === "ArrowDown" ? 1 : -1);
    offer.at = at < -1 ? offer.rows.length - 1 : at < 0 || at >= offer.rows.length ? null : at;
    render();
  } else if (offer !== null && offer.at !== null && ev.key === "Enter") takeSuggestion(offer.rows[offer.at].path);
  else if (offer !== null && ev.key === "Escape") {
    ui.suggest = null;
    render();
  } else if (ev.key === "Enter") {
    ui.suggest = null;
    setBox(box.value);
    // The phone's keyboard goes down.
    if (ui.phone) box.blur();
    render();
    return;
  } else if (ev.key === "Escape") {
    clearFilters();
    box.blur();
  } else if (ev.key === "ArrowDown") {
    setBox(box.value);
    ui.pane = "list";
    box.blur();
  } else return;
  ev.preventDefault();
}

/// The menu of a chip, under it; `key` marks the group it is in.
function openChipMenu(button: HTMLElement, key: boolean): void {
  const name = button.dataset.arg ?? "";
  const r = button.getBoundingClientRect();
  openMenu({ kind: "keyword", name, chip: true }, { x: r.left, y: r.bottom + 4 });
  if (!key || ui.menu === null) return;
  ui.menu.highlighted = R.keywordMark(snap, name);
  render();
}

function onKey(ev: KeyboardEvent): void {
  // Keys that pick or commit an input-method candidate (Zhuyin); Safari sends keyCode 229.
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ui.picker !== null && (ev.target as Element | null)?.id === "picker-input") {
    return onPickerKey(ev, ev.target as HTMLInputElement);
  }
  if (ui.dialog !== null) {
    const id = (ev.target as Element | null)?.id ?? "";
    if (ev.key === "Escape") {
      ev.preventDefault();
      // A dialog the owner did not open needs an answer: Esc would drop the rest of a batch (D89).
      if (!("unasked" in ui.dialog && ui.dialog.unasked)) closeDialog(false);
    } else if (ev.key === "Enter" && ["dialog-input", "add-link", "add-title"].includes(id)) {
      ev.preventDefault();
      closeDialog(true);
    }
    return;
  }
  if (ui.menu !== null) return onMenuKey(ev);
  const t = ev.target;
  if ((t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) && EDIT_FIELDS.includes(t.id)) {
    const save = ev.key === "Enter" && (t instanceof HTMLInputElement || ev.metaKey || ev.ctrlKey);
    if (save) saveEdit();
    else if (ev.key === "Escape") revertEdits();
    else return;
    ev.preventDefault();
    return;
  }
  if (t instanceof HTMLInputElement) {
    if (t.id === "picker-input") onPickerKey(ev, t);
    else if (t.id === "query") onBoxKey(ev, t); else if (t.id === "token" && ev.key === "Enter") saveToken();
    else if (t.id === "max-depth" && ev.key === "Enter") setDepth(t);
    else if (ev.key === "Escape") t.blur();
    return;
  }
  // ⌘B / ⌥⌘B hide or show the side tree and the detail panel (D36).
  if (!ui.phone && ev.code === "KeyB" && (ev.metaKey || ev.ctrlKey) && !ev.shiftKey) {
    ev.preventDefault();
    return togglePanel(ev.altKey ? "detail" : "side");
  }
  // ⌘Z / ⇧⌘Z undo and redo the last change (D46) on every page past the connect screen (D67);
  // a text field keeps its own undo.
  if (
    bodyKind !== "connect" && (ev.metaKey || ev.ctrlKey) && !ev.altKey && snap.can_edit && ev.key.toLowerCase() === "z" &&
    !(t instanceof HTMLTextAreaElement) && !(t instanceof HTMLElement && t.isContentEditable)
  ) {
    ev.preventDefault();
    dispatch({ intent: ev.shiftKey ? "redo" : "undo", now: Date.now(), record: null });
    return;
  }
  if (bodyKind === "shell" && (ev.metaKey || ev.ctrlKey) && !ev.altKey && snap.can_edit) {
    const k = ev.key.toLowerCase();
    // A focused saved query takes no tag or bookmark chord (D77).
    if (t instanceof HTMLElement && t.dataset.act === "saved" && ["x", "c", "v", "backspace"].includes(k)) {
      return ev.preventDefault();
    }
    if (k === "x" || k === "c") {
      const tag = treeTag();
      const g = pickedGroup();
      if (ui.pane === "tree" && tag !== null) clipTag(tag, k === "x");
      else if (ui.pane === "list" && g !== null) clipGroup(g, k === "x");
      else if (ui.pane === "list" && ui.folder !== null && R.folderAt(snap, ui) >= 0) clipTag(ui.folder, k === "x");
      else if (ui.pane === "list") clipBookmarks(k === "x");
      else return;
    } else if (k === "v") paste(treeTag());
    // ⌘⌫ deletes the bookmarks in every view (D40, spec §8.5); never from a folder row.
    else if (ev.key === "Backspace" && ui.pane === "list" && ui.picked.size > 0) hostToast(S.deleteFoldersByMenu);
    else if (ev.key === "Backspace" && ui.pane === "list" && R.folderAt(snap, ui) < 0) deleteSelected();
    else return;
    ev.preventDefault();
    return;
  }
  if (!ui.phone && t instanceof HTMLElement && t.dataset.act === "sort" && ["Enter", " ", "ArrowDown"].includes(ev.key)) {
    ev.preventDefault();
    return openSortMenu(t, true);
  }
  if (!ui.phone && tabbed && t instanceof HTMLElement && t.dataset.act === "chip_menu" && ["Enter", " ", "ArrowDown"].includes(ev.key)) {
    ev.preventDefault();
    return openChipMenu(t, true);
  }
  const menuKey = ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey);
  // A focused saved query: its menu; Enter clicks the button by itself.
  const savedRow = t instanceof HTMLElement && t.dataset.act === "saved" ? t.dataset.arg : undefined;
  if (savedRow !== undefined) {
    if (menuKey) {
      ev.preventDefault();
      return openMenu({ kind: "saved", name: savedRow });
    }
    if (ev.key === "F2") {
      ev.preventDefault();
      return askQuery(savedRow);
    }
    if (ev.key === "Enter" || ev.key === " ") return;
    // The side cursor runs through the saved queries; only Enter opens one (D68, D76).
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const rows = [...($("saved")?.querySelectorAll<HTMLElement>('[data-act="saved"]') ?? [])];
      const next = rows.indexOf(t as HTMLElement) + (ev.key === "ArrowDown" ? 1 : -1);
      if (next >= 0) rows[Math.min(next, rows.length - 1)]?.focus();
      else if (enterSection("saved", false)) {
        (t as HTMLElement).blur();
        render();
        showSideCursor();
      }
      return;
    }
    // The tag keys wait while the cursor is here.
    if (["ArrowLeft", "ArrowRight", "Delete", "Backspace"].includes(ev.key)) return ev.preventDefault();
  }
  // Enter and Space press the button or link that Tab reached, not the list's row (D80).
  if (tabbed && (ev.key === "Enter" || ev.key === " ") && t instanceof Element && t.closest("button, a[href]")) return;
  // The keyword menu (D39) changes only the query, so it opens offline too.
  if (bodyKind === "shell" && ui.pane === "keywords" && menuKey && ui.keyword !== null) {
    ev.preventDefault();
    return openMenu({ kind: "keyword", name: ui.keyword });
  }
  if (bodyKind === "shell" && ui.pane === "tree" && snap.can_edit) {
    const tag = treeTag();
    if (tag !== null && (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey))) {
      ev.preventDefault();
      return openMenu({ kind: "tag", tag });
    }
  }
  if (bodyKind === "connect" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === "Escape" && ui.phone && (ui.phoneMenu !== null || ui.keywordSheet)) {
    if (ui.phoneMenu === null) ui.keywordSheet = false;
    return closePhoneMenu();
  }
  if (ev.key === "/") {
    ev.preventDefault();
    $("query")?.focus();
    return;
  }
  if (ev.key === "Escape" && ui.moreChips) {
    ui.moreChips = false;
    return render();
  }
  // Esc first drops the selection and the row highlight (D78); the phone has no highlight.
  if (ev.key === "Escape" && bodyKind === "shell" && !ui.phone && unselect()) return;
  if (ev.key === "Escape" && (ui.checked.size > 0 || ui.picked.size > 0)) {
    clearPicks();
    render();
    return;
  }
  if (ev.key === "Escape" && (snap.view.query !== "" || snap.view.text !== "" || typed !== null)) return clearFilters();
  if (bodyKind !== "shell") return;
  if (ev.key === "Escape" && snap.view.mode === "pivot") {
    ev.preventDefault();
    ui.pane = "tree";
    dispatch({ intent: "show_tree", tag: null, root: true });
    return;
  }
  let handled = true;
  const tag = treeTag();
  if (ui.pane === "tree" && snap.can_edit && tag !== null && ev.key === "F2") askRename(tag);
  else if (ui.pane === "tree" && snap.can_edit && tag !== null && (ev.key === "Delete" || ev.key === "Backspace")) {
    runOp({ op: "delete_tag", tag });
  } else if (ui.pane !== "list") {
    handled = ui.pane === "tree" ? onTreeKey(ev.key) : onKeywordKey(ev.key, ev.shiftKey);
    if (handled) {
      render();
      showSideCursor();
    }
  } else {
    const page = Math.max(1, Math.floor(($("list")?.clientHeight ?? 0) / R.ROW_HEIGHT) - 1);
    const total = snap.folders.length + snap.list.length;
    const folder = R.folderAt(snap, ui) >= 0 ? ui.folder : null;
    if (ev.key === "ArrowDown") moveList(1);
    else if (ev.key === "ArrowUp") moveList(-1);
    else if (ev.key === "PageDown") moveList(page);
    else if (ev.key === "PageUp") moveList(-page);
    else if (ev.key === "Home") moveList(-total);
    else if (ev.key === "End") moveList(total);
    else if (ev.key === "ArrowLeft") {
      ui.pane = takesKeys(sidePane) ? sidePane : sidePane === "tree" ? "keywords" : "tree";
      render();
    } // A folder row (D42) opens, or opens its tag menu; the bookmark keys skip it.
    else if (folder !== null) {
      if (ev.key === "Enter") openFolder(folder);
      else if (snap.can_edit && menuKey) openFolderMenu(folder);
      else if (ev.key === " ") togglePick(folder);
      else if (ev.key === "Delete" || ev.key === "Backspace") {
        if (ui.picked.size > 0) hostToast(S.deleteFoldersByMenu);
      } else handled = false;
    } else if (menuKey) openBookmarkMenu();
    else if (ev.key === "Enter") openLink();
    else if (ev.key === " ") {
      const b = R.current(snap, ui);
      if (b !== undefined) toggleCheck(b._id);
    } else if (ev.key === "t" || ev.key === "T") {
      const g = pickedGroup();
      if (g !== null) openGroupPicker(g, true);
      else openPicker();
    }
    else if ((ev.key === "e" || ev.key === "E") && snap.can_edit) {
      const title = $<HTMLInputElement>("edit-title");
      title?.focus();
      title?.select();
    }
    // A plain Del only takes the bookmarks out of the viewed tag, never deletes (D40, spec §8.5).
    else if ((ev.key === "Delete" || ev.key === "Backspace") && (ui.picked.size > 0 || snap.view.mode === "tree")) {
      removeSelected();
    }
    else handled = false;
  }
  if (handled) ev.preventDefault();
}

function setDepth(input: HTMLInputElement): void {
  const depth = Number(input.value);
  // The redraw after Enter removes the changed field, which fires `change` again (D19).
  if (Number.isInteger(depth) && depth >= 1 && depth !== snap.view.max_depth) dispatch({ intent: "set_max_depth", depth });
}

// ---- Start --------------------------------------------------------------------------------------

async function start(): Promise<void> {
  const prefs = loadPrefs();
  ui.sort = loadSort();
  look(prefs.lang ?? browserLang(navigator.languages), prefs.theme);
  mount();
  await init({ module_or_path: new URL("./wenmarks_ffi_bg.wasm", location.href) });
  db = await idb.open();
  const stored = await idb.load(db);
  synclog.load();
  synclog.event("start");
  session = new Session();
  session.dispatch({ intent: "locale", languages: [...navigator.languages] });
  const kept = loadView();
  session.dispatch({ intent: "set_subtree", on: kept.subtree });
  session.dispatch({ intent: "set_text", text: "", exact: kept.exact });
  dispatch({
    intent: "load",
    now: Date.now(),
    has_token: http.hasToken(),
    online: navigator.onLine,
    ...stored,
  });
  if (ui.phone) dispatch({ intent: "show_tree", tag: null });

  // Listeners sit on the document, so they outlive mount() swapping the desktop and phone pages.
  const app = document;
  app.addEventListener("click", onClick);
  app.addEventListener("dragstart", onDragStart);
  app.addEventListener("dragover", onDragOver);
  app.addEventListener("drop", onDrop);
  app.addEventListener("dragend", onDragEnd);
  // Phone long-press (spec §8.8): a press held on a row outside its link and controls opens the
  // row's menu; moving or scrolling cancels it, and the click that would follow is swallowed.
  let press: { timer: number; x: number; y: number } | null = null;
  let pressed = false;
  const cancelPress = () => {
    if (press !== null) clearTimeout(press.timer);
    press = null;
  };
  app.addEventListener("touchstart", (ev) => {
    const t = ev.target as Element | null;
    cancelPress();
    if (!ui.phone || t === null || t.closest("a, button, input, #menu, #picker")) return;
    const row = t.closest<HTMLElement>("[data-row], [data-act=drill], [data-act=keyword], [data-act=saved]");
    const touch = ev.touches[0];
    if (row === null || touch === undefined) return;
    press = {
      x: touch.clientX,
      y: touch.clientY,
      timer: window.setTimeout(() => {
        press = null;
        pressed = true;
        longPress(row);
      }, LONG_PRESS_MS),
    };
  }, { passive: true });
  app.addEventListener("touchmove", (ev) => {
    const touch = ev.touches[0];
    if (press !== null && touch !== undefined && Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > 10) {
      cancelPress();
    }
  }, { passive: true });
  app.addEventListener("touchend", (ev) => {
    cancelPress();
    if (pressed) {
      pressed = false;
      ev.preventDefault();
    }
  }, { passive: false });
  app.addEventListener("touchcancel", cancelPress);
  app.addEventListener("scroll", cancelPress, true);
  app.addEventListener("contextmenu", (ev) => {
    if (ui.phone) {
      // A right-click or Android long-press on a phone row; a link keeps the browser's own menu.
      const t = ev.target as Element | null;
      const row = t?.closest<HTMLElement>("[data-row], [data-act=drill], [data-act=keyword], [data-act=saved]");
      if (row === null || row === undefined || t?.closest("a")) return;
      ev.preventDefault();
      if (ui.phoneMenu === null) longPress(row);
      return;
    }
    const t = ev.target as Element | null;
    const at = { x: ev.clientX, y: ev.clientY };
    const keyword = t?.closest<HTMLElement>("[data-act=keyword]");
    if (keyword !== null && keyword !== undefined) {
      // The keyword menu (D39, D134): its group, or out of it.
      ev.preventDefault();
      ui.pane = "keywords";
      ui.keyword = keyword.dataset.arg ?? "";
      return openMenu({ kind: "keyword", name: ui.keyword }, at);
    }
    const bookmark = t?.closest<HTMLElement>("#list [data-act=row]");
    if (bookmark !== null && bookmark !== undefined) {
      // The bookmark menu (D39) acts on the checked rows when the row is one of them, else on it.
      ev.preventDefault();
      const id = Number(bookmark.dataset.arg);
      if (!ui.checked.has(id)) {
        if (id !== snap.list[R.cursor(snap)]?._id && blockedByEdits()) return;
        clearPicks();
        ui.anchor = id;
        ui.folder = null;
        ui.unselected = false;
        dispatch({ intent: "select", ids: [id] });
      }
      ui.pane = "list";
      return openBookmarkMenu(at);
    }
    const saved = t?.closest<HTMLElement>("[data-act=saved]");
    if (saved !== null && saved !== undefined) {
      ev.preventDefault();
      return openMenu({ kind: "saved", name: saved.dataset.arg ?? "" }, at);
    }
    const row = t?.closest<HTMLElement>("[data-act=tag], [data-act=folder]");
    if (row === null || row === undefined || !snap.can_edit) return;
    ev.preventDefault();
    const tag = row.dataset.arg ?? "";
    if (row.dataset.act === "folder") {
      // A folder row's menu (D42) acts on that tag; the list stays where it is. On a picked row
      // among several picks it acts on all of them (D55).
      if (blockedByEdits()) return;
      ui.pane = "list";
      const g = pickedGroup();
      if (g !== null && ui.picked.has(tag) && g.folders.length + g.ids.length > 1) {
        return openMenu({ kind: "group", group: g }, at);
      }
      clearPicks();
      ui.folder = tag;
      ui.unselected = false;
      return openMenu({ kind: "tag", tag }, at);
    }
    const elsewhere = snap.view.mode !== "tree" || snap.view.tag !== tag;
    if (elsewhere && blockedByEdits()) return;
    ui.screen = "main";
    ui.pane = "tree";
    if (elsewhere) dispatch({ intent: "show_tree", tag });
    openMenu({ kind: "tag", tag }, at);
  });
  app.addEventListener("dblclick", (ev) => {
    const t = ev.target as Element | null;
    // A tree tag with children opens or closes on double-click; its clicks already opened it (D51).
    const tag = t?.closest<HTMLElement>("#side [data-act=tag]")?.dataset.arg;
    if (tag !== undefined && !t?.closest("[data-act=toggle]") && snap.tree.find((r) => r.path === tag)?.has_children) {
      return dispatch({ intent: "toggle_open", tag });
    }
    if (t?.closest("#side [data-act=root]") && !t.closest("[data-act=toggle]")) {
      ui.rootFolded = !ui.rootFolded;
      return render();
    }
    const folder = t?.closest<HTMLElement>("[data-act=folder]");
    if (folder !== null && folder !== undefined) openFolder(folder.dataset.arg ?? "");
    else if (t?.closest("[data-act=row]")) openLink();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Tab") tabbed = true;
  }, true);
  document.addEventListener("pointerdown", () => (tabbed = false), true);
  document.addEventListener("keydown", onKey);
  // Only the left button clicks; a menu can swallow the release of the others.
  document.addEventListener("mousedown", (ev) => (mouseDown = ev.button === 0 && !ev.ctrlKey), true);
  // A drag whose source left the page sends no release; typing, or a move with no button down, shows
  // there is no press either.
  for (const end of ["mouseup", "dragend", "input", "mousemove"]) {
    document.addEventListener(end, (ev) => {
      if (!mouseDown && late.length === 0) return;
      if (ev instanceof MouseEvent && ev.type === "mousemove" && ev.buttons !== 0) return;
      mouseDown = false;
      // After the `click`, which follows the release in the same task; the next press may be there first.
      setTimeout(() => mouseDown || late.splice(0).forEach((f) => f()), 0);
    }, true);
  }
  const isQuery = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.id === "query";
  // Pressing the ✕ or an offered keyword must not take focus out of the box first.
  document.addEventListener("mousedown", (ev) => {
    if ((ev.target as Element | null)?.closest("#query-clear, #suggest, #p-exact")) ev.preventDefault();
  });
  document.addEventListener("input", (ev) => {
    const q = ev.target;
    if (!isQuery(q)) return;
    showQueryClear();
    typeQuery(q.value);
    const rows: Completion[] = session.suggest(q.value, SUGGESTIONS);
    ui.suggest = rows.length > 0 ? { rows, at: null } : null;
    if (ui.phone) return void put("p-body", P.body(snap, ui).html);
    put("suggest", (R.suggestions(ui) || { html: "" }).html);
    put("hints", R.hints(snap, ui).html);
  });
  document.addEventListener("focusin", (ev) => {
    if (!isQuery(ev.target)) return;
    ui.typing = true;
    render();
  });
  document.addEventListener("focusout", (ev) => {
    if (!isQuery(ev.target)) return;
    // Until then a redraw for another reason, such as a sync, draws the same rows too.
    whenReleased(() => {
      ui.typing = isQuery(document.activeElement);
      if (!ui.typing) ui.suggest = null;
      render();
    });
  });
  DARK.addEventListener("change", () => look(snap.lang, snap.settings.theme));
  window.addEventListener("languagechange", () => dispatch({ intent: "locale", languages: [...navigator.languages] }));
  NARROW.addEventListener("change", render);
  document.addEventListener("focusin", (ev) => {
    const editing = EDIT_FIELDS.includes((ev.target as Element | null)?.id ?? "");
    if (editing !== ui.editing) {
      ui.editing = editing;
      render();
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      const editing = EDIT_FIELDS.includes(document.activeElement?.id ?? "");
      if (editing !== ui.editing) {
        ui.editing = editing;
        render();
      }
    }, 0);
  });
  document.addEventListener("input", (ev) => {
    if (ev.target instanceof HTMLInputElement && ev.target.id === "picker-input") {
      complete(ev.target.value);
      render();
    }
    const form = R.addFormOf(ui);
    if (ev.target instanceof HTMLInputElement && ev.target.id === "add-link" && form !== null) {
      form.duplicates = session.duplicates(ev.target.value).slice(0, ADD_DUPLICATES);
      render();
    }
  });
  document.addEventListener("change", (ev) => {
    if (ev.target instanceof HTMLInputElement && ev.target.id === "max-depth") setDepth(ev.target);
    if (ev.target instanceof HTMLSelectElement && ev.target.id === "set-lang") {
      const select = ev.target;
      runOp({ op: "set_lang", lang: select.value === "" ? null : select.value as Lang });
      // Refused (offline), the redraw changes nothing, so the menu goes back by hand.
      select.value = snap.settings.lang ?? "";
    }
    const form = R.addFormOf(ui);
    if (ev.target instanceof HTMLSelectElement && ev.target.id === "add-collection" && form !== null) {
      form.collection = Number(ev.target.value);
    }
  });
  document.addEventListener("scroll", (ev) => {
    if ((ev.target as Element | null)?.id === "list") requestAnimationFrame(renderList);
  }, true);
  window.addEventListener("resize", () =>
    requestAnimationFrame(() => {
      applyLayout();
      if (!ui.phone && snap !== undefined) fitChips();
      renderList();
    })
  );
  // Dragging a panel's inner border sets its width; a double-click puts it back (D36).
  document.addEventListener("pointerdown", (ev) => {
    const divider = (ev.target as Element | null)?.closest<HTMLElement>("[data-divider]");
    if (divider && ev.button === 0) {
      ev.preventDefault();
      return dragDivider(divider, ev);
    }
    const grip = (ev.target as Element | null)?.closest<HTMLElement>("[data-resize]");
    if (grip === null || grip === undefined || ev.button !== 0) return;
    ev.preventDefault();
    const s = grip.dataset.resize as Side;
    grip.setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent) => {
      layout[s].width = s === "side" ? e.clientX : innerWidth - e.clientX;
      applyLayout(false, s === "side" ? "detail" : "side");
      renderList();
    };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      applyLayout(true, s === "side" ? "detail" : "side");
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up, { once: true });
    grip.addEventListener("lostpointercapture", up, { once: true });
  });
  document.addEventListener("dblclick", (ev) => {
    const divider = (ev.target as Element | null)?.closest<HTMLElement>("[data-divider]")?.dataset.divider;
    if (divider !== undefined) return resetDivider(divider as Section);
    const s = (ev.target as Element | null)?.closest<HTMLElement>("[data-resize]")?.dataset.resize as Side | undefined;
    if (s === undefined) return;
    layout[s].width = PANES[s].base;
    applyLayout(true, s === "side" ? "detail" : "side");
    renderList();
  });
  for (const event of ["online", "offline"]) {
    window.addEventListener(event, () => {
      synclog.event(event);
      dispatch({ intent: "online", now: Date.now(), online: event === "online" });
    });
  }
  window.addEventListener("focus", focused);
  document.addEventListener("visibilitychange", () => {
    synclog.event(document.visibilityState);
    if (document.visibilityState === "visible") focused();
  });
  // The browser asks before the tab closes or reloads (D94); iOS Safari never does.
  window.addEventListener("beforeunload", (ev) => {
    if (unsaved() || snap.batch !== null) ev.preventDefault();
  });
  setInterval(tick, TICK_MS);
}

start().catch((err: unknown) => window.startFailed(String(err)));
