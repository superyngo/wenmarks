// The phone's main paths: its list, its edit sheet, its tag sheet and the add sheet.
import { expect } from "bun:test";
import { browserTest, type Page } from "./harness.ts";

const BOTH = { phone: true, engines: ["chrome" as const, "webkit" as const] };
const INBOX = "[data-act=tab][data-arg=inbox]";
const CONFIRM = "[role=dialog] [data-act=confirm]";
// The newest inbox bookmark, untagged.
const A = 1046;
const tab = (name: string) => `[data-act=tab][data-arg=${name}]`;
const level = (path: string) => `[data-act=drill][data-arg="${path}"]`;
const list = (on: boolean) => `[data-act=subtree][data-arg=${on ? "on" : "off"}]`;
const saved = (name: string) => `[data-act=saved][data-arg="${name}"]`;
const SHEET = "#keyword-sheet";
const keyword = (name: string) => `${SHEET} [data-act=keyword][data-arg="${name}"]`;
const chip = (name: string) => `#chips [data-act=chip_menu][data-arg="${name}"]`;
const listed = (p: Page) => p.eval(() => document.querySelectorAll("#p-body [data-row]").length);
/// Picks keywords in the sheet, and closes it.
async function pick(p: Page, ...names: string[]): Promise<void> {
  await p.click("[data-act=keyword_sheet]");
  for (const name of names) {
    await p.click(keyword(name));
    await p.see(`${SHEET} [data-chip="${name}"]`);
  }
  await p.click(`${SHEET} [data-act=keyword_done]`);
  await p.gone(SHEET);
}
/// Puts a picked keyword into another group through its chip's menu.
async function group(p: Page, name: string, to: string): Promise<void> {
  await p.click(chip(name));
  await p.click(`#menu [data-arg=${to}]`);
  await p.gone("#menu");
}
async function saveAs(p: Page, name: string): Promise<void> {
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", name);
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
}

browserTest("the keyword sheet heads level 1 with only its number (D145)", { phone: true }, async (p) => {
  await p.ready();
  await p.click("[data-act=keyword_sheet]");
  await p.until(() => [...document.querySelectorAll("*")].some((e) => e.childElementCount === 0 && e.textContent?.trim() === "第 1 層"));
});

browserTest("drills into a tag, lists what is under it, and goes back", BOTH, async (p) => {
  await p.ready();
  await p.click('[data-act=drill][data-arg="/工作"]');
  await p.see('[data-act=drill][data-arg="/工作/會議"]');
  expect(await p.has("[data-row]")).toBe(false);
  await p.click("[data-act=subtree][data-arg=on]");
  await p.until(() => document.querySelectorAll("[data-row]").length === 4);
  await p.click("[data-act=subtree][data-arg=off]");
  await p.click("[data-act=back]");
  await p.see('[data-act=drill][data-arg="/閱讀"]');
});

browserTest("the edit sheet saves a title and closes", BOTH, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(`[data-act=row_more][data-arg="${A}"]`);
  await p.click("[data-act=pmenu][data-arg=edit]");
  await p.fill("#p-edit-title", "edited");
  await p.click("[data-act=save_edit]");
  await p.gone("[role=dialog]");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "edited", A);
  await p.until((id) => document.querySelector<HTMLElement>(`[data-row="${id}"]`)?.innerText.includes("edited"), A);
});

browserTest("the tag sheet tags a bookmark", BOTH, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(`[data-act=row_more][data-arg="${A}"]`);
  await p.click("[data-act=pmenu][data-arg=add]");
  await p.see("#picker-input");
  await p.type("閱讀");
  await p.click("#picker-options [data-act=pick]");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.length === 1, A);
  await p.gone(`[data-row="${A}"]`);
});

browserTest("the add sheet adds a bookmark", BOTH, async (p) => {
  await p.ready();
  await p.click("[data-act=open_add]");
  await p.fill("#add-link", "https://example.org/new");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.until(() => window.fakeRaindrop.items().some((i) => i.link === "https://example.org/new"));
});

