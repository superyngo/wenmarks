// The desktop's main paths: token, edit, undo, delete, add, drag, keys, offline, rate limit, sign-out.
import { expect } from "bun:test";
import { browserTest, type Page } from "./harness.ts";

const nav = (to: string) => `[data-act=nav][data-arg=${to}]`;
const tag = (path: string) => `#side [data-act=tag][data-arg="${path}"]`;
const row = (id: number) => `[data-act=row][data-arg="${id}"]`;
const CONFIRM = "[role=dialog] [data-act=confirm]";
const keyword = (name: string) => `#keywords [data-act=keyword][data-arg="${name}"]`;
const chip = (name: string) => `#chips [data-act=chip_menu][data-arg="${name}"]`;
const ROOT = "#side [data-act=root]";
const CLEAR = "#query-clear";
const list = (on: boolean) => `[data-act=subtree][data-arg=${on ? "on" : "off"}]`;
/// Puts a picked keyword into another group through its chip's menu.
async function group(p: Page, name: string, to: string): Promise<void> {
  await p.click(chip(name));
  await p.click(`#menu [data-arg=${to}]`);
  await p.gone("#menu");
}
// The newest inbox bookmark, untagged.
const A = 1046;

browserTest("connects with a token; an empty one is refused", { token: false, engines: ["chrome", "webkit"] }, async (p) => {
  await p.click("[data-act=save_token]");
  await p.settle();
  expect(await p.has("#token")).toBe(true);
  expect(await p.calls("")).toEqual([]);
  await p.fill("#token", " secret ");
  await p.click("[data-act=save_token]");
  await p.ready();
  expect(await p.eval(() => localStorage.getItem("wenmarks.token"))).toBe("secret");
});

browserTest("an edit is saved by Enter, undone by its toast and redone by the keyboard", {}, async (p) => {
  const title = (want: string) =>
    p.until((id, w) => window.fakeRaindrop.items().find((i) => i._id === id).title === w, A, want);
  await p.ready();
  await p.click(nav("inbox"));
  await p.click(row(A));
  const old = await p.value("#edit-title");
  await p.fill("#edit-title", "edited");
  await p.press("Enter");
  await title("edited");
  await p.click("#toasts [data-act=undo]");
  await title(old);
  await p.until((s, w) => document.querySelector<HTMLElement>(s)?.innerText.includes(w), row(A), old);
  await p.eval(() => (document.activeElement as HTMLElement | null)?.blur());
  await p.press("z", "Meta", "Shift");
  await title("edited");
});

browserTest("a saved query names the tag a rename took away, until undo (D115)", { engines: ["chrome", "webkit"] }, async (p) => {
  const saved = '#saved [data-act=saved][data-arg="mine"]';
  const old = '#side [data-act=tag][data-arg="/工作"]';
  await p.ready();
  await p.click(keyword("rust"));
  await p.click(keyword("工作"));
  await group(p, "rust", "any");
  await group(p, "工作", "any");
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click("[role=dialog] [data-act=confirm]");
  await p.see(saved);
  await p.gone("[role=dialog]");
  await p.click(head("saved"));
  await p.click(CLEAR);
  expect(await p.text(saved)).not.toContain("找不到");
  await p.click(old);
  await p.eval((s) => {
    const el = document.querySelector(s) as Element;
    const { x, y } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x + 20, clientY: y + 8 }));
  }, old);
  await p.click("[data-act=menu][data-arg=rename]");
  await p.fill("#dialog-input", "上班");
  await p.click("[role=dialog] [data-act=confirm]");
  await p.gone("#dialog-input");
  await p.until((s) => document.querySelector<HTMLElement>(s)?.innerText.includes("找不到：工作"), saved);
  expect(await p.eval((s) => (document.querySelector(s) as HTMLElement).title, saved)).toBe("rust|工作\n找不到：工作");
  // Not the toast's: the one for saving the query may still show.
  await p.eval(() => (document.activeElement as HTMLElement | null)?.blur());
  await p.press("z", "Meta");
  await p.until((s) => !document.querySelector<HTMLElement>(s)?.innerText.includes("找不到"), saved);
  // Still opens as it was saved.
  await p.click(saved);
  await p.see(chip("rust"));
  expect(await p.filters()).toBe('|rust |工作 ""');
});

browserTest("a delete asks first and moves the bookmark to the trash", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(nav("inbox"));
  await p.click(row(A));
  await p.click("[data-act=delete_selected]");
  await p.click("[role=dialog] [data-act=dismiss]");
  await p.settle();
  expect(await p.writes()).toEqual([]);
  await p.click("[data-act=delete_selected]");
  await p.click(CONFIRM);
  await p.gone(row(A));
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).collectionId === -99, A);
});

browserTest("the add form keeps a refused link, then adds the bookmark", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click("[data-act=open_add]");
  await p.fill("#add-link", "javascript:alert(1)");
  await p.click(CONFIRM);
  await p.settle();
  expect(await p.value("#add-link")).toBe("javascript:alert(1)");
  expect(await p.writes()).toEqual([]);
  await p.fill("#add-link", "https://example.org/new");
  await p.fill("#add-title", "added");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.until(() => window.fakeRaindrop.items().some((i) => i.link === "https://example.org/new" && i.title === "added"));
  await p.click(nav("inbox"));
  await p.until(() => document.querySelector<HTMLElement>("#list")?.innerText.includes("added"));
});

browserTest("a tag dragged onto another moves under it", {}, async (p) => {
  await p.ready();
  await p.drag(tag("/工作"), tag("/開發"));
  await p.gone(tag("/工作"));
  await p.until(() => window.fakeRaindrop.items().filter((i) => i.tags.includes("/開發/工作/會議")).length === 4);
});

browserTest("a bookmark dragged onto a tag gets it", {}, async (p) => {
  await p.ready();
  await p.click(nav("inbox"));
  await p.drag(row(A), tag("/閱讀"));
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.includes("/閱讀"), A);
  await p.gone(row(A));
});

browserTest("the keyboard walks the tree and the list, tags a bookmark and reaches the search", {}, async (p) => {
  await p.ready();
  await p.click(tag("/工作"));
  await p.press("ArrowDown");
  await p.press("ArrowDown");
  await p.until(() => document.querySelector<HTMLElement>("#head")?.innerText.includes("生活"));
  await p.click(nav("inbox"));
  await p.click(row(A));
  await p.press("ArrowDown");
  await p.until((s) => document.querySelector<HTMLInputElement>("#edit-title")?.value === s, (await p.stored(A - 1)).title);
  await p.press("t");
  await p.see("#picker-input");
  await p.type("閱讀");
  await p.press("Enter");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.length === 1, A - 1);
  await p.press("/");
  await p.until(() => document.activeElement?.id === "query");
});

browserTest("offline shows the cache read-only, and online edits again", {}, async (p) => {
  await p.ready();
  await p.offline(true);
  await p.gone("[draggable=true]");
  await p.see(tag("/閱讀"));
  await p.offline(false);
  await p.see("[draggable=true]");
});

browserTest("a 429 waits for its reset, then goes on", {
  engines: ["chrome", "webkit"],
  rule: () => (sessionStorage.getItem("cut") ? undefined : (sessionStorage.setItem("cut", "1"), { retryIn: 60 })),
}, async (p) => {
  await p.until(() => sessionStorage.getItem("cut"));
  await p.idle();
  await p.advance(30_000);
  await p.settle();
  expect(await p.calls("")).toEqual([]);
  await p.advance(32_000);
  await p.ready();
});

browserTest("sign-out clears the token and the cache", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(nav("settings"));
  await p.click("[data-act=ask_sign_out]");
  await p.click(CONFIRM);
  await p.see("#token");
  expect(await p.eval(() => localStorage.getItem("wenmarks.token"))).toBeNull();
  await p.idle();
  await p.load();
  await p.see("#token");
  expect(await p.text()).not.toContain("閱讀");
});

