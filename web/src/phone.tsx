// deno-lint-ignore-file jsx-key
// The phone screens (MVP plan M4.1, pages 11, 30–34, 43): the same snapshot and `Ui` as the
// desktop, drawn as iOS screens. Pure functions, one region each, as in render.tsx.
import type { Markup } from "@app/jsx/jsx-runtime";
import * as synclog from "./synclog.ts";
import { Icon } from "./ui/icon.tsx";
import { Banner, Meter, SortButton, tagSegments } from "./ui/parts.tsx";
import {
  PhoneActionSheet,
  PhoneAlert,
  PhoneBookmarkRow,
  PhoneChip,
  PhoneField,
  PhoneFindingRow,
  PhoneGroup,
  PhoneInsetGroup,
  PhoneItem,
  PhoneMenu,
  type PhoneMenuItem,
  PhoneNavBar,
  PhonePickerOptions,
  PhonePickerSheet,
  PhonePlainRow,
  PhoneSegments,
  PhoneSheet,
  PhoneSheetButton,
  type PhoneTab,
  PhoneTabBar,
  PhoneTagRow,
  PhoneTagsField,
} from "./ui/phone.tsx";
import * as R from "./render.tsx";
import { APP_NAME, num, PHONE, S } from "./strings.ts";
import type { Bookmark, ConfirmEffect, SavedFilter, Snapshot, TreeRow } from "./types.ts";

export type PhoneTabKey = "tree" | "inbox" | "search" | "health" | "settings";

/// Rows a phone list shows before 再顯示 (rows vary in height, so the list is not windowed).
export const PHONE_PAGE = 100;

/// The tab shown: settings and the core's mode decide, except a drilled tag level, which belongs to
/// the tab it was opened from.
export function tab(snap: Snapshot, ui: R.Ui): PhoneTabKey {
  if (ui.screen === "settings") return "settings";
  const m = snap.view.mode;
  if (m === "inbox" || m === "health") return m;
  if (m === "keywords" || m === "pivot") return "search";
  return ui.phoneTab;
}

/// The list's identity on the phone: a new one starts at the top with one page shown.
export function listKey(snap: Snapshot, ui: R.Ui): string {
  return JSON.stringify([R.listKey(snap, ui), tab(snap, ui), ui.searchAs, ui.finding?.check, ui.finding?.label]);
}

/// A level's child tags: the tree rows one deeper directly under `tag` (it is kept open), or the
/// top-level tags.
export function children(snap: Snapshot, tag: string | null): TreeRow[] {
  if (tag === null) return snap.tree.filter((r) => r.depth === 0);
  const at = snap.tree.findIndex((r) => r.path === tag);
  if (at < 0) return [];
  const depth = snap.tree[at].depth;
  const out: TreeRow[] = [];
  for (let i = at + 1; i < snap.tree.length && snap.tree[i].depth > depth; i++) {
    if (snap.tree[i].depth === depth + 1) out.push(snap.tree[i]);
  }
  return out;
}

/// The tag shown as a drill-down level, if any.
function level(snap: Snapshot): string | null {
  return snap.view.mode === "tree" ? snap.view.tag : null;
}

function last(tag: string): string {
  const segments = tagSegments(tag);
  return segments[segments.length - 1];
}

function parentName(tag: string, root: string): string {
  const segments = tagSegments(tag);
  return segments.length > 1 ? segments[segments.length - 2] : root;
}

// ---- Regions ------------------------------------------------------------------------------------

export function nav(snap: Snapshot, ui: R.Ui): Markup {
  const kind = R.bodyKind(snap, ui);
  if (kind === "connect") return <PhoneNavBar title={APP_NAME} />;
  const t = tab(snap, ui);
  const tag = level(snap);
  if (snap.pivot !== null && t === "search") {
    const names = R.pivotNames(snap.pivot);
    return names.length === 1
      ? <PhoneNavBar title={S.pivotTitle(names[0])} back={PHONE.tabs.search} />
      : <PhoneNavBar title={names.join(" / ")} back={names[names.length - 2]} />;
  }
  if (t === "tree" || t === "search") {
    const root = PHONE.tabs[t];
    if (tag !== null) return <PhoneNavBar title={last(tag)} back={parentName(tag, root)} />;
    if (t === "search") {
      const save = R.canSaveQuery(snap)
        ? <button type="button" class="flex h-11 items-center px-2" data-act="save_query">{S.saveQueryTitle}</button>
        : undefined;
      return <PhoneNavBar title={root} trailing={save} large={!searching(snap)} />;
    }
    const add = snap.can_edit
      ? (
        <button type="button" class="flex size-11 items-center justify-center" data-act="open_add" aria-label={S.add}>
          <Icon name="plus" size="size-6" />
        </button>
      )
      : "";
    return <PhoneNavBar title={root} trailing={add} large />;
  }
  if (t === "settings" && ui.settingsPage !== null) {
    return <PhoneNavBar title={ui.settingsPage === "lang" ? S.language : ui.settingsPage === "theme" ? S.theme : PHONE.syncLog} back={PHONE.tabs.settings} />;
  }
  if (t === "settings") return <PhoneNavBar title={PHONE.tabs.settings} />;
  if (t === "health" && ui.finding !== null) {
    const f = snap.health?.findings[findingIndex(snap, ui)];
    return <PhoneNavBar title={f?.check ?? ""} back={PHONE.tabs.health} />;
  }
  if (t === "inbox" && snap.list.length > 0) {
    const toggle = (
      <button type="button" class="flex h-11 items-center px-2" data-act="select_mode">
        {ui.selecting ? PHONE.done : PHONE.select}
      </button>
    );
    const trailing = ui.selecting ? toggle : <>{sortButton(snap, ui)}{toggle}</>;
    return <PhoneNavBar title={PHONE.tabs.inbox} trailing={trailing} large />;
  }
  return <PhoneNavBar title={PHONE.tabs[t]} large />;
}

