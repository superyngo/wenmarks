// deno-lint-ignore-file jsx-key
// The phone components (M4.0 handoff), class lists copied from design/system/components/ (chrome:
// PhoneNavBar, PhoneTabBar; tree: PhoneTagRow; bookmark: PhoneBookmarkRow, Checkbox phone size;
// tag: TagChip and Count phone sizes; pages 30 and 33: PlainRow, SearchHead). Clickable parts
// carry `data-act` for main.ts. Change the design page first, then this file.
import type { Child, Markup } from "@app/jsx/jsx-runtime";
import { Icon, type IconName } from "./icon.tsx";
import { type Group, GROUP_LOOK, type KeywordLevel, keywordText, tagSegments } from "./parts.tsx";
import { num, PHONE, S } from "../strings.ts";
import type { Chip, Mark } from "../types.ts";

/// iOS-style navigation bar: back, title, trailing action. `large` puts the title under the bar.
export function PhoneNavBar(
  props: { title: string; back?: string; trailing?: Child; large?: boolean },
): Markup {
  return (
    <div class="flex shrink-0 flex-col border-b border-border bg-pane pt-[env(safe-area-inset-top)]">
      <div class="flex h-11 items-center justify-between px-2 text-phone-body">
        {props.back
          ? (
            <button type="button" class="flex min-w-20 items-center text-accent" data-act="back">
              <Icon name="chevronLeft" size="size-6" />
              <span class="max-w-24 truncate">{props.back}</span>
            </button>
          )
          : <span class="min-w-20" />}
        <span class="truncate font-semibold">{props.large ? "" : props.title}</span>
        <span class="flex min-w-20 justify-end text-accent">{props.trailing ?? ""}</span>
      </div>
      {props.large ? <span class="px-4 pb-2 text-phone-large font-bold">{props.title}</span> : ""}
    </div>
  );
}

export type PhoneTab = { key: string; icon: IconName; label: string; badge?: number };

/// iOS-style bottom tab bar; the home indicator's inset sits below it.
export function PhoneTabBar(props: { tabs: PhoneTab[]; active: string }): Markup {
  return (
    <nav class="flex shrink-0 items-start border-t border-border bg-pane pt-1.5 pb-[env(safe-area-inset-bottom)]">
      {props.tabs.map((tab) => (
        <button
          type="button"
          class={`relative flex h-11 flex-1 flex-col items-center gap-0.5 text-micro ${
            tab.key === props.active ? "text-accent" : "text-muted"
          }`}
          data-act="tab"
          data-arg={tab.key}
        >
          <Icon name={tab.icon} size="size-6" />
          {tab.label}
          {tab.badge
            ? (
              <span class="absolute -top-1 left-1/2 ml-2 rounded-full bg-danger-fill px-1.5 text-micro text-accent-ink">
                {num(tab.badge)}
              </span>
            )
            : ""}
        </button>
      ))}
    </nav>
  );
}

/// A phone group label.
export function PhoneGroup(props: { label: string }): Markup {
  return <span class="block px-4 pb-1 pt-3 text-phone-caption font-medium text-muted">{props.label}</span>;
}

export function PhoneCount(props: { value: number }): Markup {
  return (
    <span class={`shrink-0 tabular-nums text-phone-body ${props.value === 0 ? "text-dim" : "text-muted"}`}>
      {num(props.value)}
    </span>
  );
}

export function PhoneChip(props: { path: string }): Markup {
  return (
    <span class="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-chip bg-accent-soft px-2 text-phone-caption text-accent-on-soft">
      {tagSegments(props.path).map((segment, index) => (
        <>
          {index > 0 ? <span class="text-dim">/</span> : ""}
          <span>{segment}</span>
        </>
      ))}
    </span>
  );
}