/// Saves the keyword `rust` as `mine` and opens every section, so the side panel has all four.
async function saveMine(p: Page): Promise<void> {
  await p.ready();
  await p.click(keyword("rust"));
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.see(MINE);
  await p.gone("[role=dialog]");
  await p.click(CLEAR);
  await p.click(head("saved"));
  await p.click(head("facet"));
  await p.idle();
}
const MINE = '#saved [data-act=saved][data-arg="mine"]';
const head = (name: string) => `[data-act=toggle_section][data-arg=${name}]`;

/// The heights of the sections as drawn, 0 for one that is not there; whether they end where the
/// panel ends; and which are open.
const sections = (p: Page) =>
  p.eval(() => {
    const all = ["tags", "keywords", "saved", "facet"].map((n) => document.getElementById(`${n}-section`) as HTMLElement);
    const panel = document.getElementById("sidebar") as HTMLElement;
    const end = Math.max(...all.map((e) => e.getBoundingClientRect().bottom));
    return {
      heights: all.map((e) => e.getBoundingClientRect().height),
      full: Math.abs(end - panel.getBoundingClientRect().bottom) <= 1 && panel.scrollHeight <= panel.clientHeight,
      open: all.map((e) => e.querySelector("[aria-expanded]")?.getAttribute("aria-expanded") === "true"),
    };
  });

browserTest("the side panel's sections fold, fill the panel and come back as they were (D121, D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  // A device that kept nothing.
  expect((await sections(p)).open).toEqual([true, true, false, false]);
  await saveMine(p);
  const folded = async (...open: boolean[]) => {
    await p.until((w) => JSON.stringify([...document.querySelectorAll("#sidebar [aria-expanded]")].map((e) => e.getAttribute("aria-expanded") === "true")) === w, JSON.stringify(open));
    return sections(p);
  };
  const first = await folded(true, true, true, true);
  expect(first.full).toBe(true);
  // The tags and the keywords share what the others leave.
  expect(first.heights[0]).toBeCloseTo(first.heights[1], 0);
  await p.click(head("saved"));
  const three = await folded(true, true, false, true);
  expect(three.full).toBe(true);
  expect(three.heights[2]).toBe(29);
  expect(three.heights[0]).toBeCloseTo(three.heights[1], 0);
  await p.click(head("tags"));
  const two = await folded(false, true, false, true);
  expect(two.full).toBe(true);
  expect(two.heights[1]).toBeCloseTo(three.heights[0] + three.heights[1] - 29, 0);
  await p.click(head("keywords"));
  const last = await folded(false, false, false, true);
  expect(last.full).toBe(true);
  expect(last.heights.slice(0, 3)).toEqual([29, 29, 29]);
  await p.click(head("facet"));
  const none = await folded(false, false, false, false);
  expect(none.heights).toEqual([29, 29, 29, 29]);
  expect(none.full).toBe(false);
  await p.load();
  await p.see(head("tags"));
  expect((await folded(false, false, false, false)).heights).toEqual([29, 29, 29, 29]);
  await p.click(head("saved"));
  expect((await folded(false, false, true, false)).full).toBe(true);
  // A folded tree takes no keys.
  await p.click(head("tags"));
  await folded(true, false, true, false);
  await p.click(tag("/工作"));
  await p.click(head("tags"));
  await folded(false, false, true, false);
  await p.press("ArrowDown");
  await p.settle();
  expect(await p.text("#head")).toContain("工作");
});

browserTest("a kept layout goes on as it was, with the keywords open (D134)", {}, async (p) => {
  await p.ready();
  await p.eval(() => localStorage.setItem("wenmarks.layout", JSON.stringify({ sections: { tags: { open: true, height: null }, saved: { open: false, height: null }, facet: { open: true, height: 150 } }, nav: 124 })));
  await p.load();
  await p.ready();
  const now = await sections(p);
  expect(now.open).toEqual([true, true, false, true]);
  expect(now.heights[3]).toBe(150);
  expect((await destinations(p)).height).toBe(104);
});

/// Drags the divider over a section by `by` px.
const pull = (p: Page, name: string, by: number) =>
  p.eval((n, dy) => {
    const el = document.querySelector(`[data-divider=${n}]`) as HTMLElement;
    el.setPointerCapture = () => {};
    const y = el.getBoundingClientRect().top;
    const send = (type: string, clientY: number) => void el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientY }));
    send("pointerdown", y);
    send("pointermove", y + dy);
    send("lostpointercapture", y + dy);
  }, name, by);

browserTest("the divider between two open sections moves height, and a double-click puts it back (D121, D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const near = (got: number[], want: number[]) => got.forEach((h, i) => expect(Math.abs(h - want[i])).toBeLessThanOrEqual(1));
  const first = (await sections(p)).heights;
  await pull(p, "keywords", 60);
  const taller = await sections(p);
  near(taller.heights, [first[0] + 60, first[1] - 60, first[2], first[3]]);
  expect(taller.full).toBe(true);
  // Between two others the tags stay.
  await pull(p, "saved", -20);
  near((await sections(p)).heights, [first[0] + 60, first[1] - 80, first[2] + 20, first[3]]);
  await p.load();
  await p.see(MINE);
  near((await sections(p)).heights, [first[0] + 60, first[1] - 80, first[2] + 20, first[3]]);
  // Never past three rows of the tags.
  await pull(p, "keywords", -2_000);
  const least = await sections(p);
  expect(least.heights[0]).toBe(125);
  expect(least.full).toBe(true);
  const again = (name: string) => p.eval((n) => void document.querySelector(`[data-divider=${n}]`)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })), name);
  await again("saved");
  await again("facet");
  near((await sections(p)).heights, first);
  // No divider beside a folded section; the one under the destinations stays (D132).
  await p.click(head("saved"));
  await p.until(() => ["saved", "facet"].every((n) => document.querySelector<HTMLElement>(`[data-divider=${n}]`)?.hidden));
});

/// The destinations at the top of the panel: their height, whether the shown one is in sight whole,
/// how far the panel around them is scrolled, and the height of the tags.
const destinations = (p: Page) =>
  p.eval(() => {
    const nav = document.getElementById("nav") as HTMLElement;
    const box = nav.getBoundingClientRect();
    const row = nav.querySelector(".bg-selected")?.getBoundingClientRect();
    return {
      height: nav.offsetHeight,
      rows: Math.min(...[...nav.children].map((e) => (e as HTMLElement).offsetHeight)),
      seen: row !== undefined && row.top >= box.top && row.bottom <= box.bottom,
      panel: (document.getElementById("sidebar") as HTMLElement).scrollTop,
      tags: ["tags", "keywords"].reduce((n, s) => n + (document.getElementById(`${s}-section`) as HTMLElement).getBoundingClientRect().height, 0),
    };
  });

browserTest("the divider under the destinations moves height to the sections, and a double-click puts it back (D132)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const first = await destinations(p);
  expect(first.height).toBe(104);
  await pull(p, "tags", -14);
  expect(await destinations(p)).toMatchObject({ height: 90, rows: 28, tags: first.tags + 14 });
  expect((await sections(p)).full).toBe(true);
  // Two rows and a half at least, all three at most.
  await pull(p, "tags", -2_000);
  expect(await destinations(p)).toMatchObject({ height: 82, rows: 28, tags: first.tags + 22 });
  await p.load();
  await p.see(MINE);
  expect((await destinations(p)).height).toBe(82);
  await pull(p, "tags", 2_000);
  expect(await destinations(p)).toEqual(first);
  await pull(p, "tags", -10);
  expect((await destinations(p)).height).toBe(94);
  await p.eval(() => void document.querySelector("[data-divider=tags]")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(await destinations(p)).toEqual(first);
});