/// The sort icon (page 37); no bookmarks, no button.
function sortButton(snap: Snapshot, ui: R.Ui): Markup | "" {
  return snap.list.length > 0 ? <SortButton sort={ui.sort} phone /> : "";
}

/// The search field; it never redraws while the search tab shows, so typing is never interrupted.
export function search(snap: Snapshot, ui: R.Ui): Markup | "" {
  if (R.bodyKind(snap, ui) === "connect" || tab(snap, ui) !== "search" || snap.pivot !== null) return "";
  return (
    <div class="flex shrink-0 flex-col gap-2 border-b border-border bg-pane px-4 pb-3 pt-1">
      <label class="flex h-10 items-center gap-2 rounded-panel border border-border bg-canvas px-2.5 text-phone-body">
        <span class="text-muted">
          <Icon name="search" size="size-5" />
        </span>
        <input
          id="query"
          type="text"
          enterkeyhint="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
          placeholder={S.queryPlaceholder}
        />
        <button
          id="query-clear"
          type="button"
          class="hidden text-muted"
          data-act="query_clear"
          title={S.clearQuery}
          aria-label={S.clearQuery}
        >
          <Icon name="close" size="size-5" />
        </button>
      </label>
      <div id="p-seg" class="empty:hidden" />
    </div>
  );
}

/// The list / tree / keyword switch, shown at the search root while a query is typed (page 35).
export function segments(snap: Snapshot, ui: R.Ui): Markup | "" {
  if (tab(snap, ui) !== "search" || snap.pivot !== null || level(snap) !== null || !searching(snap)) return "";
  return (
    <div class="flex h-8 items-center">
      <div class="flex-1">
        <PhoneSegments
          options={[
            { key: "list", label: PHONE.asList(snap.list.length) },
            { key: "tree", label: PHONE.asTree },
            { key: "keywords", label: PHONE.asKeywords },
          ]}
          active={ui.searchAs}
        />
      </div>
      {ui.searchAs === "list" ? sortButton(snap, ui) : ""}
    </div>
  );
}

/// Saved queries: after the tags on the tag tab, after the keywords on the 搜尋 tab (D76). A second
/// line names the missing tags of one (D115).
function savedRows(snap: Snapshot): Markup {
  if (snap.saved.length === 0) return <></>;
  return (
    <>
      <PhoneGroup label={S.savedQueries} />
      {snap.saved.map((q) => (
        <div
          class="flex min-h-11 items-center gap-3 border-b border-border bg-canvas py-2.5 pl-4 pr-4 text-phone-body"
          data-act="saved"
          data-arg={q.name}
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class={`truncate ${q.count === 0 ? "text-muted" : "text-text"}`}>{q.name}</span>
            {q.missing.length > 0
              ? (
                <span class="flex items-center gap-1 text-phone-caption text-warn">
                  <Icon name="alert" size="size-3.5" />
                  <span class="min-w-0 truncate">{S.queryMissing(q.missing)}</span>
                </span>
              )
              : ""}
          </span>
          <span class={`tabular-nums ${q.count === 0 ? "text-dim" : "text-muted"}`}>{num(q.count)}</span>
        </div>
      ))}
    </>
  );
}

export function body(snap: Snapshot, ui: R.Ui): Markup {
  const kind = R.bodyKind(snap, ui);
  if (kind === "connect") return connect(ui);
  if (kind === "settings") return settings(snap, ui);
  if (kind === "health") return health(snap, ui);
  return snap.view.text === "" ? list(snap, ui) : <>{textRow(snap)}{list(snap, ui)}</>;
}

/// The text search, which the phone's box does not show (D134).
function textRow(snap: Snapshot): Markup {
  return (
    <div class="flex min-h-11 items-center gap-2 border-b border-border bg-pane pl-4 text-phone-caption text-muted">
      <span class="min-w-0 flex-1 truncate">{S.textRow(snap.view.text)}</span>
      <button type="button" class="flex size-11 shrink-0 items-center justify-center" data-act="clear_text" aria-label={S.clearFilters}>
        <Icon name="close" size="size-5" />
      </button>
    </div>
  );
}