/// One drill-down row: 44px minimum, name, count, `⋯` (the row menu, §8.8), chevron. Tapping the
/// row outside `⋯` drills in.
/// `act` replaces the drill-down of a tag, and such a row has no `⋯`.
export function PhoneTagRow(props: { path: string; name: string; count: number; leaf: boolean; act?: string }): Markup {
  return (
    <div
      class="flex min-h-11 cursor-default select-none items-center gap-3 border-b border-border bg-canvas py-2.5 pl-4 pr-2 text-phone-body [-webkit-touch-callout:none] active:bg-hover"
      data-act={props.act ?? "drill"}
      data-arg={props.path}
    >
      <span class="text-accent">
        <Icon name="tag" size="size-5" />
      </span>
      <span class={`min-w-0 flex-1 truncate ${props.count === 0 ? "text-muted" : "text-text"}`}>{props.name}</span>
      <PhoneCount value={props.count} />
      {props.act === undefined
        ? (
          <button type="button" class="flex size-8 items-center justify-center text-muted" data-act="tag_more" data-arg={props.path}>
            <Icon name="more" size="size-5" />
          </button>
        )
        : ""}
      <span class="text-dim">
        {props.leaf ? <span class="inline-block size-4" /> : <Icon name="chevronRight" size="size-4" />}
      </span>
    </div>
  );
}

/// A plain row for things that are not tags (keywords, collections): no `⋯` (page 30). A keyword
/// row shows its group (page 13), told apart by shape as well as colour; long-press opens its menu.
export function PhonePlainRow(
  props: {
    icon: "tag" | "folder";
    name: string;
    count: number;
    selected?: boolean;
    mark?: Mark;
    level?: KeywordLevel;
    act: string;
    arg: string;
  },
): Markup {
  const mark = props.mark ?? "none";
  const exclude = mark === "exclude";
  const text = props.level === undefined
    ? props.count === 0 ? "text-muted" : "text-text"
    : keywordText(mark, props.level);
  return (
    <div
      class={`flex min-h-11 cursor-default select-none items-center gap-3 border-b border-border py-2.5 pl-4 pr-4 text-phone-body [-webkit-touch-callout:none] ${
        props.selected || mark === "include" ? "bg-selected" : "bg-canvas active:bg-hover"
      }`}
      data-act={props.act}
      data-arg={props.arg}
    >
      <span
        class={exclude
          ? "flex size-5 items-center justify-center text-danger"
          : mark === "any"
          ? "rounded-chip text-accent outline-1 outline-offset-2 outline-dashed outline-accent"
          : props.level === "related" && mark === "none"
          ? "text-accent"
          : "text-muted"}
      >
        {exclude ? "−" : <Icon name={props.icon} size="size-5" />}
      </span>
      <span class={`min-w-0 flex-1 truncate ${text}`}>{props.name}</span>
      {exclude ? "" : <PhoneCount value={props.count} />}
    </div>
  );
}

export type PhoneRowBookmark = { id: number; title: string; href: string | null; domain: string; date: string; tags: string[] };

/// One bookmark row: the title is a plain link (tap opens the URL, long-press is iOS's own
/// preview); domain and date, tags, and `⋯`. `checkbox` shows the multi-select circle. `under`
/// marks an indirect entry in subtree mode: dimmed, with its path below the level's tag.
export function PhoneBookmarkRow(
  props: { bookmark: PhoneRowBookmark; checkbox?: boolean; checked?: boolean; under?: string },
): Markup {
  const b = props.bookmark;
  const id = String(b.id);
  const tone = props.under ? "text-muted" : "text-text";
  return (
    <div
      class={`flex select-none gap-3 border-b border-border py-3 pl-4 pr-2 [-webkit-touch-callout:none] ${props.checked ? "bg-selected" : "bg-canvas"}`}
      data-row={id}
      data-act={props.checkbox ? "check" : undefined}
      data-arg={props.checkbox ? id : undefined}
    >
      {props.checkbox
        ? (
          <span class="pt-0.5">
            <PhoneCheckbox checked={props.checked ?? false} />
          </span>
        )
        : ""}
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        {b.href === null || props.checkbox
          ? <span class={`line-clamp-2 text-phone-body ${tone}`}>{b.title}</span>
          : (
            <a class={`line-clamp-2 text-phone-body ${tone} [-webkit-touch-callout:default]`} href={b.href} target="_blank" rel="noopener noreferrer">
              {b.title}
            </a>
          )}
        <span class="truncate text-phone-caption text-muted">
          {props.under ? <span class="text-dim">↳ {props.under} ·</span> : ""} {b.domain} · {b.date}
        </span>
        {b.tags.length > 0
          ? <div class="flex flex-wrap gap-1 pt-0.5">{b.tags.map((tag) => <PhoneChip path={tag} />)}</div>
          : ""}
      </div>
      <button type="button" class="flex size-11 shrink-0 items-center justify-center text-muted" data-act="row_more" data-arg={id}>
        <Icon name="more" size="size-5" />
      </button>
    </div>
  );
}