browserTest("the shown destination stays in sight in a small block (D132)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const shown = (to: string) => p.until((s) => document.querySelector(s)?.classList.contains("bg-selected"), nav(to));
  await p.click(nav("settings"));
  await shown("settings");
  await pull(p, "tags", -2_000);
  expect(await destinations(p)).toMatchObject({ height: 82, seen: true });
  await p.eval((s) => (document.querySelector(s) as HTMLElement).click(), nav("inbox"));
  await shown("inbox");
  expect((await destinations(p)).seen).toBe(true);
  // A scroll by hand holds while the destination is the same.
  await p.eval(() => void ((document.getElementById("nav") as HTMLElement).scrollTop = 22));
  await p.click(row(A));
  await p.settle();
  expect(await p.eval(() => document.getElementById("nav")?.scrollTop)).toBe(22);
  // With a tag shown there is none.
  await p.click(tag("/工作"));
  await p.until(() => document.querySelector("#nav .bg-selected") === null);
});

browserTest("the divider under the destinations goes with folded tags, and works in a short window (D132)", {}, async (p) => {
  await saveMine(p);
  const hidden = () => document.querySelector<HTMLElement>("[data-divider=tags]")?.hidden === true;
  expect(await p.eval(hidden)).toBe(false);
  await p.click(head("tags"));
  await p.until(hidden);
  await p.click(head("tags"));
  await p.until(() => document.querySelector<HTMLElement>("[data-divider=tags]")?.hidden === false);
  // The window alone does not make the block smaller; the panel scrolls.
  await p.resize(960, 420);
  await p.until(() => innerHeight === 420);
  await p.settle();
  expect(await p.eval(() => { const e = document.getElementById("sidebar") as HTMLElement; return e.scrollHeight > e.clientHeight; })).toBe(true);
  expect((await destinations(p)).height).toBe(104);
  await pull(p, "tags", -14);
  expect((await destinations(p)).height).toBe(90);
  await pull(p, "tags", 4);
  expect((await destinations(p)).height).toBe(94);
  // Another destination scrolls the block, not the panel around it.
  await pull(p, "tags", -2_000);
  const down = await p.eval(() => {
    const panel = document.getElementById("sidebar") as HTMLElement;
    (document.getElementById("nav") as HTMLElement).scrollTop = 22;
    panel.scrollTop = panel.scrollHeight;
    return panel.scrollTop;
  });
  expect(down).toBeGreaterThan(0);
  await p.eval((s) => (document.querySelector(s) as HTMLElement).click(), nav("inbox"));
  await p.until((s) => document.querySelector(s)?.classList.contains("bg-selected"), nav("inbox"));
  expect(await p.eval(() => ["nav", "sidebar"].map((id) => document.getElementById(id)?.scrollTop))).toEqual([0, down]);
});

/// A click of its own: two `p.click`s in a row are a double-click in WebKit.
const tap = (p: Page, s: string) =>
  p.eval((s) => void document.querySelector(s)?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })), s);

/// A key without a focused element: WebKit's `press` sends none then, and Chrome's has no F10.
const key = (p: Page, k: string, shift?: "Shift") =>
  p.eval((k, s) => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey: s, bubbles: true, cancelable: true })), k, shift !== undefined);
/// Where the side keys are: the row with the focus ring, or the focused saved query.
const cursor = (p: Page) =>
  p.eval(() => {
    const at = document.activeElement as HTMLElement | null;
    if (at?.dataset.act === "saved") return `saved ${at.dataset.arg}`;
    const rows = [...document.querySelectorAll<HTMLElement>("#sidebar .ring-focus")];
    return rows.map((r) => `${r.dataset.act} ${r.dataset.arg ?? ""}`.trim()).join();
  });

browserTest("the side cursor runs through the open sections and passes over the folded ones (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const walk = async (k: string) => {
    await key(p, k);
    return cursor(p);
  };
  await p.click(ROOT);
  expect(await cursor(p)).toBe("root");
  expect(await walk("ArrowUp")).toBe("root");
  expect(await walk("ArrowDown")).toBe("tag /工作");
  await p.click(tag("/閱讀"));
  expect(await walk("ArrowDown")).toBe("toggle_level 1");
  expect(await p.text("#head")).toContain("閱讀");
  expect(await walk("ArrowUp")).toBe("tag /閱讀");
  await key(p, "ArrowDown");
  const rows = await p.eval(() => document.querySelectorAll("#keywords > *").length);
  for (let i = 1; i < rows; i++) await key(p, "ArrowDown");
  const last = await cursor(p);
  expect(last).toMatch(/^keyword /);
  // The cursor only marks: nothing is picked.
  expect(await p.filters()).toBe('""');
  expect(await walk("ArrowDown")).toBe("saved mine");
  expect(await walk("ArrowDown")).toBe("saved mine");
  expect(await walk("ArrowUp")).toBe(last);
  await key(p, "ArrowDown");
  // Past the folded keywords, both ways.
  await p.click(head("keywords"));
  // The first click clears the place, the second selects it again.
  await tap(p, tag("/閱讀"));
  await tap(p, tag("/閱讀"));
  expect(await walk("ArrowDown")).toBe("saved mine");
  expect(await walk("ArrowUp")).toBe("tag /閱讀");
  // With the tree folded, ↑ stops at the first keyword.
  await p.click(head("keywords"));
  await p.click(head("tags"));
  await p.click(keyword("開發"));
  for (let i = 0; i < 4; i++) await key(p, "ArrowUp");
  expect(await cursor(p)).toBe("toggle_level 1");
  await p.click(head("saved"));
  await p.click(head("tags"));
  // Nothing below: the cursor stays on the last keyword.
  for (let i = 0; i < rows + 2; i++) await key(p, "ArrowDown");
  expect(await cursor(p)).toBe(last);
});

const level = (n: number) => `#keywords [data-act=toggle_level][data-arg="${n}"]`;
/// The row the keys are on in the keyword list.
const onRow = (p: Page, selector: string) =>
  p.until((s) => {
    const rows = document.querySelectorAll("#sidebar .ring-focus");
    return rows.length === 1 && rows[0] === document.querySelector(s);
  }, selector);
/// The names of a level's keywords, in the order shown; none when it is folded.
const under = (p: Page, n: number) =>
  p.eval((s) => {
    const names: string[] = [];
    let e = document.querySelector(s)?.nextElementSibling as HTMLElement | null | undefined;
    for (; e?.dataset.act === "keyword"; e = e.nextElementSibling as HTMLElement | null) names.push(e.dataset.arg ?? "");
    return names;
  }, level(n));

const foldAll = (what: "tags" | "keywords") => `#sidebar [data-act=fold_all][data-arg=${what}]`;
/// Waits until the button beside a heading says what its click does, in its name and its tooltip.
const says = (p: Page, what: "tags" | "keywords", want: "全部收合" | "全部展開") =>
  p.until((s, w) => {
    const b = document.querySelector(s);
    return b?.getAttribute("aria-label") === w && b.getAttribute("title") === w;
  }, foldAll(what), want);
const tagRows = (p: Page) => p.eval(() => document.querySelectorAll("#side [data-act=tag]").length);

browserTest("one button folds the Tag tree to its root or opens every branch (D144)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.see(tag("/開發"));
  const icon = () => p.eval((s) => document.querySelector(s)?.innerHTML, foldAll("tags"));
  // The tree starts with only the root open: that is a branch too.
  await says(p, "tags", "全部收合");
  const foldIcon = await icon();
  await p.click(foldAll("tags"));
  await says(p, "tags", "全部展開");
  expect(await tagRows(p)).toBe(0);
  expect(await p.has(ROOT)).toBe(true);
  expect(await icon()).not.toBe(foldIcon);
  await p.click(foldAll("tags"));
  await says(p, "tags", "全部收合");
  await p.see(tag("/閱讀/待讀/論文"));
  expect(await tagRows(p)).toBe(16);
  // The shown tag folds away: the place and the list stay.
  await p.click(tag("/開發/rust"));
  await p.see("#list [data-act=row]");
  const list = await p.text("#list");
  const head = await p.text("#head");
  await p.click(foldAll("tags"));
  await says(p, "tags", "全部展開");
  expect(await tagRows(p)).toBe(0);
  expect([await p.text("#list"), await p.text("#head")]).toEqual([list, head]);
  // The root opened by hand shows its tags folded; from this mixed state one click folds all.
  await p.click(`${ROOT} [data-act=toggle]`);
  await p.see(tag("/開發"));
  expect(await tagRows(p)).toBe(5);
  await p.click(`${tag("/開發")} [data-act=toggle]`);
  await p.see(tag("/開發/rust"));
  expect(await p.has(tag("/開發/rust/wasm"))).toBe(false);
  await says(p, "tags", "全部收合");
  await p.click(foldAll("tags"));
  await p.gone(tag("/開發"));
  // No button while the section is folded; after a reload the tree starts at its first level.
  await p.click("#sidebar [data-act=toggle_section][data-arg=tags]");
  await p.gone(foldAll("tags"));
  await p.click("#sidebar [data-act=toggle_section][data-arg=tags]");
  await says(p, "tags", "全部展開");
  await p.load();
  await p.ready();
  await says(p, "tags", "全部收合");
  expect(await tagRows(p)).toBe(5);
});