browserTest("four tabs; the filters stay from level to level, and wait while another tab shows (D134)", BOTH, async (p) => {
  await p.ready();
  expect(await p.eval(() => [...document.querySelectorAll<HTMLElement>("[data-act=tab]")].map((e) => e.dataset.arg))).toEqual(["tree", "inbox", "health", "settings"]);
  await p.shows("#p-nav", "書籤");
  await pick(p, "rust");
  expect(await p.filters()).toBe('rust ""');
  // The tags are counted inside the result, one that keeps nothing goes.
  await p.gone(level("/工作"));
  await p.shows(level("/開發"), "16");
  await p.click(level("/開發"));
  await p.click(level("/開發/rust"));
  await p.fill("#query", "範例書籤 1");
  await p.idle();
  expect(await p.filters()).toBe('rust "範例書籤 1"');
  const n = await listed(p);
  expect(n).toBeGreaterThan(0);
  // The Inbox lists all of its own and says nothing of them; the place and the filters come back.
  await p.click(tab("inbox"));
  await p.see(`[data-row="${A}"]`);
  expect(await listed(p)).toBe(6);
  expect(await p.has("#query")).toBe(false);
  await p.click(tab("settings"));
  await p.see("[data-act=sync_now]");
  await p.click(tab("tree"));
  await p.shows("#p-nav", "rust");
  expect(await p.filters()).toBe('rust "範例書籤 1"');
  expect(await listed(p)).toBe(n);
  await p.click(tab("settings"));
  await p.click(tab("tree"));
  await p.shows("#p-nav", "rust");
  expect(await p.filters()).toBe('rust "範例書籤 1"');
  // One level up, then the top level by the tab itself.
  await p.click("[data-act=back]");
  await p.see(level("/開發/rust"));
  await p.click(tab("tree"));
  await p.see(level("/開發"));
  expect(await p.filters()).toBe('rust "範例書籤 1"');
});

browserTest("the keyword sheet stays open, counts what is left, and a chip's menu has the three groups (D134)", BOTH, async (p) => {
  await p.ready();
  await p.click("[data-act=keyword_sheet]");
  await p.shows(`${SHEET} [data-act=keyword_see]`, "46");
  await p.click(keyword("rust"));
  await p.shows(`${SHEET} [data-act=keyword_see]`, "16");
  await p.shows(keyword("wasm"), "8");
  await p.click(keyword("wasm"));
  await p.shows(`${SHEET} [data-act=keyword_see]`, "8");
  await p.click(keyword("wasm"));
  await p.shows(`${SHEET} [data-act=keyword_see]`, "16");
  // The clear in the sheet takes the keywords, not the text.
  await p.click(`${SHEET} [data-act=clear_keywords]`);
  await p.shows(`${SHEET} [data-act=keyword_see]`, "46");
  await p.click(keyword("rust"));
  await p.click(keyword("css"));
  await p.shows(`${SHEET} [data-act=keyword_see]`, " 0 ");
  await p.click(`${SHEET} [data-act=keyword_see]`);
  await p.gone(SHEET);
  await p.shows("#p-body", "沒有符合的書籤");
  await group(p, "rust", "any");
  await group(p, "css", "any");
  expect(await p.filters()).toBe('|rust |css ""');
  await p.shows("#p-body", "含子 tag 共 20 個書籤");
  await group(p, "rust", "exclude");
  await p.shows("#p-body", "含子 tag 共 4 個書籤");
  expect(await p.filters()).toBe('|css -rust ""');
  await p.click('#chips [data-act=chip_drop][data-arg="css"]');
  await p.until(() => document.querySelectorAll("#chips [data-chip]").length === 1);
  await p.click('#chips [data-act=chip_drop][data-arg="rust"]');
  await p.gone("#chips [data-chip]");
  expect(await p.filters()).toBe('""');
  // A long press on a row of the sheet has the same menu, over the sheet.
  await p.click("[data-act=keyword_sheet]");
  await p.see(keyword("web"));
  await p.eval((s) => document.querySelector(s)?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), keyword("web"));
  await p.click("#menu [data-arg=exclude]");
  await p.see(`${SHEET} [data-chip=web]`);
  await p.click(`${SHEET} [data-act=keyword_done]`);
  expect(await p.filters()).toBe('-web ""');
});