export function PhoneCheckbox(props: { checked: boolean }): Markup {
  return (
    <span
      class={`flex size-5.5 shrink-0 items-center justify-center rounded-full border ${
        props.checked ? "border-accent-fill bg-accent-fill text-accent-ink" : "border-frame bg-canvas"
      }`}
    >
      {props.checked ? <Icon name="check" size="size-3" /> : ""}
    </span>
  );
}

/// 只列這層 / 含子 tag over the list, and 模糊 / 精確 in the search field.
export function PhoneSegments(props: { options: { key: string; label: string }[]; active: string; act: string }): Markup {
  return (
    <div class="grid shrink-0 auto-cols-fr grid-flow-col rounded-control bg-hover p-0.5 text-phone-caption font-medium">
      {props.options.map((o) => (
        <button
          type="button"
          class={`whitespace-nowrap rounded-control px-2.5 py-1 text-center ${
            props.active === o.key ? "bg-canvas text-text shadow-frame" : "text-muted"
          }`}
          aria-pressed={props.active === o.key ? "true" : "false"}
          data-act={props.act}
          data-arg={o.key}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/// A picked keyword, with the looks of the desktop chip (page 13): the name opens its menu, × takes it
/// out; a term the groups cannot say has only the ×. Drawn 32px high, 44px to the finger.
export function PhoneKeywordChip(props: { chip: Chip }): Markup {
  const { name, mark, plain } = props.chip;
  const group = mark as Group;
  const label = `${S.groups[group]}：${name}`;
  const text = <span class={`max-w-48 truncate ${mark === "exclude" ? "line-through" : ""}`}>{name}</span>;
  const finger = "relative flex h-full items-center before:absolute before:inset-x-0 before:-inset-y-1.5";
  return (
    <span class={`inline-flex h-8 shrink-0 items-center rounded-control border text-phone-caption ${GROUP_LOOK[group]}`} title={label} data-chip={name}>
      {plain
        ? (
          <button type="button" class={`${finger} pl-3 pr-1`} data-act="chip_menu" data-arg={name} aria-label={label} aria-haspopup="menu">
            {text}
          </button>
        )
        : <span class="pl-3 pr-1">{text}</span>}
      <button type="button" class={`${finger} w-8 justify-center`} data-act={plain ? "chip_drop" : "term_drop"} data-arg={name} aria-label={S.dropChip(name)}>
        <Icon name="close" size="size-4" />
      </button>
    </span>
  );
}

/// Keywords offered over the list while typing (page 13); a tap makes a chip.
export function PhoneSuggestions(props: { rows: { path: string; count: number }[] }): Markup {
  return (
    <div id="suggest" class="flex flex-col">
      <PhoneGroup label={S.keywords} />
      {props.rows.map((row) => (
        <button
          type="button"
          class="flex min-h-11 items-center gap-3 border-b border-border px-4 text-left text-phone-body active:bg-hover"
          data-act="suggest"
          data-arg={row.path}
        >
          <span class="text-accent">
            <Icon name="plus" size="size-5" />
          </span>
          <span class="min-w-0 flex-1 truncate">{row.path}</span>
          <PhoneCount value={row.count} />
        </button>
      ))}
    </div>
  );
}

/// The line over the list (page 13): how many, the switch, the order. `below` is how many match with the
/// levels under this one, when more than are listed.
export function PhoneListLine(props: { count?: number; below: number | null; children: Child }): Markup {
  return (
    <div class="flex flex-col border-b border-border">
      <div class="flex min-h-11 items-center gap-2 pl-4 pr-1">
        <span class="min-w-0 flex-1 truncate text-phone-caption text-muted">{props.count === undefined ? "" : PHONE.listed(props.count)}</span>
        {props.children}
      </div>
      {props.below === null
        ? ""
        : (
          <div class="flex min-h-11 items-center gap-3 border-t border-border pl-4 text-phone-caption text-muted">
            <span class="min-w-0 flex-1">{S.below(props.below)}</span>
            <button type="button" class="h-11 shrink-0 px-4 font-medium text-accent" data-act="subtree" data-arg="on">{S.listAll}</button>
          </div>
        )}
    </div>
  );
}

/// The keyword sheet (page 13): a tap puts a keyword in or takes it out, a long-press offers the groups.
/// It stays open, and its button says how many bookmarks are left. The row of chips is there when empty
/// too, so the first pick moves nothing under the finger.
export function PhoneKeywordSheet(props: { chips: Chip[]; matches: number; children: Child }): Markup {
  return (
    <>
      <div class="absolute inset-0 z-10 bg-scrim" data-act="keyword_done" />
      <div
        id="keyword-sheet"
        class="absolute inset-x-0 bottom-0 z-10 flex h-4/5 flex-col overflow-hidden rounded-t-panel bg-canvas shadow-menu"
        role="dialog"
        aria-modal="true"
        aria-label={S.keywords}
      >
        <span class="mx-auto mt-1.5 h-1.5 w-9 shrink-0 rounded-full bg-frame" />
        <div class="flex h-11 shrink-0 items-center justify-between px-4 text-phone-body">
          <button
            type="button"
            class={`h-11 min-w-16 text-left ${props.chips.length === 0 ? "text-dim" : "text-accent"}`}
            data-act="clear_keywords"
            disabled={props.chips.length === 0}
          >
            {PHONE.clearKeywords}
          </button>
          <span class="truncate font-semibold">{S.keywords}</span>
          <button type="button" class="h-11 min-w-16 text-right font-semibold text-accent" data-act="keyword_done">{PHONE.done}</button>
        </div>
        <div class="flex h-11 shrink-0 gap-2 overflow-x-auto border-b border-border px-4 pt-1 [scrollbar-width:none]">
          {props.chips.map((chip) => <PhoneKeywordChip chip={chip} />)}
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-scroll="keywords">{props.children}</div>
        <div class="shrink-0 border-t border-border px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
          <button
            type="button"
            class="flex h-11 w-full items-center justify-center rounded-panel bg-accent-fill text-phone-body font-semibold text-accent-ink active:opacity-80"
            data-act="keyword_see"
          >
            {PHONE.see(props.matches)}
          </button>
        </div>
      </div>
    </>
  );
}

export type PhoneMenuItem = { key: string; label: string; tone?: "danger"; disabled?: boolean; checked?: boolean } | "separator";

/// The `⋯` menu (page 31): it hangs from the button (or the long-pressed row) at the right edge,
/// never covering the screen. A long-press dims what is behind it.
export function PhoneMenu(props: { items: PhoneMenuItem[]; title: string; top: number; dim: boolean; width?: string }): Markup {
  return (
    <>
      {props.dim ? <div class="absolute inset-0 z-10 bg-scrim" /> : ""}
      <div
        id="menu"
        class={`absolute right-2 z-20 flex ${props.width ?? "w-60"} flex-col overflow-hidden rounded-panel border border-border bg-canvas py-1 shadow-menu`}
        style={`top:${props.top}px`}
        role="menu"
      >
        <span class="truncate px-3 pb-1 pt-1.5 text-phone-caption text-muted">{props.title}</span>
        {props.items.map((item) =>
          item === "separator" ? <span class="my-1 h-px bg-border" /> : (
            <button
              type="button"
              class={`mx-1 flex h-11 items-center justify-between rounded-control px-2 text-left text-phone-body active:bg-hover ${
                item.disabled ? "text-dim" : item.tone === "danger" ? "text-danger" : "text-text"
              }`}
              role={item.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={item.checked === undefined ? undefined : String(item.checked)}
              data-act={item.disabled ? undefined : "pmenu"}
              data-arg={item.key}
              disabled={item.disabled}
            >
              {item.label}
              {item.checked ? <span class="text-accent"><Icon name="check" size="size-5" /></span> : ""}
            </button>
          )
        )}
      </div>
    </>
  );
}

/// The tag picker as a bottom sheet (page 31 移動到…, page 32 加 tag): cancel, title, confirm, the
/// target line, one input (17px, so iOS does not zoom); the chips and options are regions the host
/// fills, so typing never replaces the input.
export function PhonePickerSheet(
  props: { title: string; confirm: string; target: string; placeholder: string; cancel: string },
): Markup {
  return (
    <div class="absolute inset-0 z-30 flex flex-col justify-end bg-scrim">
      <div id="picker" class="flex h-3/4 flex-col rounded-t-panel bg-canvas shadow-menu">
        <span class="mx-auto mt-1.5 h-1.5 w-9 rounded-full bg-frame" />
        <div class="flex h-11 shrink-0 items-center justify-between px-4 text-phone-body">
          <button type="button" class="min-w-16 text-left text-accent" data-act="picker_cancel">{props.cancel}</button>
          <span class="truncate font-semibold">{props.title}</span>
          <button type="button" class="min-w-16 text-right font-semibold text-accent" data-act="picker_apply">
            {props.confirm}
          </button>
        </div>
        <span class="px-4 pt-1 text-phone-caption text-muted">{props.target}</span>
        <div class="mx-4 my-2 flex min-h-11 flex-wrap items-center gap-1 rounded-control border border-focus px-2 py-1 ring-2 ring-accent-soft">
          <span id="picker-chips" class="contents" />
          <input
            id="picker-input"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="done"
            class="min-w-24 flex-1 bg-transparent text-phone-body outline-none placeholder:text-dim"
            placeholder={props.placeholder}
          />
        </div>
        <div id="picker-options" class="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]" />
      </div>
    </div>
  );
}

export type PhonePickerOption = { path: string; count?: number; create?: boolean; top?: boolean };

/// The picker sheet's completions, 44px rows; the last creates the typed path when it is new.
export function PhonePickerOptions(
  props: { options: PhonePickerOption[]; highlighted: number; createLabel: (path: string) => string; topLabel: string },
): Markup {
  return (
    <>
      {props.options.map((o, index) => (
        <button
          type="button"
          class={`mx-2 flex h-11 w-[calc(100%-1rem)] items-center gap-2 rounded-control px-2 text-left text-phone-body ${
            index === props.highlighted ? "bg-selected" : "active:bg-hover"
          }`}
          data-act="pick"
          data-arg={String(index)}
        >
          <span class={o.create ? "text-accent" : "text-muted"}>
            <Icon name={o.create ? "plus" : "tag"} size="size-4" />
          </span>
          <span class={`min-w-0 flex-1 truncate ${o.create ? "text-accent" : "text-text"}`}>
            {o.create ? props.createLabel(o.path) : o.top ? props.topLabel : o.path}
          </span>
          {o.count === undefined ? "" : <PhoneCount value={o.count} />}
        </button>
      ))}
    </>
  );
}

/// A full-height bottom sheet (pages 32, 43): cancel, title and the confirm slot, then a scrolling
/// body. `confirm` is markup so a region (the add form's 新增 / 仍要新增) can fill it.
export function PhoneSheet(
  props: { title: string; cancel: string; confirm: Child; children: Child; dialogKey?: string },
): Markup {
  return (
    <div class="absolute inset-0 z-20 flex flex-col justify-end bg-scrim" role="dialog" aria-modal="true" data-key={props.dialogKey}>
      <div class="flex h-[94%] flex-col rounded-t-panel bg-canvas shadow-menu">
        <span class="mx-auto mt-1.5 h-1.5 w-9 shrink-0 rounded-full bg-frame" />
        <div class="flex h-11 shrink-0 items-center justify-between px-4 text-phone-body">
          <button type="button" class="min-w-16 text-left text-accent" data-act="dismiss">{props.cancel}</button>
          <span class="truncate font-semibold">{props.title}</span>
          <span class="flex min-w-16 justify-end font-semibold text-accent">{props.confirm}</span>
        </div>
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-10 pt-2" data-scroll="sheet">
          {props.children}
        </div>
      </div>
    </div>
  );
}

/// The sheet's text button (confirm slot).
export function PhoneSheetButton(props: { label: string; act: string; disabled?: boolean }): Markup {
  return (
    <button type="button" class={props.disabled ? "text-dim" : "text-accent"} data-act={props.disabled ? undefined : props.act} disabled={props.disabled}>
      {props.label}
    </button>
  );
}

/// A labelled phone field: 44px, 17px text so iOS does not zoom (page 32). `keep` lets a redraw
/// keep what was typed while the field still belongs to the same bookmark.
export function PhoneField(
  props: {
    id: string;
    label: string;
    value?: string;
    placeholder?: string;
    multiline?: boolean;
    owner?: string;
    autofocus?: boolean;
    inputmode?: string;
  },
): Markup {
  const frame =
    "w-full rounded-control border border-border bg-canvas px-3 text-phone-body outline-none placeholder:text-dim focus:border-focus focus:ring-2 focus:ring-accent-soft";
  return (
    <label class="flex w-full flex-col gap-1">
      <span class="text-phone-caption font-medium text-muted">{props.label}</span>
      {props.multiline
        ? (
          <textarea id={props.id} rows="3" class={`${frame} py-2`} placeholder={props.placeholder} data-keep="true" data-for={props.owner}>
            {props.value ?? ""}
          </textarea>
        )
        : (
          <input
            id={props.id}
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            inputmode={props.inputmode}
            class={`${frame} h-11`}
            value={props.value ?? ""}
            placeholder={props.placeholder}
            data-keep="true"
            data-for={props.owner}
            autofocus={props.autofocus}
          />
        )}
    </label>
  );
}

/// A bookmark's tags in a sheet: removable chips and the add link (page 32).
export function PhoneTagsField(
  props: { label: string; tags: string[]; add: string; note?: string; remove: string; open: string; readOnly?: boolean },
): Markup {
  return (
    <div class="flex flex-col gap-1">
      <span class="text-phone-caption font-medium text-muted">{props.label}</span>
      <div class="flex flex-wrap items-center gap-1.5">
        {props.tags.map((tag) => (
          <span class="inline-flex h-8 items-center gap-1 rounded-chip bg-accent-soft pl-2 text-phone-caption text-accent-on-soft">
            {tagSegments(tag).map((segment, index) => (
              <>
                {index > 0 ? <span class="text-dim">/</span> : ""}
                <span>{segment}</span>
              </>
            ))}
            {props.readOnly ? <span class="w-1" /> : (
              <button type="button" class="flex size-8 items-center justify-center" data-act={props.remove} data-arg={tag} aria-label="×">
                <Icon name="close" size="size-3.5" />
              </button>
            )}
          </span>
        ))}
        {props.readOnly ? "" : (
          <button type="button" class="flex h-8 items-center gap-1 px-1 text-phone-caption text-accent" data-act={props.open}>
            <Icon name="plus" size="size-3.5" />
            {props.add}
          </button>
        )}
      </div>
      {props.note ? <span class="text-phone-caption text-muted">{props.note}</span> : ""}
    </div>
  );
}

/// The iOS action sheet for a destructive confirmation (page 32): what happens, the destructive
/// button, and cancel apart, the easiest to reach. Cancel takes the keyboard focus.
export function PhoneActionSheet(
  props: { title: string; lines: Child; confirm: string; cancel: string; dialogKey?: string },
): Markup {
  return (
    <div class="absolute inset-0 z-20 flex flex-col justify-end gap-2 bg-scrim px-2 pb-2" role="dialog" aria-modal="true" data-key={props.dialogKey}>
      <div class="flex flex-col overflow-hidden rounded-panel bg-canvas text-center">
        <div class="flex flex-col gap-1 px-4 py-3 text-phone-caption text-muted">
          <span class="font-semibold">{props.title}</span>
          {props.lines}
        </div>
        <button type="button" class="h-14 border-t border-border text-phone-title text-danger" data-act="confirm">{props.confirm}</button>
      </div>
      <button type="button" class="mb-[env(safe-area-inset-bottom)] h-14 rounded-panel bg-canvas text-phone-title font-semibold text-accent" data-act="dismiss" autofocus>
        {props.cancel}
      </button>
    </div>
  );
}

/// A centred iOS alert (page 43): an error that needs a decision, or one field to fill. The last
/// button is the default (bold) unless `safe` (an unasked dialog): cancel is bold and the alert takes
/// the focus itself, so a key typed as it opens presses nothing (D89).
export function PhoneAlert(
  props: { title: string; children: Child; cancel: string; confirm: string; safe?: boolean; dialogKey?: string },
): Markup {
  return (
    <div
      class="absolute inset-0 z-20 flex items-center justify-center bg-scrim outline-none"
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      tabindex={props.safe ? "-1" : undefined}
      autofocus={props.safe}
      data-key={props.dialogKey}
    >
      <div class="flex w-72 flex-col overflow-hidden rounded-panel bg-canvas text-center shadow-menu">
        <div class="flex flex-col gap-2 px-4 pb-4 pt-5">
          <span class="text-phone-body font-semibold">{props.title}</span>
          <div class="flex flex-col gap-2 text-phone-caption">{props.children}</div>
        </div>
        <div class="flex divide-x divide-border border-t border-border text-phone-body text-accent">
          <button type="button" class={`h-11 flex-1 ${props.safe ? "font-semibold" : ""}`} data-act="dismiss">
            {props.cancel}
          </button>
          <button type="button" class={`h-11 flex-1 ${props.safe ? "" : "font-semibold"}`} data-act="confirm">{props.confirm}</button>
        </div>
      </div>
    </div>
  );
}

/// An iOS inset group (page 33): a caption above white rounded rows on the grey screen.
export function PhoneInsetGroup(props: { title: string; children: Child }): Markup {
  return (
    <section class="flex flex-col gap-1.5 px-4">
      <span class="px-3 text-phone-caption text-muted">{props.title}</span>
      <div class="flex flex-col overflow-hidden rounded-panel bg-canvas">{props.children}</div>
    </section>
  );
}

/// One inset-group row: a label and its value, or an action (`act`) in the accent or danger tone.
export function PhoneItem(
  props: {
    label: string;
    value?: string;
    tone?: "default" | "accent" | "danger";
    act?: string;
    arg?: string;
    /// Opens in a new tab.
    href?: string;
    disabled?: boolean;
    more?: boolean;
    checked?: boolean;
  },
): Markup {
  const tone = props.disabled
    ? "text-dim"
    : props.tone === "accent"
    ? "text-accent"
    : props.tone === "danger"
    ? "text-danger"
    : "text-text";
  const inner = (
    <>
      <span class="min-w-0 truncate">{props.label}</span>
      <span class="flex shrink-0 items-center gap-1">
        {props.value === undefined ? "" : <span class="tabular-nums text-muted">{props.value}</span>}
        {props.more ? <span class="text-dim"><Icon name="chevronRight" size="size-4" /></span> : ""}
        {props.checked ? <span class="text-accent"><Icon name="check" size="size-5" /></span> : ""}
      </span>
    </>
  );
  const frame = `flex min-h-11 w-full items-center justify-between gap-3 border-b border-border px-3 text-left text-phone-body ${tone}`;
  if (props.href !== undefined) return <a class={`${frame} active:bg-hover`} href={props.href} target="_blank" rel="noopener noreferrer">{inner}</a>;
  if (props.act === undefined) return <div class={frame}>{inner}</div>;
  return (
    <button
      type="button"
      class={`${frame} active:bg-hover`}
      data-act={props.disabled ? undefined : props.act}
      data-arg={props.arg}
      aria-pressed={props.checked === undefined ? undefined : props.checked ? "true" : "false"}
      disabled={props.disabled}
    >
      {inner}
    </button>
  );
}

/// One health finding (page 33): its tags as chips and a note, or its label and the note; a chevron
/// drills in.
export function PhoneFindingRow(props: { tags: string[]; note: string | null; label: string; arg: string }): Markup {
  return (
    <div
      class="flex min-h-11 cursor-default items-center gap-2 border-b border-border bg-canvas py-2 pl-4 pr-3 active:bg-hover"
      data-act="finding"
      data-arg={props.arg}
    >
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {props.tags.map((tag) => <PhoneChip path={tag} />)}
        {props.tags.length === 0
          ? <span class="min-w-0 truncate text-phone-caption text-muted">{props.note ? `${props.label} · ${props.note}` : props.label}</span>
          : props.note
          ? <span class="text-phone-caption text-muted">{props.note}</span>
          : ""}
      </div>
      <span class="text-dim">
        <Icon name="chevronRight" size="size-4" />
      </span>
    </div>
  );
}