browserTest("with a filter on, the button acts on the whole Tag tree (D144)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(keyword("食譜"));
  await p.see(chip("食譜"));
  await p.click(foldAll("tags"));
  await p.gone(tag("/生活"));
  await p.click(foldAll("tags"));
  await p.see(tag("/生活/食譜"));
  expect(await p.has(tag("/開發"))).toBe(false);
  expect(await p.filters()).toBe('食譜 ""');
  await p.click(CLEAR);
  await p.see(tag("/閱讀/待讀/論文"));
  expect(await tagRows(p)).toBe(16);
});

browserTest("one button folds or opens every level of the keywords, kept after a reload (D144)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.see(level(1));
  const names = () => p.eval(() => document.querySelectorAll("#keywords [data-act=keyword]").length);
  const all = await names();
  await says(p, "keywords", "全部收合");
  // From a mixed state it folds the rest.
  await p.click(level(1));
  await says(p, "keywords", "全部收合");
  await p.click(level(1));
  // A picked keyword gives its heading the cursor, and stays picked.
  await p.click(keyword("rust"));
  await p.click(foldAll("keywords"));
  await says(p, "keywords", "全部展開");
  await onRow(p, level(2));
  expect(await names()).toBe(0);
  expect(await p.filters()).toBe('rust ""');
  await p.load();
  await p.ready();
  await says(p, "keywords", "全部展開");
  expect(await names()).toBe(0);
  await p.click(foldAll("keywords"));
  await says(p, "keywords", "全部收合");
  expect(await names()).toBe(all);
});

browserTest("the heading of the filtered Tag tree fits beside its buttons in the narrowest panel (D144)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.eval(() => localStorage.setItem("wenmarks.layout", JSON.stringify({ side: { open: true, width: 180 } })));
  await p.load();
  await p.ready();
  await p.click(keyword("rust"));
  await p.until(() => document.getElementById("tags-head")?.textContent?.includes("已篩選"));
  const [panel, shown, needed] = await p.eval(() => {
    const label = document.querySelector("#tags-head .truncate") as HTMLElement;
    return [document.getElementById("sidebar")?.offsetWidth, label.clientWidth, label.scrollWidth];
  });
  expect(panel).toBe(180);
  expect(shown).toBe(needed);
});

browserTest("the heading of level 1 says only its number (D145)", {}, async (p) => {
  await p.ready();
  await p.see(level(1));
  expect((await p.text(level(1))).trim()).toBe("第 1 層");
});

browserTest("a level of the keyword list folds with a click and stays folded after a reload and in a query (D133)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.see(level(1));
  const [first, second] = [await under(p, 1), await under(p, 2)];
  expect(first.length).toBeGreaterThan(1);
  expect(second.length).toBeGreaterThan(1);
  await p.click(level(1));
  await p.gone(keyword(first[0]));
  await onRow(p, level(1));
  expect([await under(p, 1), await under(p, 2)]).toEqual([[], second]);
  await p.load();
  await p.ready();
  await p.see(level(1));
  expect([await under(p, 1), await under(p, 2)]).toEqual([[], second]);
  await p.click(keyword(second[0]));
  await p.see(chip(second[0]));
  expect(await under(p, 1)).toEqual([]);
  await p.click(CLEAR);
  await p.click(level(1));
  await p.see(keyword(first[0]));
  expect(await under(p, 1)).toEqual(first);
});

browserTest("the keys fold, open and pass over the levels of the keyword list (D133)", { engines: ["chrome", "webkit"] }, async (p) => {
  // WebKit's `press` sends no key while nothing has the focus, and Chrome's has no F10.
  const press = (key: string, shift?: "Shift") =>
    p.eval((k, s) => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey: s, bubbles: true, cancelable: true })), key, shift !== undefined);
  const hint = (want: string, not: string) =>
    p.until((w, n) => {
      const t = document.getElementById("hints")?.textContent ?? "";
      return t.includes(w) && !t.includes(n);
    }, want, not);
  await p.ready();
  await p.see(level(1));
  const [first, second] = [await under(p, 1), await under(p, 2)];
  await p.click(ROOT);
  await press("ArrowLeft");
  await press("ArrowDown");
  await onRow(p, level(1));
  await hint("開闔", "排除");
  await press("ArrowDown");
  await onRow(p, keyword(first[0]));
  await hint("排除", "開闔");
  await press("ArrowDown");
  await onRow(p, keyword(first[1]));
  // ← goes to the heading, then folds it; again it does nothing.
  await press("ArrowLeft");
  await onRow(p, level(1));
  expect(await under(p, 1)).toEqual(first);
  await press("ArrowLeft");
  await p.gone(keyword(first[0]));
  await onRow(p, level(1));
  await press("ArrowLeft");
  await p.settle();
  await onRow(p, level(1));
  // ↑ and ↓ pass over the folded keywords.
  await press("ArrowDown");
  await onRow(p, level(2));
  await press("ArrowDown");
  await onRow(p, keyword(second[0]));
  await press("ArrowUp");
  await press("ArrowUp");
  await onRow(p, level(1));
  // → opens it, then goes to the list.
  await press("ArrowRight");
  await p.see(keyword(first[0]));
  await onRow(p, level(1));
  await press("ArrowRight");
  await p.until(() => document.querySelector("#sidebar .ring-focus") === null);
  await press("ArrowLeft");
  await onRow(p, level(1));
  // Enter and ⇧Enter fold and open it and leave the query alone.
  await press("Enter");
  await p.gone(keyword(first[0]));
  await press("Enter", "Shift");
  await p.see(keyword(first[0]));
  expect(await p.filters()).toBe('""');
  // Folding the level the cursor is in leaves no hidden keyword for the keys.
  await press("ArrowDown");
  await onRow(p, keyword(first[0]));
  await p.click(level(1));
  await onRow(p, level(1));
  await press("F10", "Shift");
  await p.settle();
  expect(await p.has("[data-act=menu]")).toBe(false);
});

browserTest("a keyword picked in the phone layout gives its heading the cursor when its level is folded (D133)", {}, async (p) => {
  await p.ready();
  await p.see(level(1));
  const name = (await under(p, 1))[0];
  await p.click(level(1));
  await p.gone(keyword(name));
  await p.resize(400, 800);
  await p.gone("#side");
  await p.click("[data-act=keyword_sheet]");
  await p.click(`[data-act=keyword][data-arg="${name}"]`);
  await p.see(`#chips [data-chip="${name}"]`);
  await p.resize(1440, 900);
  await p.see(level(1));
  // The phone had selected root; the first click clears it.
  await p.click(ROOT);
  await p.click(ROOT);
  await p.press("ArrowLeft");
  await p.press("ArrowDown");
  await onRow(p, level(1));
  expect(await p.has(keyword(name))).toBe(false);
  await p.press("Enter");
  await p.see(keyword(name));
  expect(await p.filters()).toBe(`${name} ""`);
});