function list(snap: Snapshot, ui: R.Ui): Markup {
  const t = tab(snap, ui);
  const error = snap.query_error === null
    ? ""
    : <span class="block px-4 pt-2 text-phone-caption text-danger">{snap.query_error}</span>;
  if (t === "inbox") return <>{error}{bookmarks(snap, ui)}</>;
  const tag = level(snap);
  if (t === "search" && snap.pivot !== null) return <>{error}{pivot(snap, ui, snap.pivot)}</>;
  if (t === "search" && tag === null) {
    if (!searching(snap) || ui.searchAs === "keywords") {
      return (
        <>
          {error}
          {snap.keywords.map((k, i) => (
            <>
              {i === 0 || snap.keywords[i - 1].tier !== k.tier ? <PhoneGroup label={S.tier(k.tier)} /> : ""}
              <PhonePlainRow
                icon="tag"
                name={k.name}
                count={k.count}
                mark={k.mark}
                level={k.level}
                act="keyword"
                arg={k.name}
              />
            </>
          ))}
          {savedRows(snap)}
        </>
      );
    }
    if (ui.searchAs === "list") return <>{error}{bookmarks(snap, ui)}</>;
    return <>{error}{tagRows(children(snap, null))}</>;
  }
  if (tag === null) {
    return (
      <>
        {error}
        {tagRows(children(snap, null))}
        {savedRows(snap)}
        <PhoneGroup label={S.collections} />
        {snap.collections.map((c) => (
          <PhonePlainRow
            icon="folder"
            name={c.title}
            count={c.count}
            selected={snap.view.collection === c.id}
            act="collection"
            arg={String(c.id)}
          />
        ))}
      </>
    );
  }
  const kids = children(snap, tag);
  if (kids.length === 0 && snap.list.length === 0) return <>{error}{empty(snap)}</>;
  return (
    <>
      {error}
      {kids.length > 0 ? <PhoneGroup label={PHONE.childTags} /> : ""}
      {tagRows(kids)}
      <div id="p-books" class="flex min-h-11 items-center justify-end gap-1 pr-1">
        <PhoneSegments
          options={[{ key: "off", label: S.subtreeOff }, { key: "on", label: S.subtreeOn }]}
          active={snap.view.subtree ? "on" : "off"}
          act="subtree"
        />
        {/* Always there, so the switch does not move. */}
        <SortButton sort={ui.sort} phone disabled={snap.list.length === 0} />
      </div>
      {snap.list.length > 0 ? bookmarks(snap, ui) : ""}
    </>
  );
}

/// One level of the pivot: where the keyword sits (at the root), the rows one deeper, and the
/// bookmarks tagged exactly at this level. The rows stand for several tags, so they have no `⋯`.
function pivot(snap: Snapshot, ui: R.Ui, shown: NonNullable<Snapshot["pivot"]>): Markup {
  const at = JSON.stringify(shown.path);
  const depth = shown.path.length;
  const kids = shown.rows.filter((r) => r.depth === depth + 1 && JSON.stringify(r.path.slice(0, depth)) === at);
  return (
    <>
      {depth === 0 && shown.contexts.length > 0
        ? (
          <div class="flex flex-wrap items-center gap-2 border-b border-border bg-pane px-4 py-2 text-phone-caption">
            <span class="text-muted">{S.appears}</span>
            {shown.contexts.map((c) => (
              <button type="button" class="inline-flex h-11 items-center rounded-control border border-border bg-canvas px-4 text-phone-body" data-act="chip" data-arg={c.tag}>
                {`${c.parent ?? S.pivotTop} · ${num(c.count)}`}
              </button>
            ))}
          </div>
        )
        : ""}
      {kids.length > 0 ? <PhoneGroup label={PHONE.childTags} /> : ""}
      {kids.map((r) => <PhoneTagRow path={JSON.stringify(r.path)} name={r.name} count={r.count} leaf={!r.has_children} act="pivot" />)}
      {snap.list.length > 0
        ? (
          <div id="p-books" class="flex items-center justify-between pr-1">
            <PhoneGroup label={PHONE.tagBookmarks} />
            {sortButton(snap, ui)}
          </div>
        )
        : ""}
      {snap.list.length > 0 || kids.length === 0 ? bookmarks(snap, ui) : ""}
    </>
  );
}

/// The search tab shows results: keywords are on, or the text of a saved query (D134).
function searching(snap: Snapshot): boolean {
  return snap.view.query.trim() !== "" || snap.view.text.trim() !== "";
}

/// What a saved query is updated to, or null when there is nothing to keep: the view's filters,
/// with the search tab's query while on another tab (D70).
export function currentFilter(snap: Snapshot, ui: R.Ui): SavedFilter | null {
  const aside = tab(snap, ui) !== "search";
  const now = { ...R.shownFilter(snap), ...(aside ? { q: ui.searchQuery } : {}) };
  const bad = aside ? ui.searchBad : snap.query_error !== null;
  return bad || (now.q?.trim() === "" && now.text?.trim() === "") ? null : now;
}

/// The drilled finding's place in this snapshot's health list, or -1 once it is gone.
export function findingIndex(snap: Snapshot, ui: R.Ui): number {
  const f = ui.finding;
  if (f === null) return -1;
  return snap.health?.findings.findIndex((r) => r.finding.check === f.check && r.finding.label === f.label) ?? -1;
}

