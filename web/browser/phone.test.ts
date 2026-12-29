// The phone's main paths: its list, its edit sheet, its tag sheet and the add sheet.
import { expect } from "bun:test";
import { browserTest } from "./harness.ts";

const BOTH = { phone: true, engines: ["chrome" as const, "webkit" as const] };
const INBOX = "[data-act=tab][data-arg=inbox]";
const CONFIRM = "[role=dialog] [data-act=confirm]";
// The newest inbox bookmark, untagged.
const A = 1046;

browserTest("drills into a tag, lists what is under it, and goes back", BOTH, async (p) => {
  await p.ready();
  await p.click('[data-act=drill][data-arg="工作"]');
  await p.see('[data-act=drill][data-arg="工作/會議"]');
  expect(await p.has("[data-row]")).toBe(false);
  await p.click("[data-act=subtree][data-arg=on]");
  await p.until(() => document.querySelectorAll("[data-row]").length === 4);
  await p.click("[data-act=back]");
  await p.see('[data-act=drill][data-arg="閱讀"]');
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

browserTest("a saved query names its missing tag on both tabs (D115)", BOTH, async (p) => {
  const saved = '[data-act=saved][data-arg="mine"]';
  await p.ready();
  await p.click("[data-act=tab][data-arg=search]");
  await p.fill("#query", "rust -gone");
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.fill("#query", "");
  await p.see(saved);
  expect(await p.text(saved)).toContain("找不到：gone");
  await p.click("[data-act=tab][data-arg=tree]");
  await p.see('[data-act=drill][data-arg="工作"]');
  expect(await p.text(saved)).toContain("找不到：gone");
});

/// The catalog as another device writes it.
const SAVED_ELSEWHERE = `{"version":1,"tags":{},"queries":{"odd":{"v":2},"place":{"in":"開發","q":"rust","text":"範例"},"text":{"text":"範例"}}}`;

browserTest("the phone opens saved queries with a place or a text (D134)", BOTH, async (p) => {
  const saved = (name: string) => `[data-act=saved][data-arg="${name}"]`;
  await p.ready();
  await p.click("[data-act=tab][data-arg=search]");
  await p.fill("#query", "rust");
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(CONFIRM);
  await p.gone("[role=dialog]");
  await p.until(() => window.fakeRaindrop.items().some((i) => i.link.endsWith("/tag-catalog")));
  const catalog = await p.eval(() => window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog"))._id);
  await p.elsewhere(catalog, { note: SAVED_ELSEWHERE });
  await p.load();
  await p.see(saved("place"));
  expect(await p.eval(() => document.querySelectorAll("[data-act=saved]").length)).toBe(2);
  const count = await p.text(`${saved("text")} .tabular-nums`);

  // One with a place opens that level, under the row with its text.
  await p.click(saved("place"));
  await p.shows("#p-nav", "開發");
  await p.shows("#p-body", "文字：「範例」");
  expect(await p.value("#query")).toBe("rust");

  // Text alone: the results, not the keyword list; × takes the text off.
  await p.click("[data-act=tab][data-arg=tree]");
  await p.click("[data-act=tab][data-arg=tree]");
  await p.click(saved("text"));
  await p.see("#p-seg [data-act=search_as]");
  expect(await p.text("#p-seg")).toContain(count);
  await p.see("#p-body [data-act=row_more]");
  expect(await p.value("#query")).toBe("");
  await p.click("[data-act=clear_text]");
  await p.see("#p-body [data-act=keyword]");
});