browserTest("the tag tree keeps its height in a zoomed window, and the whole left panel can be reached (D118)", {}, async (p) => {
  await saveMine(p);
  await p.eval(() => {
    const facet = document.getElementById("facet") as HTMLElement;
    const saved = document.getElementById("saved") as HTMLElement;
    const row = facet.querySelector("[data-act=collection]") as Element;
    for (let i = 0; i < 15; i++) facet.append(row.cloneNode(true));
    saved.append(...[...facet.children].slice(0, 6).map((e) => e.cloneNode(true)));
    dispatchEvent(new Event("resize"));
  });
  await p.settle();
  // A 1440×900 window at 100, 125, 150 and 175 %.
  for (const [width, height] of [[1440, 900], [1152, 720], [960, 600], [823, 514]]) {
    await p.resize(width, height);
    await p.until((w) => innerWidth === w, width);
    const seen = await p.eval(() => {
      const panel = (document.getElementById("sidebar") as HTMLElement).getBoundingClientRect();
      const reached = ["side", "keywords", "saved", "facet"].map((id) => {
        const last = document.getElementById(id)?.lastElementChild as Element;
        last.scrollIntoView({ block: "nearest" });
        const r = last.getBoundingClientRect();
        return r.height > 0 && r.top >= panel.top && r.bottom <= panel.bottom + 1 &&
          last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      const height = (id: string) => (document.getElementById(id) as HTMLElement).offsetHeight;
      const row = Math.min(...[...document.querySelectorAll<HTMLElement>("#side [data-act=tag]")].map((e) => e.offsetHeight));
      return { row, tree: Math.min(height("side"), height("keywords")), lists: Math.min(height("saved"), height("facet")), reached };
    });
    expect(seen.row).toBe(28);
    // Three rows each, under the heading.
    expect(seen.tree).toBeGreaterThanOrEqual(90);
    expect(seen.lists).toBeGreaterThanOrEqual(90);
    expect(seen.reached).toEqual([true, true, true, true]);
  }
});

browserTest("the panel buttons sit in the top bar and open and close their panel, as the keys do (D119)", {}, async (p) => {
  const open = (id: string, want: boolean) =>
    p.until((i, w) => {
      const button = document.querySelector(`header [data-act=toggle_${i === "sidebar" ? "side" : "detail"}]`);
      return document.getElementById(i)?.hidden === !w && button?.ariaExpanded === String(w);
    }, id, want);
  const visible = (act: string) => p.eval((a) => document.querySelector<HTMLElement>(`[data-act=${a}]`)?.offsetWidth !== 0, act);
  await p.ready();
  expect(await p.has("main [data-act^=toggle_]")).toBe(false);
  await open("sidebar", true);
  await open("detail", true);
  // Also in the narrowest window that has the desktop page, with a long status.
  await p.eval(() => ((document.querySelector("#status span") as HTMLElement).append(" 很長的狀態".repeat(8))));
  for (const width of [1440, 701]) {
    await p.resize(width, 600);
    await p.until((w) => innerWidth === w, width);
    expect(await p.eval(() => (document.querySelector("header") as HTMLElement).scrollWidth <= innerWidth)).toBe(true);
    expect(await p.eval(() => (document.querySelector("#add-button button") as HTMLElement).offsetHeight)).toBeLessThan(40);
    for (const [act, id] of [["toggle_side", "sidebar"], ["toggle_detail", "detail"]]) {
      await p.click(`[data-act=${act}]`);
      await open(id, false);
      await p.click(`[data-act=${act}]`);
      await open(id, true);
    }
  }
  // `press` sends no `code`, which these keys go by.
  const keyB = (altKey: boolean) =>
    p.eval((alt) => void document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyB", metaKey: true, altKey: alt, bubbles: true })), altKey);
  await keyB(false);
  await open("sidebar", false);
  await keyB(true);
  await open("detail", false);
  await p.click("[data-act=toggle_side]");
  await open("sidebar", true);
  // Health has no detail panel.
  await p.click(nav("health"));
  await p.until(() => document.getElementById("detail") === null);
  expect(await visible("toggle_side")).toBe(true);
  expect(await visible("toggle_detail")).toBe(false);
  await p.click("[data-act=toggle_side]");
  await open("sidebar", false);
});

browserTest("the token page has no panel buttons (D119)", { token: false }, async (p) => {
  await p.see("#token");
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("[data-act^=toggle_]")].map((b) => b.offsetWidth))).toEqual([0, 0]);
});

/// What the list shows: folder rows with their count, then how many bookmarks.
const listed = (p: Page) =>
  p.eval(() => [
    ...[...document.querySelectorAll<HTMLElement>("#list [data-act=folder]")].map((f) => f.innerText.replace(/\s+/g, " ").trim()),
    document.querySelectorAll("#list [data-act=row]").length,
  ].join(", "));
const counts = (p: Page, ...rows: string[]) =>
  p.eval((r) => r.map((s) => (document.querySelector<HTMLElement>(s)?.innerText ?? "gone").trim().split(/\s+/).at(-1)), rows);
/// The path in the header, without the count.
const path = (p: Page) => p.eval(() => [...document.querySelectorAll<HTMLElement>("#head .text-title")].map((e) => e.innerText).join("/"));

// The fake account: 40 bookmarks with tags, 4 per tag set, and 6 without.
browserTest("root shows the top level, then everything; a place has breadcrumbs that lead back (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("[data-act=nav]")].map((e) => e.dataset.arg))).toEqual(["inbox", "health", "settings"]);
  await p.click(ROOT);
  expect(await listed(p)).toBe("工作 4, 工具 4, 生活 4, 開發 24, 閱讀 12, 0");
  expect(await path(p)).toBe("");
  expect(await p.text("#head")).not.toContain("個書籤");
  expect(await counts(p, ROOT)).toEqual(["46"]);
  await p.click(list(true));
  await p.shows("#head", "46 個書籤");
  // Untagged ones too, and tags in full.
  await p.see(row(A));
  // The switch is kept on this device; the place is not.
  await p.click(tag("/開發"));
  await p.load();
  await p.ready();
  await p.shows("#head", "46 個書籤");
  expect(await p.has(list(true))).toBe(false);
  await p.click(ROOT);
  await p.shows("#head", "46 個書籤");
  await p.click(list(false));
  await p.eval((s) => document.querySelector(s)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })), '#list [data-act=folder][data-arg="/開發"]');
  await p.shows("#head", "開發");
  expect(await path(p)).toBe("root/開發");
  await p.click("#head [data-act=crumb]");
  await p.until(() => document.querySelector("#head [data-act=crumb]") === null);
  expect(await listed(p)).toBe("工作 4, 工具 4, 生活 4, 開發 24, 閱讀 12, 0");
  // The root folds like a tag, and opens for a place picked elsewhere.
  await p.click(`${ROOT} [data-act=toggle]`);
  await p.gone(tag("/開發"));
  expect(await path(p)).toBe("");
  await p.click(list(true));
  await p.click(`${row(1040)} [data-act=chip]`);
  await p.see(tag("/開發/rust"));
  expect(await path(p)).toBe("root/開發/rust");
  await p.click(ROOT);
  await p.until(() => document.querySelector("#head [data-act=crumb]") === null);
});