browserTest("the text search offers keywords, and 模糊 / 精確 shows only beside a text (D134)", BOTH, async (p) => {
  const seen = (selector: string) => p.eval((s) => (document.querySelector<HTMLElement>(s)?.offsetWidth ?? 0) > 0, selector);
  await p.ready();
  expect(await seen("[data-act=exact]")).toBe(false);
  await p.fill("#query", "wa");
  await p.see('#suggest [data-act=suggest][data-arg="wasm"]');
  expect(await seen("[data-act=exact]")).toBe(true);
  await p.click('#suggest [data-act=suggest][data-arg="wasm"]');
  await p.see(chip("wasm"));
  expect(await p.filters()).toBe('wasm ""');
  expect(await p.eval(() => document.activeElement?.id)).toBe("query");
  expect(await seen("[data-act=exact]")).toBe(false);
  await p.fill("#query", "範例書籤 1");
  await p.shows("#p-body", "含子 tag 共 ");
  const fuzzy = await p.text("#p-body [data-act=subtree][data-arg=on]:not([aria-pressed])");
  expect(fuzzy).toBe("全部列出");
  // The switch moves only by the owner's tap, here on the line.
  expect(await listed(p)).toBe(0);
  await p.click("[data-act=exact][data-arg=on]");
  await p.click("#p-body [data-act=subtree][data-arg=on]:not([aria-pressed])");
  await p.until(() => document.querySelectorAll("#p-body [data-row]").length === 3);
  await p.click("#query-clear");
  await p.until(() => document.querySelectorAll("#p-body [data-row]").length === 8);
  expect(await p.filters()).toBe('wasm ""');
  // Both switches are kept on this device, the filters are not.
  await p.load();
  await p.see("[data-row]");
  expect(await p.filters()).toBe('""');
  await p.see(`${list(true)}[aria-pressed=true]`);
  await p.fill("#query", "範例");
  await p.see("[data-act=exact][data-arg=on][aria-pressed=true]");
});

browserTest("no result clears the filters and keeps the place (D134)", BOTH, async (p) => {
  await p.ready();
  await p.click(level("/工作"));
  await pick(p, "rust");
  await p.shows("#p-body", "工作 裡沒有書籤符合");
  await p.click("#p-body [data-act=clear_filters]");
  await p.see(level("/工作/會議"));
  await p.shows("#p-nav", "工作");
  expect(await p.filters()).toBe('""');
});

browserTest("the pivot opens from a chip and leads back to root with the filters (D134)", BOTH, async (p) => {
  await p.ready();
  await pick(p, "rust");
  await p.click(chip("rust"));
  await p.click("#menu [data-arg=pivot]");
  await p.shows("#p-nav", "彙整 rust");
  expect(await p.filters()).toBe('rust ""');
  await p.click('#p-body [data-act=pivot]');
  await p.click(tab("inbox"));
  await p.see(`[data-row="${A}"]`);
  await p.click(tab("tree"));
  await p.shows("#p-nav", "rust / ");
  await p.click("[data-act=back]");
  await p.shows("#p-nav", "彙整 rust");
  await p.click("[data-act=back]");
  await p.see(level("/開發"));
  expect(await p.filters()).toBe('rust ""');
});