/// Health (page 33): the findings grouped by check, one row each; a row drills into its detail,
/// which says what the one action does and runs it (the core still confirms).
function health(snap: Snapshot, ui: R.Ui): Markup {
  const findings = snap.health?.findings ?? [];
  const at = findingIndex(snap, ui);
  if (at >= 0 && ui.finding !== null) {
    const r = findings[at];
    const f = r.finding;
    const o = f.offer;
    const target = o.offer === "merge" && f.tags.length > 1 ? f.tags : null;
    const off = o.offer !== "view" && !snap.can_edit;
    return (
      <div class="flex min-h-full flex-col gap-4 p-4 pb-6 text-phone-body">
        <span>
          {o.offer === "normalize"
            ? PHONE.whyNormalize
            : PHONE.why(f.check, f.tags.length, f.bookmarks.length, snap.view.max_depth)}
        </span>
        {f.tags.length > 0
          ? (
            <div class="flex flex-wrap items-center gap-1">
              {target === null
                ? f.tags.map((t) => <PhoneChip path={t} />)
                : (
                  <>
                    <PhoneChip path={target[0]} />
                    <span class="text-muted">→</span>
                    {target.slice(1).map((t) => <PhoneChip path={t} />)}
                  </>
                )}
            </div>
          )
          : <span class="break-all text-phone-caption text-muted">{f.label}</span>}
        {ui.finding.titles.length > 0
          ? (
            <div class="flex flex-col gap-1 text-phone-caption text-muted">
              {ui.finding.titles.map((t) => <span class="truncate">{t}</span>)}
              {ui.finding.more > 0 ? <span>{PHONE.moreTitles(ui.finding.more)}</span> : ""}
            </div>
          )
          : ""}
        <span class="flex-1" />
        {f.check === "empty_tag"
          ? (
            <button
              type="button"
              class="flex h-12 shrink-0 items-center justify-center rounded-panel border border-border font-semibold disabled:text-dim"
              data-act={off ? undefined : "cleanup"}
              disabled={off}
            >
              {S.cleanupAll(R.emptyTags(snap))}
            </button>
          )
          : ""}
        <button
          type="button"
          class={`flex h-12 shrink-0 items-center justify-center rounded-panel font-semibold ${
            off ? "bg-pane text-dim" : "bg-accent-fill text-accent-ink active:opacity-80"
          }`}
          data-act={off ? undefined : "offer"}
          data-arg={String(at)}
          disabled={off}
        >
          {r.action}
        </button>
      </div>
    );
  }
  if (findings.length === 0) return R.health(snap, ui);
  return (
    <>
      {findings.map((r, i) => (
        <>
          {i === 0 || findings[i - 1].check !== r.check ? <PhoneGroup label={r.check} /> : ""}
          <PhoneFindingRow tags={r.finding.tags} note={r.note} label={r.finding.label} arg={String(i)} />
        </>
      ))}
    </>
  );
}

/// The connect screen (page 43): the desktop's card as a full screen, no tab bar.
function connect(ui: R.Ui): Markup {
  return (
    <div class="flex min-h-full flex-col gap-4 bg-pane px-4 pt-8">
      <span class="flex items-center gap-2 text-phone-title font-semibold">
        <span class="text-accent">
          <Icon name="key" size="size-6" />
        </span>
        {S.connect}
      </span>
      <span class="text-phone-caption text-muted">{S.connectBody}</span>
      <label class="flex flex-col gap-1">
        <TokenField ui={ui} />
      </label>
      <button
        type="button"
        class="flex h-12 items-center justify-center rounded-panel bg-accent-fill font-semibold text-accent-ink active:opacity-80"
        data-act="save_token"
      >
        {S.connectButton}
      </button>
    </div>
  );
}

/// The token field's label, input and error, inside the caller's label.
function TokenField(props: { ui: R.Ui }): Markup {
  const error = props.ui.tokenError;
  return (
    <>
      <span class="text-phone-caption text-muted">{S.token}</span>
      <input
        id="token"
        type="password"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        class={`h-11 w-full rounded-control border bg-canvas px-2.5 text-phone-body outline-none placeholder:text-dim focus:border-focus ${
          error ? "border-danger" : "border-border"
        }`}
        placeholder={S.tokenPlaceholder}
        data-key="save_token"
      />
      {error ? <span class="text-phone-caption text-danger">{error}</span> : ""}
    </>
  );
}

/// The strip under the nav bar (page 43): first pull, a refused token, offline, a rate-limit wait
/// with no batch running (a batch's toast carries it), a sync error.
export function banner(snap: Snapshot, ui: R.Ui): Markup | "" {
  if (R.bodyKind(snap, ui) === "connect") return "";
  if (snap.banner !== null) return R.banner(snap, "phone");
  const line = snap.status;
  if (snap.auth === "set" && !snap.online) {
    return <Banner tone="warn" icon="offline" size="phone"><span>{PHONE.offline}</span></Banner>;
  }
  if (line === null || line.tone === "info" || (line.tone === "warn" && snap.batch !== null)) {
    return ui.homeHint
      ? <Banner tone="warn" size="phone" dismiss="hide_home_hint"><span>{PHONE.homeHint}</span></Banner>
      : "";
  }
  return (
    <Banner tone={line.tone} icon={line.tone === "danger" ? "alert" : "sync"} size="phone">
      <span>{line.text}</span>
    </Banner>
  );
}

/// Why a list is empty, centred in the body.
function empty(snap: Snapshot): Markup {
  return <div class="flex min-h-full flex-col">{R.empty(snap, "phone")}</div>;
}