browserTest("place, keywords and text stack, each clears alone, and the switch does not move by itself (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(ROOT);
  await p.click(keyword("rust"));
  await p.see(chip("rust"));
  expect(await p.filters()).toBe('rust ""');
  expect(await listed(p)).toBe("開發 16, 閱讀 4, 0");
  expect(await counts(p, ROOT, tag("/開發"), tag("/工作"))).toEqual(["16", "16", "gone"]);
  await p.shows("#context", "含子 tag 共 16 個書籤");
  // The place stacks on it; its keyword counts are within it, the tree's are not.
  await p.click(tag("/閱讀"));
  await p.shows("#context", "含子 tag 共 4 個書籤");
  expect(await listed(p)).toBe("書 4, 0");
  expect(await counts(p, ROOT, tag("/開發"), keyword("rust"), keyword("wasm"))).toEqual(["16", "16", "4", "0"]);
  // A place the filters leave nothing stays with 0.
  await p.click(ROOT);
  await p.click(keyword("rust"));
  await p.click(tag("/工作"));
  await p.click(keyword("rust"));
  await p.shows("#list", "工作 裡沒有書籤符合");
  expect(await counts(p, tag("/工作"))).toEqual(["0"]);
  await p.click("#list [data-act=clear_filters]");
  expect(await path(p)).toBe("root/工作");
  expect(await p.filters()).toBe('""');
  // Text, on the title here.
  await p.click(tag("/開發"));
  await p.fill("#query", "範例書籤 1");
  await p.shows("#context", "個書籤");
  await p.click("[data-act=exact][data-arg=on]");
  const exact = await p.text("#context");
  await p.click("[data-act=subtree][data-arg=on]");
  await p.until(() => document.querySelector("#context")?.textContent === "");
  await p.click(keyword("wasm"));
  await p.see(chip("wasm"));
  expect(await p.filters()).toBe('wasm "範例書籤 1"');
  const titles = await p.eval(() => [...document.querySelectorAll<HTMLElement>("#list [data-act=row]")].map((r) => r.innerText.split("\n")[0]));
  expect(titles).toEqual(["範例書籤 11", "範例書籤 10", "範例書籤 1"]);
  expect(exact).toContain("含子 tag 共");
  // Both switches are kept.
  await p.load();
  await p.ready();
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("[aria-pressed=true]")].map((e) => e.innerText))).toEqual(["精確"]);
  await p.click(ROOT);
  expect(await p.eval((s) => document.querySelector(s)?.getAttribute("aria-pressed"), list(true))).toBe("true");
  expect(await p.filters()).toBe('""');
});

browserTest("a keyword is in one of three groups, picked in the list and changed on its chip (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(ROOT);
  await p.click(list(true));
  const total = async (n: number) => {
    await p.shows("#head", `${n} 個書籤`);
  };
  await p.click(keyword("wasm"));
  await total(8);
  await p.click(keyword("async"));
  await total(0);
  await group(p, "wasm", "any");
  await group(p, "async", "any");
  await total(12);
  await p.click(keyword("rust"));
  await total(12);
  expect(await p.filters()).toBe('|wasm |async rust ""');
  await p.click(keyword("rust"), ["Shift"]);
  await total(0);
  expect(await p.filters()).toBe('|wasm |async -rust ""');
  // The menu marks the group; the same one again changes nothing.
  await p.click(chip("wasm"));
  expect(await p.eval(() => [...document.querySelectorAll("#menu [aria-checked=true]")].map((e) => (e as HTMLElement).dataset.arg))).toEqual(["any"]);
  await p.click("#menu [data-arg=any]");
  expect(await p.filters()).toBe('|wasm |async -rust ""');
  // A click in the list takes it out, whatever its group.
  await p.click(keyword("rust"));
  await total(12);
  await p.click(keyword("async"));
  await total(8);
  expect(await p.filters()).toBe('|wasm ""');
  await p.click('#chips [data-act=chip_drop][data-arg="wasm"]');
  await total(46);
  // × takes one out, and the box's ✕ all.
  await p.click(keyword("wasm"));
  await p.click(keyword("rust"));
  await p.click('#chips [data-act=chip_drop][data-arg="wasm"]');
  await total(16);
  await p.click(CLEAR);
  await total(46);
  expect(await p.has("#chips [data-chip]")).toBe(false);
});

browserTest("chips that find no room go behind +N, and work there (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  const names = ["工作", "工具", "生活", "開發", "閱讀", "rust", "web", "待讀", "書", "書籤", "會議", "食譜"];
  for (const n of names) await p.click(keyword(n), ["Shift"]);
  await p.see("#chips-more");
  const state = () =>
    p.eval(() => {
      const all = [...document.querySelectorAll<HTMLElement>("#chips [data-chip]")];
      const bar = document.getElementById("search") as HTMLElement;
      return {
        shown: all.filter((c) => !c.hidden).length,
        more: Number((document.getElementById("chips-more") as HTMLElement).textContent),
        text: (document.getElementById("query") as HTMLElement).offsetWidth,
        fits: bar.scrollWidth <= bar.clientWidth && (document.querySelector("header") as HTMLElement).scrollWidth <= innerWidth,
      };
    });
  const at = await state();
  expect(at.shown + at.more).toBe(12);
  expect(at.more).toBeGreaterThan(0);
  expect(at.shown).toBeGreaterThan(3);
  expect(at.text).toBeGreaterThanOrEqual(140);
  expect(at.fits).toBe(true);
  await p.click("#chips-more");
  await p.until((n) => document.querySelectorAll("#chip-more [data-chip]").length === n, at.more);
  await p.click('#chip-more [data-act=chip_menu][data-arg="食譜"]');
  await p.click("#menu [data-arg=include]");
  await p.gone("#menu");
  expect((await p.filters()).endsWith('食譜 ""')).toBe(true);
  await p.click('#chip-more [data-act=chip_drop][data-arg="食譜"]');
  await p.until((n) => document.querySelectorAll("#chip-more [data-chip]").length === n, at.more - 1);
  await p.click("#status");
  await p.gone("#chip-more > *");
});

browserTest("the bar stays inside a narrow window, chips and all (D134)", {}, async (p) => {
  await p.ready();
  for (const n of ["rust", "web", "待讀"]) await p.click(keyword(n));
  for (const width of [701, 960, 1200]) {
    await p.resize(width, 700);
    await p.until((w) => innerWidth === w, width);
    await p.settle();
    expect(await p.eval(() => {
      const bar = document.getElementById("search") as HTMLElement;
      return [bar.scrollWidth <= bar.clientWidth, (document.querySelector("header") as HTMLElement).scrollWidth <= innerWidth, document.querySelectorAll("#chips [data-chip]:not([hidden])").length + Number(document.getElementById("chips-more")?.textContent ?? 0) >= 3];
    })).toEqual([true, true, true]);
  }
});

browserTest("typing offers keywords; one becomes a chip, or the text stays (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  const offers = () => p.eval(() => [...document.querySelectorAll<HTMLElement>("#suggest [data-act=suggest]")].map((e) => e.innerText.replace(/\s+/g, " ").trim()));
  await p.ready();
  await p.fill("#query", "w");
  await p.see("#suggest [data-act=suggest]");
  expect(await offers()).toEqual(["wasm 8", "web 8"]);
  await key(p, "ArrowDown");
  await key(p, "ArrowDown");
  await key(p, "Enter");
  await p.see(chip("web"));
  expect(await p.filters()).toBe('web ""');
  expect(await p.eval(() => document.activeElement?.id)).toBe("query");
  // Picked ones are left out, and the count is what a pick would leave.
  await p.fill("#query", "s");
  await p.see("#suggest [data-act=suggest]");
  expect(await offers()).toEqual(["css 4", "async 0", "rust 0", "wasm 0"]);
  await p.click('#suggest [data-arg="css"]');
  await p.see(chip("css"));
  expect(await p.filters()).toBe('web css ""');
  expect(await p.eval(() => document.activeElement?.id)).toBe("query");
  // None marked: Enter keeps the text. Esc closes the offer, then clears everything.
  await p.fill("#query", "rust");
  await p.see("#suggest [data-act=suggest]");
  await key(p, "Enter");
  await p.gone("#suggest > *");
  await p.idle();
  expect(await p.filters()).toBe('web css "rust"');
  await p.fill("#query", "rus");
  await p.see("#suggest [data-act=suggest]");
  await key(p, "Escape");
  await p.gone("#suggest > *");
  expect(await p.filters()).toBe('web css "rus"');
  await key(p, "Escape");
  await p.idle();
  expect(await p.filters()).toBe('""');
  // Nothing in the text has a meaning of its own.
  await p.fill("#query", '-rust "a|b');
  await p.idle();
  await p.shows("#list", "沒有書籤符合搜尋列的條件");
});