browserTest("health's 檢視 opens 書籤 with its own query, not the filters put aside (D134)", BOTH, async (p) => {
  await p.ready();
  await p.elsewhere(1001, { tags: ["/工作/rust"] });
  await p.load();
  await p.ready();
  await p.click(level("/開發"));
  await p.fill("#query", "範例");
  await p.click(tab("health"));
  await p.see("[data-act=finding]");
  const at = await p.eval(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("[data-act=finding]")];
    return rows.find((r) => r.innerText.includes("工作") && r.innerText.includes("開發"))?.dataset.arg;
  });
  await p.click(`[data-act=finding][data-arg="${at}"]`);
  await p.click("[data-act=offer]");
  await p.see(level("/工作"));
  await p.shows("#p-nav", "書籤");
  expect(await p.filters()).toContain("rust");
  expect(await p.value("#query")).toBe("");
});

/// The catalog as another device writes it.
const SAVED_ELSEWHERE = `{"version":1,"tags":{},"queries":{"odd":{"v":2},"old":"rust -gone 開發/rust","place":{"in":"/開發","q":"rust","text":"範例"},"text":{"text":"範例"}}}`;

browserTest("the phone saves and opens saved queries, an older one too (D115, D134)", BOTH, async (p) => {
  await p.ready();
  await p.click(level("/開發"));
  await pick(p, "rust");
  await p.fill("#query", "範例");
  await saveAs(p, "mine");
  await p.until(() => window.fakeRaindrop.items().some((i) => i.link.endsWith("/tag-catalog")));
  const note = await p.eval(() => window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog")).note);
  expect(JSON.parse(note).queries.mine).toEqual({ q: "rust", in: "/開發", text: "範例" });
  const catalog = await p.eval(() => window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog"))._id);
  await p.elsewhere(catalog, { note: SAVED_ELSEWHERE });
  await p.load();
  await p.see(saved("place"));
  expect(await p.eval(() => document.querySelectorAll("[data-act=saved]").length)).toBe(3);
  await p.shows(saved("old"), "找不到：gone");
  const count = await p.text(`${saved("text")} .tabular-nums`);

  await p.click(saved("place"));
  await p.shows("#p-nav", "開發");
  await p.see(level("/開發/rust"));
  expect(await p.filters()).toBe('rust "範例"');

  // One without a place opens at root, in the switch's own setting.
  await p.click(tab("tree"));
  await p.click(saved("text"));
  await p.shows("#p-body", `含子 tag 共 ${count} 個書籤`);
  await p.see(level("/開發"));
  expect(await p.filters()).toBe('"範例"');

  // The terms the groups cannot say have only their ×.
  await p.click(saved("old"));
  await p.see(chip("rust"));
  expect(await p.filters()).toBe('rust -gone 開發/rust ""');
  expect(await p.has(chip("開發/rust"))).toBe(false);
  await p.click('#chips [data-act=term_drop]');
  await p.until(() => document.querySelectorAll("#chips [data-chip]").length === 2);
});

browserTest("the place and the filters go with the layout, both ways (D134)", { phone: true }, async (p) => {
  await p.ready();
  await p.click(level("/開發"));
  await pick(p, "rust");
  await p.fill("#query", "範例");
  await p.idle();
  await p.resize(1440, 900);
  await p.see("#side");
  expect(await p.filters()).toBe('rust "範例"');
  await p.shows("#head", "開發");
  // The desktop filters its Inbox; the phone does not.
  await p.click("[data-act=nav][data-arg=inbox]");
  await p.shows("#list", "沒有符合的書籤");
  await p.resize(390, 844);
  await p.see(`[data-row="${A}"]`);
  await p.resize(1440, 900);
  await p.see("#side");
  expect(await p.filters()).toBe('rust "範例"');
  await p.resize(390, 844);
  await p.click(tab("tree"));
  await p.see(level("/開發"));
  expect(await p.filters()).toBe('rust "範例"');
});

browserTest("the phone starts at root, and its tree tab comes back there (D146)", BOTH, async (p) => {
  await p.ready();
  await p.see(level("/開發"));
  await p.see(list(true));
  await p.click(level("/開發"));
  await p.see(level("/開發/rust"));
  await p.click(tab("tree"));
  await p.see(level("/工作"));
});