/// Settings (page 33): an iOS grouped list. The token only shows masked.
function settings(snap: Snapshot, ui: R.Ui): Markup {
  const online = snap.online && snap.auth === "set";
  const used = snap.catalog_used;
  const { lastPull, lastDelta } = snap.sync;
  const lastSync = lastPull === null || (lastDelta !== null && lastDelta > lastPull) ? lastDelta : lastPull;
  const langs = R.langChoices();
  const themes = R.themeChoices();
  if (ui.settingsPage === "log") {
    return (
      <div class="flex min-h-full flex-col gap-5 bg-pane pb-8 pt-3">
        <PhoneInsetGroup title={PHONE.syncLogNote}>
          <PhoneItem label={PHONE.copyLog} tone="accent" act="copy_log" />
          {synclog.shown().map((l) => <span class="select-text break-words border-b border-border px-3 py-2 text-phone-caption tabular-nums">{l}</span>)}
        </PhoneInsetGroup>
      </div>
    );
  }
  if (ui.settingsPage !== null) {
    const [choices, act, at] = ui.settingsPage === "lang"
      ? [langs, "set_lang", snap.settings.lang ?? ""]
      : [themes, "set_theme", snap.settings.theme ?? ""];
    return (
      <div class="flex min-h-full flex-col gap-5 bg-pane pb-8 pt-3">
        <PhoneInsetGroup title={PHONE.lookNote}>
          {choices.map((c) => <PhoneItem label={c.label} act={act} arg={c.key} checked={c.key === at} />)}
        </PhoneInsetGroup>
      </div>
    );
  }
  const line = snap.status;
  const state = line === null
    ? lastSync === null ? S.syncedNever : S.synced
    : line.tone !== "info"
    ? PHONE.syncStopped
    : line.meter === null
    ? line.text
    : `${line.text} ${line.meter}%`;
  const label = (choices: { key: string; label: string }[], key: string) => choices.find((c) => c.key === key)?.label ?? "";
  return (
    <div class="flex min-h-full flex-col gap-5 bg-pane pb-8 pt-3">
      <PhoneInsetGroup title={S.sectionLook}>
        <PhoneItem label={S.language} value={label(langs, snap.settings.lang ?? "")} act="settings_page" arg="lang" more />
        <PhoneItem label={S.theme} value={label(themes, snap.settings.theme ?? "")} act="settings_page" arg="theme" more />
      </PhoneInsetGroup>
      <PhoneInsetGroup title={PHONE.sectionRaindrop}>
        {snap.auth === "missing" || ui.replacingToken
          ? (
            <>
              <label class="flex flex-col gap-1 border-b border-border px-3 py-2.5">
                <TokenField ui={ui} />
              </label>
              <PhoneItem label={S.tokenSave} tone="accent" act="save_token" />
            </>
          )
          : (
            <>
              <PhoneItem label={S.token} value={"•".repeat(8)} />
              <PhoneItem label={S.tokenReplace} tone="accent" act="replace_token" />
            </>
          )}
      </PhoneInsetGroup>
      <PhoneInsetGroup title={S.sectionCache}>
        <PhoneItem label={S.bookmark} value={num(snap.total)} />
        <PhoneItem label={PHONE.syncState} value={state} />
        <PhoneItem label={PHONE.lastSync} value={R.when(lastSync, ui.now)} />
        <PhoneItem label={PHONE.lastCompare} value={R.when(snap.sync.lastReconcile, ui.now)} />
        <PhoneItem label={S.syncNow} tone="accent" act="sync_now" disabled={!online} />
        <PhoneItem label={S.reconcile(snap.reconcile_calls)} tone="accent" act="reconcile_now" disabled={!online} />
        <PhoneItem label={PHONE.syncLog} act="settings_page" arg="log" more />
      </PhoneInsetGroup>
      <PhoneInsetGroup title={PHONE.sectionCatalog}>
        <div class="flex flex-col gap-1.5 border-b border-border px-3 py-2.5 text-phone-body">
          <span class="flex justify-between">
            {PHONE.catalogSpace}
            <span class="tabular-nums text-muted">
              {num(used)} / {num(snap.catalog_limit)}
            </span>
          </span>
          <Meter percent={(used * 100) / Math.max(1, snap.catalog_limit)} />
        </div>
        <label class="flex min-h-11 items-center justify-between gap-3 px-3 text-phone-body">
          {S.maxDepth}
          <input
            id="max-depth"
            type="number"
            inputmode="numeric"
            min="1"
            max="12"
            enterkeyhint="done"
            class="w-16 bg-transparent text-right tabular-nums text-muted outline-none focus:text-text"
            value={String(snap.view.max_depth)}
            data-key="set_max_depth"
          />
        </label>
      </PhoneInsetGroup>
      <PhoneInsetGroup title={PHONE.sectionOther}>
        <PhoneItem label={S.exportJson} tone="accent" act="export" disabled={snap.auth !== "set"} />
        <PhoneItem label={S.sectionAbout} value={`${APP_NAME} ${ui.version}`} />
        <PhoneItem label={S.signOut} tone="danger" act="ask_sign_out" />
      </PhoneInsetGroup>
      <span class="px-7 text-phone-caption text-dim">{S.build(ui.stamp)}</span>
    </div>
  );
}

