// The desktop's main paths: token, edit, undo, delete, add, drag, keys, offline, rate limit, sign-out.
import { expect } from "bun:test";
import { browserTest, type Page } from "./harness.ts";

const nav = (to: string) => `[data-act=nav][data-arg=${to}]`;
const tag = (path: string) => `#side [data-act=tag][data-arg="${path}"]`;
const row = (id: number) => `[data-act=row][data-arg="${id}"]`;
const CONFIRM = "[role=dialog] [data-act=confirm]";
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
  const old = '#side [data-act=tag][data-arg="工作"]';
  await p.ready();
  await p.fill("#query", "rust|工作");
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click("[role=dialog] [data-act=confirm]");
  await p.see(saved);
  await p.gone("[role=dialog]");
  await p.fill("#query", "");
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
  await p.until(() => document.querySelector<HTMLInputElement>("#query")?.value === "rust|工作");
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
  await p.drag(tag("工作"), tag("開發"));
  await p.gone(tag("工作"));
  await p.until(() => window.fakeRaindrop.items().filter((i) => i.tags.includes("開發/工作/會議")).length === 4);
});

browserTest("a bookmark dragged onto a tag gets it", {}, async (p) => {
  await p.ready();
  await p.click(nav("inbox"));
  await p.drag(row(A), tag("閱讀"));
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.includes("閱讀"), A);
  await p.gone(row(A));
});

browserTest("the keyboard walks the tree and the list, tags a bookmark and reaches the search", {}, async (p) => {
  await p.ready();
  await p.click(tag("工作"));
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
  await p.see(tag("閱讀"));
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

/// Saves the query `rust` as `mine`, so the side panel has all three sections.
async function saveMine(p: Page): Promise<void> {
  await p.ready();
  await p.fill("#query", "rust");
  await p.idle();
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.see(MINE);
  await p.gone("[role=dialog]");
  await p.fill("#query", "");
  await p.idle();
}
const MINE = '#saved [data-act=saved][data-arg="mine"]';
const head = (name: string) => `[data-act=toggle_section][data-arg=${name}]`;

/// The heights of the sections as drawn, 0 for one that is not there; whether they end where the
/// panel ends; and which are open.
const sections = (p: Page) =>
  p.eval(() => {
    const all = ["tags", "saved", "facet"].map((n) => document.getElementById(`${n}-section`) as HTMLElement);
    const panel = document.getElementById("sidebar") as HTMLElement;
    const end = Math.max(...all.map((e) => e.getBoundingClientRect().bottom));
    return {
      heights: all.map((e) => e.offsetHeight),
      full: Math.abs(end - panel.getBoundingClientRect().bottom) <= 1 && panel.scrollHeight <= panel.clientHeight,
      open: all.map((e) => e.querySelector("[aria-expanded]")?.getAttribute("aria-expanded") === "true"),
    };
  });

browserTest("the side panel's sections fold, fill the panel and come back as they were (D121)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const folded = async (...open: boolean[]) => {
    await p.until((w) => JSON.stringify([...document.querySelectorAll("#sidebar [aria-expanded]")].map((e) => e.getAttribute("aria-expanded") === "true")) === w, JSON.stringify(open));
    return sections(p);
  };
  const first = await folded(true, true, true);
  expect(first.full).toBe(true);
  // The tags take what the others leave.
  await p.click(head("saved"));
  const two = await folded(true, false, true);
  expect(two.full).toBe(true);
  expect(two.heights[1]).toBe(29);
  expect(two.heights[0]).toBe(first.heights[0] + first.heights[1] - 29);
  await p.click(head("tags"));
  const last = await folded(false, false, true);
  expect(last.full).toBe(true);
  expect(last.heights.slice(0, 2)).toEqual([29, 29]);
  await p.click(head("facet"));
  const none = await folded(false, false, false);
  expect(none.heights).toEqual([29, 29, 29]);
  expect(none.full).toBe(false);
  await p.load();
  await p.see(head("tags"));
  expect((await folded(false, false, false)).heights).toEqual([29, 29, 29]);
  await p.click(head("saved"));
  expect((await folded(false, true, false)).full).toBe(true);
  // A folded tree takes no keys.
  await p.click(head("tags"));
  await folded(true, true, false);
  await p.click(tag("工作"));
  await p.click(head("tags"));
  await folded(false, true, false);
  await p.press("ArrowDown");
  await p.settle();
  expect(await p.text("#head")).toContain("工作");
});