browserTest("a chip works from the keyboard (D134)", {}, async (p) => {
  await p.ready();
  await p.click(keyword("rust"));
  await p.click(keyword("wasm"));
  await p.click("#query");
  const at = () => p.eval(() => { const e = document.activeElement as HTMLElement; return `${e.dataset.act} ${e.dataset.arg}`; });
  // Past the two halves of 模糊 / 精確.
  for (let i = 0; i < 3; i++) await p.press("Tab");
  expect(await at()).toBe("chip_menu rust");
  await p.press("ArrowDown");
  await p.see("#menu");
  await p.press("ArrowDown");
  await p.press("Enter");
  await p.gone("#menu");
  expect(await p.filters()).toBe('|rust wasm ""');
  expect(await at()).toBe("chip_menu rust");
  await p.press("Tab");
  expect(await at()).toBe("chip_drop rust");
  await p.press("Enter");
  await p.idle();
  expect(await p.filters()).toBe('wasm ""');
  expect(await p.eval(() => document.activeElement?.id)).toBe("query");
});

browserTest("a keyword picked in the Inbox, health or settings opens the one view; a chip's change stays (D134)", {}, async (p) => {
  await p.ready();
  await p.click(nav("inbox"));
  await p.see(row(A));
  await p.click(keyword("rust"));
  await p.until(() => document.querySelector("#nav .bg-selected") === null);
  expect(await path(p)).toBe("");
  // In the Inbox the keywords and the text filter.
  await p.click(nav("inbox"));
  await p.shows("#list", "沒有符合的書籤");
  expect(await p.text("#list")).not.toContain("收件匣是空的");
  await group(p, "rust", "exclude");
  await p.see(row(A));
  expect(await p.has(nav("inbox") + ".bg-selected")).toBe(true);
  await p.fill("#query", "deno");
  await p.until(() => document.querySelectorAll("#list [data-act=row]").length === 1);
  await p.click(CLEAR);
  for (const to of ["health", "settings"]) {
    await p.click(nav(to));
    await p.gone("#list");
    await p.click(keyword("rust"));
    await p.see("#list");
    await p.see(chip("rust"));
    await p.click(CLEAR);
  }
});

browserTest("a tag dropped on root goes to the top level (D48, D134)", {}, async (p) => {
  await p.ready();
  await p.click(`${tag("/開發")} [data-act=toggle]`);
  await p.drag(tag("/開發/web"), ROOT);
  await p.see(tag("/web"));
  await p.until(() => window.fakeRaindrop.items().some((i) => i.tags.includes("/web/css")));
  await p.click(tag("/開發"));
  await p.see(tag("/開發/rust"));
  await p.drag(tag("/開發/rust"), "#head [data-drop=root]");
  await p.see(tag("/rust"));
});

browserTest("the pivot takes the tree's place, and Esc leaves it for root (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.eval((s) => {
    const el = document.querySelector(s) as Element;
    const { x, y } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x + 20, clientY: y + 8 }));
  }, keyword("rust"));
  await p.click("#menu [data-arg=pivot]");
  await p.see("#side [data-act=pivot]");
  expect(await path(p)).toBe("root/彙整 · rust");
  expect(await p.has(keyword("wasm"))).toBe(true);
  await p.click(keyword("wasm"));
  await p.see(chip("wasm"));
  expect(await path(p)).toBe("root/彙整 · rust");
  await key(p, "Escape");
  await key(p, "Escape");
  await p.idle();
  expect(await p.filters()).toBe('""');
  // The new list's row highlight goes first again (D78).
  await key(p, "Escape");
  await key(p, "Escape");
  await p.see(ROOT);
  expect(await path(p)).toBe("");
});

browserTest("a folded collections heading names the chosen one, and a list it empties leads out (D134)", {}, async (p) => {
  await p.ready();
  await p.click(head("facet"));
  await p.click('[data-act=collection][data-arg="2001"]');
  await p.click(head("facet"));
  await p.shows(head("facet"), "開發");
  // Clearing the filters keeps the collection.
  await p.click(keyword("rust"));
  await p.click(CLEAR);
  await p.shows(head("facet"), "開發");
  await p.click(nav("inbox"));
  await p.shows("#list", "「開發」這個收藏集裡沒有符合的書籤");
  await p.click("#list [data-act=collection]");
  await p.see(row(A));
});

browserTest("a text search is shown and cleared after the window is narrowed to the phone layout (D134)", {}, async (p) => {
  await p.ready();
  await p.click(keyword("rust"));
  await p.fill("#query", "範例");
  await p.idle();
  await p.eval(() => (document.activeElement as HTMLElement).blur());
  await p.resize(400, 800);
  await p.see("#p-body");
  expect(await p.filters()).toBe('rust "範例"');
  await p.click("#query-clear");
  await p.until(() => document.querySelector<HTMLInputElement>("#query")?.value === "");
  await p.resize(1440, 900);
  await p.see(chip("rust"));
  expect(await p.filters()).toBe('rust ""');
  expect(await path(p)).toBe("");
});

for (const phone of [false, true]) {
  browserTest("every half of a switch is one line, in every language", { engines: ["chrome", "webkit"], phone }, async (p) => {
    await p.ready();
    if (phone) {
      await p.click('[data-act=drill][data-arg="/開發"]');
      await p.fill("#query", "範例");
      await p.idle();
    } else await p.click(ROOT);
    for (const lang of ["zh-TW", "zh-CN", "en", "ja"]) {
      await p.eval((l) => {
        Object.defineProperty(navigator, "languages", { value: [l], configurable: true });
        dispatchEvent(new Event("languagechange"));
      }, lang);
      await p.see(list(true));
      const lines = await p.eval(() => [...document.querySelectorAll<HTMLElement>("[data-act=subtree], [data-act=exact]")].map((b) => {
        const text = document.createRange();
        text.selectNodeContents(b);
        return b.scrollWidth <= b.clientWidth ? text.getClientRects().length : -1;
      }));
      // The phone has 全部列出 too, as its text is on.
      expect(lines).toEqual(Array(phone ? 5 : 4).fill(1));
    }
  });
}

/// Opens a row's own menu.
const menuOf = (p: Page, row: string) =>
  p.eval((s) => {
    const el = document.querySelector(s) as Element;
    const { x, y } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x + 20, clientY: y + 8 }));
  }, row);