function tagRows(rows: TreeRow[]): Markup {
  return <>{rows.map((r) => <PhoneTagRow path={r.path} name={r.name} count={r.count} leaf={!r.has_children} />)}</>;
}

export function row(b: Bookmark, now: number) {
  return {
    id: b._id,
    title: b.title || b.link,
    href: R.safeLink(b.link),
    domain: R.domainOf(b),
    date: R.shortDate(b.created, now),
    tags: b.tags,
  };
}

/// The list's first `ui.shown` rows, then 再顯示 for the next page. The Inbox's select mode shows
/// the checkbox, and a tap anywhere on a row checks it.
function bookmarks(snap: Snapshot, ui: R.Ui): Markup {
  if (snap.list.length === 0) return empty(snap);
  const left = snap.list.length - ui.shown;
  const box = ui.selecting && snap.view.mode === "inbox";
  return (
    <>
      {snap.list.slice(0, ui.shown).map((b, i) => (
        <PhoneBookmarkRow
          bookmark={row(b, ui.now)}
          checkbox={box}
          checked={box && ui.checked.has(b._id)}
          under={snap.under[i]?.join(", ") || undefined}
        />
      ))}
      {left > 0
        ? (
          <button type="button" class="block w-full py-3 text-center text-phone-body text-accent" data-act="phone_more">
            {PHONE.more(Math.min(left, PHONE_PAGE))}
          </button>
        )
        : ""}
    </>
  );
}

// ---- Menus and the picker sheet (page 31) -------------------------------------------------------

/// The `⋯` menu's rows. A bookmark at a tag level can move off that tag or lose it; elsewhere it
/// can only gain one. Cut, Copy and Paste become 移動到… and 連結到…. Offline every row is shown
/// disabled (page 43).
export function menuItems(snap: Snapshot, ui: R.Ui): PhoneMenuItem[] {
  const m = ui.phoneMenu;
  if (m === null) return [];
  if (m.kind === "sort") return R.sortItems(ui);
  const off = !snap.can_edit;
  if (m.kind === "keyword") {
    const mark = snap.keywords.find((k) => k.name === m.name)?.mark ?? "none";
    return [
      { key: "include", label: PHONE.include, disabled: mark === "include" },
      { key: "exclude", label: PHONE.exclude, disabled: mark === "exclude" },
      { key: "none", label: PHONE.takeOut, disabled: mark === "none" },
      "separator",
      { key: "pivot", label: S.pivotMenu(m.name) },
    ];
  }
  if (m.kind === "saved") {
    return [
      { key: "rename", label: S.menuRename, disabled: off },
      { key: "update", label: S.updateQuery, disabled: off || currentFilter(snap, ui) === null },
      "separator",
      { key: "delete", label: S.deleteQuery, tone: "danger", disabled: off },
    ];
  }
  if (m.kind === "tag") {
    return [
      { key: "rename", label: S.menuRename, disabled: off },
      { key: "move", label: PHONE.moveTo, disabled: off },
      { key: "copytag", label: PHONE.copyTo, disabled: off },
      { key: "merge", label: S.menuMerge, disabled: off },
      { key: "describe", label: S.menuDescribe, disabled: off },
      { key: "create", label: S.menuCreateChild, disabled: off },
      "separator",
      { key: "delete", label: S.menuDeleteTag, tone: "danger", disabled: off },
    ];
  }
  const b = snap.list.find((x) => x._id === m.id);
  const tag = level(snap);
  const at = tag !== null && b !== undefined && (snap.view.subtree || b.tags.includes(tag));
  return [
    { key: "edit", label: PHONE.edit, disabled: off },
    ...(at
      ? [
        { key: "retag", label: PHONE.moveTo, disabled: off },
        { key: "add", label: PHONE.addTag, disabled: off },
        { key: "remove", label: PHONE.remove(tag ?? ""), disabled: off },
      ]
      : [{ key: "add", label: PHONE.addTag, disabled: off }]),
    "separator",
    { key: "delete", label: PHONE.deleteBookmark, tone: "danger", disabled: off },
  ] as PhoneMenuItem[];
}

/// The menu's title: the bookmark's title, or the tag's path and count.
function menuTitle(snap: Snapshot, ui: R.Ui): string {
  const m = ui.phoneMenu;
  if (m === null) return "";
  if (m.kind === "sort") return S.sort;
  if (m.kind === "keyword" || m.kind === "saved") return m.name;
  if (m.kind === "tag") return S.menuTitle(m.tag, snap.tree.find((r) => r.path === m.tag)?.count ?? 0);
  const b = snap.list.find((x) => x._id === m.id);
  return b === undefined ? "" : b.title || b.link;
}

function titleOf(snap: Snapshot, id: number | undefined): string {
  const b = snap.list.find((x) => x._id === id);
  return b === undefined ? "" : b.title || b.link;
}