browserTest("the divider between two open sections moves height, and a double-click puts it back (D121)", { engines: ["chrome", "webkit"] }, async (p) => {
  await saveMine(p);
  const pull = (name: string, by: number) =>
    p.eval((n, dy) => {
      const el = document.querySelector(`[data-divider=${n}]`) as HTMLElement;
      el.setPointerCapture = () => {};
      const y = el.getBoundingClientRect().top;
      const send = (type: string, clientY: number) => void el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientY }));
      send("pointerdown", y);
      send("pointermove", y + dy);
      send("lostpointercapture", y + dy);
    }, name, by);
  const first = (await sections(p)).heights;
  await pull("saved", -100);
  const taller = await sections(p);
  expect(taller.heights).toEqual([first[0] - 100, first[1] + 100, first[2]]);
  expect(taller.full).toBe(true);
  // Between the two lower ones the tags stay.
  await pull("facet", -20);
  expect((await sections(p)).heights).toEqual([first[0] - 100, first[1] + 80, first[2] + 20]);
  await p.load();
  await p.see(MINE);
  expect((await sections(p)).heights).toEqual([first[0] - 100, first[1] + 80, first[2] + 20]);
  // Never past three rows of the tags.
  await pull("saved", -2_000);
  const least = await sections(p);
  expect(least.heights[0]).toBe(125);
  expect(least.full).toBe(true);
  const again = (name: string) => p.eval((n) => void document.querySelector(`[data-divider=${n}]`)?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })), name);
  await again("saved");
  await again("facet");
  expect((await sections(p)).heights).toEqual(first);
  // No divider beside a folded section.
  await p.click(head("saved"));
  await p.until(() => [...document.querySelectorAll<HTMLElement>("[data-divider]")].every((e) => e.hidden));
});

browserTest("the side panel's keys pass over a folded section, and its first section is the keywords in that view (D121)", {}, async (p) => {
  await saveMine(p);
  await p.click(nav("flat"));
  await p.until((s) => document.querySelector<HTMLElement>(s)?.innerText === "關鍵字", head("tags"));
  await p.press("ArrowLeft");
  const count = await p.eval(() => document.querySelectorAll("#side [data-act=keyword]").length);
  await p.click(head("saved"));
  await p.until(() => document.getElementById("saved")?.hidden);
  for (let i = 0; i <= count; i++) await p.press("ArrowDown");
  await p.settle();
  expect(await p.eval(() => (document.activeElement as HTMLElement | null)?.dataset.act)).not.toBe("saved");
  await p.click(head("saved"));
  await p.until(() => document.getElementById("saved")?.hidden === false);
  expect(await p.eval(() => document.querySelector("#hints")?.textContent)).toContain("排除");
  await p.press("ArrowDown");
  await p.until(() => (document.activeElement as HTMLElement | null)?.dataset.act === "saved");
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
      const reached = ["side", "saved", "facet"].map((id) => {
        const last = document.getElementById(id)?.lastElementChild as Element;
        last.scrollIntoView({ block: "nearest" });
        const r = last.getBoundingClientRect();
        return r.height > 0 && r.top >= panel.top && r.bottom <= panel.bottom + 1 &&
          last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      const height = (id: string) => (document.getElementById(id) as HTMLElement).offsetHeight;
      const row = Math.min(...[...document.querySelectorAll<HTMLElement>("#side [data-act=tag]")].map((e) => e.offsetHeight));
      return { row, tree: height("side"), lists: Math.min(height("saved"), height("facet")), reached };
    });
    expect(seen.row).toBe(28);
    // Three rows each, under the heading.
    expect(seen.tree).toBeGreaterThanOrEqual(90);
    expect(seen.lists).toBeGreaterThanOrEqual(90);
    expect(seen.reached).toEqual([true, true, true]);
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