/// The names and the stored form of the saved queries on the server.
const stored = (p: Page) =>
  p.eval(() => JSON.parse(window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog"))?.note ?? "{}").queries);

browserTest("a saved query keeps the place, the keywords, the text and 精確 (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click('#side [data-act=tag][data-arg="/開發"]');
  await p.click('[data-act=subtree][data-arg=on]');
  await p.click(keyword("rust"));
  await p.click("[data-act=exact][data-arg=on]");
  await p.fill("#query", "範例");
  await p.click("[data-act=save_query]");
  await p.see("#dialog-input");
  expect(await p.text("[role=dialog]")).toContain("查詢：/開發 · rust · 文字：「範例」 · 精確");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.see(MINE);
  expect(await stored(p)).toEqual({ mine: { q: "rust", in: "/開發", text: "範例", exact: true } });
  const listed = await p.text("#head");
  const count = await p.text(`${MINE} .tabular-nums`);
  expect(Number(count)).toBeGreaterThan(0);
  expect(listed).toContain(`${count} 個書籤`);

  // Elsewhere, with other filters: opening it replaces them all, and leaves the switch alone.
  await p.click(CLEAR);
  await p.click("[data-act=exact][data-arg=off]");
  await p.click('#side [data-act=tag][data-arg="/工作"]');
  await p.click('[data-act=subtree][data-arg=off]');
  await p.click(keyword("web"));
  await p.click(head("saved"));
  await p.click(MINE);
  await p.idle();
  expect(await p.filters()).toBe('rust "範例"');
  expect(await p.text("#head")).toContain("開發");
  const on = () => p.eval(() => ["subtree", "exact"].map((a) => document.querySelector<HTMLElement>(`[data-act=${a}].shadow-frame`)?.dataset.arg));
  expect(await on()).toEqual(["off", "on"]);

  // The menu puts the view of now in its place: keywords alone are a string again; undo and redo.
  const now = async (want: unknown) => {
    await p.until((w) => JSON.stringify(JSON.parse(window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog")).note).queries.mine) === w, JSON.stringify(want));
  };
  const kept = { exact: true, in: "/開發", q: "rust", text: "範例" };
  await now(kept);
  await p.click(CLEAR);
  await p.click(ROOT);
  await p.click(keyword("web"));
  await menuOf(p, MINE);
  await p.click("[data-act=menu][data-arg=update]");
  await now("web");
  await p.eval(() => (document.activeElement as HTMLElement | null)?.blur());
  await p.press("z", "Meta");
  await now(kept);
  await p.press("z", "Meta", "Shift");
  await now("web");
  await p.idle();
  await p.press("z", "Meta");
  await now(kept);
  await p.idle();

  // It is still there from this device's own store.
  await p.load();
  await p.see(MINE);
  expect(await p.eval((s) => (document.querySelector(s) as HTMLElement).title, MINE)).toBe("/開發 · rust · 文字：「範例」 · 精確");
});

browserTest("a saved query whose place is gone names it and shows no bookmark (D134)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click('#side [data-act=tag][data-arg="/工作"]');
  await p.fill("#query", "範例");
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.see(MINE);
  await p.click(CLEAR);
  await menuOf(p, '#side [data-act=tag][data-arg="/工作"]');
  await p.click("[data-act=menu][data-arg=rename]");
  await p.fill("#dialog-input", "上班");
  await p.click(CONFIRM);
  await p.gone("#dialog-input");
  await p.click(head("saved"));
  await p.until((s) => document.querySelector<HTMLElement>(s)?.innerText.includes("找不到：/工作"), MINE);
  await p.click(MINE);
  await p.idle();
  for (const on of ["on", "off"]) {
    await p.click(`[data-act=subtree][data-arg=${on}]`);
    expect(await p.eval(() => document.querySelectorAll("#list [data-act=row], #list [data-act=folder]").length)).toBe(0);
    expect(await p.text("#body")).toContain("清除篩選");
  }
});

// ---- Plain tags and path tags (D146) ------------------------------------------------------------

/// Bookmark A with the plain tag 待讀, whose name is in the tree too, and a new plain tag `repo`.
async function plainTags(p: Page): Promise<void> {
  await p.ready();
  await p.elsewhere(A, { tags: ["待讀", "repo"], lastUpdate: new Date(Date.now() + 60_000).toISOString() });
  await p.click("[data-act=nav][data-arg=settings]");
  await p.click("[data-act=sync_now]");
  await p.idle();
}
const DOUBLE = (p: Page, s: string) =>
  p.eval((s) => {
    for (const detail of [1, 2]) document.querySelector(s)?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
    document.querySelector(s)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, detail: 2 }));
  }, s);

browserTest("with no place selected every bookmark is listed; a second click on a place clears it (D146)", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.shows("#head", "46 個書籤");
  expect(await path(p)).toBe("");
  expect(await p.has(list(true))).toBe(false);
  // A leaf, a tag with child tags and root.
  for (const [row, shown] of [[tag("/工作"), "root/工作"], [tag("/開發"), "root/開發"]] as const) {
    await p.click(row);
    await p.until((n) => document.querySelectorAll("#head .text-title").length === n, 2);
    expect(await path(p)).toBe(shown);
    await tap(p, row);
    await p.shows("#head", "46 個書籤");
    expect(await path(p)).toBe("");
  }
  await p.click(ROOT);
  expect(await listed(p)).toBe("工作 4, 工具 4, 生活 4, 開發 24, 閱讀 12, 0");
  await p.click(ROOT);
  await p.shows("#head", "46 個書籤");
  // A double-click folds or opens and ends selected, whatever was selected before.
  await DOUBLE(p, tag("/開發"));
  await p.see(tag("/開發/rust"));
  expect(await path(p)).toBe("root/開發");
  await DOUBLE(p, tag("/開發"));
  await p.gone(tag("/開發/rust"));
  expect(await path(p)).toBe("root/開發");
  // Enter does what a click does.
  await key(p, "Enter");
  await p.shows("#head", "46 個書籤");
  expect(await path(p)).toBe("");
});

browserTest("a plain tag has its own section, is no place, and its chip filters (D146)", { engines: ["chrome", "webkit"] }, async (p) => {
  await plainTags(p);
  await p.see(level(0));
  expect(await p.text(level(0))).toContain("tag");
  expect((await under(p, 0)).sort()).toEqual(["repo", "待讀"].sort());
  // 待讀 is in the tree too, and says so; repo is not.
  expect(await p.eval((s) => document.querySelector(s)?.querySelectorAll("svg").length, keyword("待讀"))).toBe(1);
  expect(await p.eval((s) => document.querySelector(s)?.querySelectorAll("svg").length, keyword("repo"))).toBe(0);
  expect(await p.has(tag("repo"))).toBe(false);
  await p.click(ROOT);
  await p.click(list(true));
  await p.click(keyword("待讀"));
  await p.shows("#head", "9 個書籤");
  await p.click(keyword("待讀"));
  await p.click(`${row(A)} [data-act=chip][data-arg="repo"]`);
  await p.see(chip("repo"));
  expect(await p.filters()).toBe('repo ""');
  await p.shows("#head", "1 個書籤");
  // The place stays: root.
  expect(await p.has(list(true))).toBe(true);
});

browserTest("the picker makes a plain or a path tag, and offers no plain tag as a place (D146)", { engines: ["chrome", "webkit"] }, async (p) => {
  await plainTags(p);
  await p.click("[data-act=nav][data-arg=inbox]");
  const B = 1045;
  const open = async (typed: string) => {
    await p.click(row(B));
    await p.eval(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.press("t");
    await p.see("#picker-input");
    await p.type(typed);
    await p.settle();
  };
  await open("全新");
  const text = await p.text("#picker");
  expect(text).toContain("全新");
  expect(text).toContain("/全新");
  // The plain one first.
  await p.click("#picker-options [data-act=pick]");
  await p.gone("#picker-input");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.includes("全新"), B);
  // A tag moves under a place: the plain 待讀 is not offered, the path tag is.
  await menuOf(p, tag("/工作"));
  await p.click("[data-act=menu][data-arg=move]");
  await p.see("#picker-input");
  await p.type("待讀");
  await p.settle();
  const moves = await p.text("#picker-options");
  expect(moves).toContain("待讀");
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("#picker-options [data-act=pick]")].every((e) => e.innerText.trim().replace(/^建立/, "").replace(/\s/g, "").match(/^[「+]?\//) !== null))).toBe(true);
});

browserTest("a keyword renamed everywhere changes the plain tag and the path tags after a list of them (D146)", { engines: ["chrome", "webkit"] }, async (p) => {
  await plainTags(p);
  await menuOf(p, keyword("待讀"));
  await p.see("#menu [data-arg=rename_all]");
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("#menu [data-arg]")].map((e) => e.dataset.arg).slice(-3))).toEqual(["rename_all", "describe", "delete"]);
  await p.click("#menu [data-arg=rename_all]");
  await p.fill("#dialog-input", "想讀");
  await p.click(CONFIRM);
  await p.gone("#dialog-input");
  const asked = await p.text("[role=dialog]");
  expect(asked).toContain("/閱讀/待讀");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.until(() => {
    const tags = window.fakeRaindrop.items().flatMap((i) => i.tags);
    return ["想讀", "/閱讀/想讀", "/閱讀/想讀/論文"].every((t) => tags.includes(t)) && !tags.some((t: string) => t.includes("待讀"));
  });
  // One step back.
  await p.idle();
  await p.press("z", "Meta");
  await p.until(() => {
    const tags = window.fakeRaindrop.items().flatMap((i) => i.tags);
    return ["待讀", "/閱讀/待讀", "/閱讀/待讀/論文"].every((t) => tags.includes(t)) && !tags.some((t: string) => t.includes("想讀"));
  });
});