/// The picker sheet's frame, or the `⋯` menu.
export function popup(snap: Snapshot, ui: R.Ui): Markup | "" {
  const p = ui.picker;
  if (p !== null) {
    const one = p.ids.length === 1 ? titleOf(snap, p.ids[0]) : "";
    const [title, confirm, target] = p.mode === "retag"
      ? [PHONE.sheetMove, PHONE.move, PHONE.retagTarget(one, p.tag ?? "")]
      : p.mode === "copytag"
      ? [PHONE.sheetCopy, PHONE.apply, PHONE.copyTagTarget(p.tag ?? "")]
      : p.mode === "move"
      ? [PHONE.sheetMove, PHONE.move, S.moveTarget(p.tag ?? "")]
      : p.mode === "merge"
      ? [PHONE.sheetMerge, PHONE.merge, S.mergeTarget(p.tag ?? "")]
      : p.mode === "form"
      ? [PHONE.sheetAdd, PHONE.apply, S.addTagsTarget]
      : [PHONE.sheetAdd, PHONE.apply, one !== "" ? PHONE.copyTarget(one) : S.pickerTarget(p.ids.length)];
    return <PhonePickerSheet title={title} confirm={confirm} target={target} placeholder={S.pickerPlaceholder} cancel={S.cancel} />;
  }
  const m = ui.phoneMenu;
  if (m === null) return "";
  return <PhoneMenu items={menuItems(snap, ui)} title={menuTitle(snap, ui)} top={m.top} dim={m.dim} width={m.kind === "sort" ? "w-48" : undefined} />;
}

export function pickerOptions(ui: R.Ui): Markup | "" {
  const p = ui.picker;
  if (p === null) return "";
  return (
    <PhonePickerOptions options={p.options} highlighted={p.highlighted} createLabel={S.pickerCreate} topLabel={S.topLevel} />
  );
}

// ---- Dialogs: sheets, the action sheet and alerts (pages 32, 43) ---------------------------------

export function layer(snap: Snapshot, ui: R.Ui): Markup | "" {
  const d = ui.dialog;
  if (d === null) return "";
  if (!("host" in d)) return confirm(d);
  switch (d.host) {
    case "edit":
      return editSheet(snap, d);
    case "add":
      return addSheet(snap, d);
    case "sign_out":
      return (
        <PhoneActionSheet title={S.signOutTitle} lines={<span>{S.signOutBody}</span>} confirm={S.signOutConfirm} cancel={S.cancel} />
      );
    case "bookmarks":
      return (
        <PhoneSheet title={S.duplicatesTitle} cancel={S.close} confirm="">
          <span class="text-phone-caption text-muted">{d.label}</span>
          <div class="flex flex-col border-t border-border">
            {d.bookmarks.map((b) => (
              <button type="button" class="block w-full text-left" data-act="goto" data-arg={String(b._id)}>
                <PhoneBookmarkRow bookmark={{ ...row(b, ui.now), href: null }} />
              </button>
            ))}
          </div>
          <span class="text-phone-caption text-muted">{S.duplicatesNote}</span>
        </PhoneSheet>
      );
    default: {
      const text = d.host === "query"
        ? R.queryText(snap, d)
        : d.host === "rename"
        ? { title: S.renameTitle(d.tag), confirm: S.renameConfirm, value: d.name, note: S.renameNote }
        : d.host === "describe"
        ? { title: S.describeTitle(d.tag), confirm: S.save, value: d.description, note: S.describeNote }
        : { title: S.createTitle(d.parent), confirm: S.add, value: d.name ?? "", note: S.createNote };
      const error = d.host === "describe" ? undefined : d.error;
      return (
        <PhoneAlert title={text.title} cancel={S.cancel} confirm={text.confirm}>
          <input
            id="dialog-input"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="done"
            class={`h-10 w-full rounded-control border bg-canvas px-2 text-left text-phone-body outline-none ${
              error === undefined ? "border-border focus:border-focus" : "border-danger"
            }`}
            value={text.value}
            autofocus
          />
          {error === undefined ? <span class="text-muted">{text.note}</span> : <span class="text-danger">{error}</span>}
        </PhoneAlert>
      );
    }
  }
}

/// The core's confirmations: a destructive one is an action sheet, the rest an alert; an unasked
/// one (retry, the catalog lost) waits for a tap, or Tab.
function confirm(d: ConfirmEffect): Markup {
  const lines = (
    <>
      {d.tags.length > 0 ? <div class="flex flex-wrap justify-center gap-1">{d.tags.map((t) => <PhoneChip path={t} />)}</div> : ""}
      {d.lines.map((l) => <span>{l}</span>)}
      {d.note === null ? "" : <span class="rounded-control bg-pane px-3 py-2 text-muted">{d.note}</span>}
    </>
  );
  if (d.danger && !d.unasked) {
    return <PhoneActionSheet title={d.title} lines={lines} confirm={d.confirm} cancel={d.cancel} dialogKey={String(d.id)} />;
  }
  return (
    <PhoneAlert title={d.title} cancel={d.cancel} confirm={d.confirm} safe={d.unasked} dialogKey={String(d.id)}>
      {lines}
    </PhoneAlert>
  );
}

/// The edit sheet (page 32): title, URL, tags (each chip and 加 tag runs at once, as the desktop
/// detail panel does), note, the excerpt shown only, and delete at the bottom, apart from 儲存.
function editSheet(snap: Snapshot, d: Extract<R.HostDialog, { host: "edit" }>): Markup {
  const b = d.bookmark;
  const owner = String(b._id);
  const off = !snap.can_edit;
  return (
    <PhoneSheet title={PHONE.editTitle} cancel={S.cancel} confirm={<PhoneSheetButton label={S.save} act="save_edit" disabled={off} />}>
      <PhoneField id="p-edit-title" label={S.title} value={b.title} owner={owner} />
      <PhoneField id="p-edit-link" label={S.url} value={b.link} owner={owner} inputmode="url" />
      <PhoneTagsField label={S.tags} tags={b.tags} add={S.addTags} remove="edit_untag" open="edit_tag" readOnly={off} />
      <PhoneField id="p-edit-note" label={S.note} value={b.note} owner={owner} placeholder={S.none} multiline />
      {b.excerpt
        ? (
          <div class="flex flex-col gap-1">
            <span class="text-phone-caption font-medium text-muted">{S.excerpt}</span>
            <span class="text-phone-caption text-muted">{b.excerpt}</span>
          </div>
        )
        : ""}
      <span class="flex-1" />
      {off ? "" : (
        <button type="button" class="h-11 shrink-0 rounded-control bg-danger-soft text-phone-body text-danger" data-act="edit_delete">
          {PHONE.deleteBookmark}
        </button>
      )}
    </PhoneSheet>
  );
}

/// The add form as a sheet (page 32); the duplicates, tags and confirm are regions of their own,
/// so typing never redraws an input.
function addSheet(snap: Snapshot, d: Extract<R.HostDialog, { host: "add" }>): Markup {
  const collections = [
    { id: -1, title: "Unsorted" },
    ...snap.collections.filter((c) => c.id !== -1).map((c) => ({ id: c.id, title: c.title })),
  ];
  return (
    <PhoneSheet title={S.addTitle} cancel={S.cancel} confirm={<span id="add-confirm" class="contents" />}>
      <PhoneField id="add-link" label={S.url} placeholder="https://" inputmode="url" autofocus owner="add" />
      <div id="add-duplicates" class="contents" />
      <PhoneField id="add-title" label={S.addTitleLabel} placeholder={S.addTitlePlaceholder} owner="add" />
      <div id="add-tags" />
      <label class="flex w-full flex-col gap-1">
        <span class="text-phone-caption font-medium text-muted">{S.addCollection}</span>
        <select id="add-collection" class="h-11 w-full rounded-control border border-border bg-canvas px-3 text-phone-body outline-none">
          {collections.map((c) => <option value={String(c.id)} selected={c.id === d.collection}>{c.title}</option>)}
        </select>
      </label>
    </PhoneSheet>
  );
}

export function addDuplicates(ui: R.Ui): Markup | "" {
  const d = R.addFormOf(ui);
  if (d === null || d.duplicates.length === 0) return "";
  return (
    <div class="flex flex-col gap-1.5 rounded-control bg-warn-soft p-3">
      <span class="text-phone-caption font-medium text-warn">{S.addDuplicates}</span>
      {d.duplicates.map((b) => (
        <div class="flex flex-col gap-1">
          <span class="text-phone-body">{b.title || b.link}</span>
          {b.tags.length > 0 ? <div class="flex flex-wrap gap-1">{b.tags.map((t) => <PhoneChip path={t} />)}</div> : ""}
        </div>
      ))}
    </div>
  );
}

export function addTags(ui: R.Ui): Markup | "" {
  const d = R.addFormOf(ui);
  if (d === null) return "";
  return <PhoneTagsField label={S.tags} tags={d.tags} add={S.addTags} note={d.tags.length === 0 ? S.addNoTags : undefined} remove="add_untag" open="add_picker" />;
}

export function addConfirm(ui: R.Ui): Markup | "" {
  const d = R.addFormOf(ui);
  if (d === null) return "";
  return <PhoneSheetButton label={d.duplicates.length > 0 ? S.addAnyway : S.add} act="confirm" />;
}

const TABS: { key: PhoneTabKey; icon: PhoneTab["icon"] }[] = [
  { key: "tree", icon: "tree" },
  { key: "inbox", icon: "inbox" },
  { key: "search", icon: "search" },
  { key: "health", icon: "health" },
  { key: "settings", icon: "settings" },
];

export function tabs(snap: Snapshot, ui: R.Ui): Markup | "" {
  if (R.bodyKind(snap, ui) === "connect") return "";
  if (ui.selecting && tab(snap, ui) === "inbox") {
    const n = ui.checked.size;
    const off = n === 0 || !snap.can_edit;
    return (
      <nav class="flex h-12.5 shrink-0 items-center justify-between border-t border-border bg-pane px-4 pb-[env(safe-area-inset-bottom)] text-phone-body">
        <span class="text-muted">{PHONE.selected(n)}</span>
        <button
          type="button"
          class={`flex h-11 items-center gap-1 font-semibold ${off ? "text-dim" : "text-accent"}`}
          data-act={off ? undefined : "open_picker"}
          disabled={off}
        >
          <Icon name="tag" size="size-5" />
          {S.addTags}
        </button>
      </nav>
    );
  }
  return (
    <PhoneTabBar
      tabs={TABS.map((t) => ({
        key: t.key,
        icon: t.icon,
        label: PHONE.tabs[t.key],
        badge: t.key === "inbox" ? snap.inbox_count : undefined,
      }))}
      active={tab(snap, ui)}
    />
  );
}
