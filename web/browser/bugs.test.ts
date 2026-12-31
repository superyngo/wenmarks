// Bugs of the 2026-12-22 audit, each named by its BACKLOG row. Every test here fails on the release
// before its fix: `3e5eab6` for D82, D86 and D87, `5f7d2df` for D92-D95, `d4a47dc` for D97 and
// D103, `3d2ddee` for D99, D104 and D105, `43b3ad7` for D108, D111 and D112,
// `63df55f` for D109, D110 and D113, `f1e5271` for D116, `f634af7` for D120, `39b333b` for D125,
// `025c447` for D136, `3a7434a` for D137 and D138,
// `2b3da71` for D135 and D139, `2a5c982` for D140 and D141,
// `e5e862e` for D131 and D142,
// `13e88b8` for the others.
import { expect } from "bun:test";
import { browserTest, type Page } from "./harness.ts";

const INBOX = "[data-act=nav][data-arg=inbox]";
const row = (id: number) => `[data-act=row][data-arg="${id}"]`;
const DIALOG = "[role=dialog]";
const KEYWORD = (name: string) => `#keywords [data-act=keyword][data-arg="${name}"]`;
// The newest two bookmarks in the inbox.
const [A, B] = [1046, 1045];

async function edit(p: Page, id: number, title: string): Promise<void> {
  await p.click(row(id));
  await p.until((s) => document.querySelector<HTMLInputElement>("#edit-title")?.value === s, (await p.stored(id)).title);
  await p.fill("#edit-title", title);
  await p.click("[data-act=save_edit]");
}

browserTest("D82: a save keeps the field another device changed", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.fill("#edit-title", "here");
  await p.elsewhere(A, { note: "there" });
  await p.click("[data-act=save_edit]");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "here", A);
  expect((await p.stored(A)).note).toBe("there");
});

browserTest("D84: a first pull that lost its connection goes on, and nothing is edited before it ends", {
  engines: ["chrome", "webkit"],
  seed: 120,
  rule: (_, path, q) => (path === "/raindrops/0" && q.page === "1" && !sessionStorage.getItem("cut")
    ? (sessionStorage.setItem("cut", "1"), "net")
    : undefined),
}, async (p) => {
  const pages = async () => (await p.calls("GET /raindrops/0")).map((c) => new URLSearchParams(c.path.split("?")[1]).get("page"));
  await p.until(() => sessionStorage.getItem("cut"));
  await p.idle();
  expect(await pages()).toEqual(["0"]);
  expect(await p.has("[draggable=true]")).toBe(false);
  await p.advance(31_000);
  await p.ready();
  expect(await pages()).toEqual(["0", "1", "2"]);
});

browserTest("D86: a cancelled tag drag does not move the tag when text is dragged later", {}, async (p) => {
  await p.ready();
  await p.drag('[data-act=tag][data-arg="/工作"]', '[data-act=tag][data-arg="/開發"]', true);
  // Text dragged from the page, onto a tag.
  await p.eval(() => getSelection()?.selectAllChildren(document.querySelector("#status") as Element));
  await p.drag("#status", '[data-act=tag][data-arg="/閱讀"]');
  await p.settle();
  expect(await p.writes()).toEqual([]);
  // The same drag without the cancel does move it.
  await p.drag('[data-act=tag][data-arg="/工作"]', '[data-act=tag][data-arg="/開發"]');
  await p.until(() => document.querySelector('[data-act=tag][data-arg="/工作"]') === null);
});

browserTest("D87: a request without an answer fails after 30 s and the next one goes out", {
  engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  await p.click("[data-act=nav][data-arg=settings]");
  await p.rule(() => {
    sessionStorage.setItem("hung", "1");
    return "hang";
  });
  const before = (await p.calls("GET")).length;
  await p.click("[data-act=sync_now]");
  await p.until(() => sessionStorage.getItem("hung"));
  await p.rule(null);
  await p.advance(31_000);
  await p.idle();
  await p.click("[data-act=sync_now]");
  await p.until((n) => window.fakeRaindrop.log.length > n, before);
});

browserTest("D88: when two batches stop, each dialog retries its own", {}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  // Both saves are queued before the first one fails.
  await p.rule(async (method) => {
    if (method !== "PUT") return undefined;
    while (!sessionStorage.getItem("go")) await new Promise((r) => setTimeout(r, 10));
    return 500;
  });
  await edit(p, A, "first");
  // Until it is saved the typed title holds the cursor on its row; Esc in the field lets go of it.
  await p.click("#edit-title");
  await p.press("Escape");
  await edit(p, B, "second");
  await p.eval(() => sessionStorage.setItem("go", "1"));
  await p.see(DIALOG);
  await p.idle();
  await p.rule(null);
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.idle();
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((a, b) => {
    const title = (id: number) => window.fakeRaindrop.items().find((i) => i._id === id).title;
    return title(a) === "first" && title(b) === "second";
  }, A, B);
});

for (const phone of [false, true]) {
  browserTest("D89: a key typed as a stopped-batch dialog opens does not answer it", {
    phone,
    engines: ["chrome", "webkit"],
  }, async (p) => {
    await p.ready();
    if (phone) {
      await p.click("[data-act=tab][data-arg=inbox]");
      await p.click(`[data-act=row_more][data-arg="${A}"]`);
      await p.click("[data-act=pmenu][data-arg=edit]");
      await p.fill("#p-edit-title", "typed");
    } else {
      await p.click(INBOX);
      await p.click(row(A));
      await p.fill("#edit-title", "typed");
    }
    await p.rule((method) => (method === "PUT" ? 500 : undefined));
    await p.click("[data-act=save_edit]");
    await p.until(() => document.querySelector("[role=dialog] [data-act=dismiss]"));
    await p.idle();
    // WebKit sends no `keydown` for Enter.
    for (const key of ["Space", "Enter", "Escape"]) await p.press(key);
    await p.settle();
    await p.rule(null);
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "typed", A);
  });
}

browserTest("D90: a lost tag catalog asks once and is rebuilt once", {}, async (p) => {
  const CATALOG = "https://wenmarks.invalid/tag-catalog";
  const catalogs = () =>
    p.eval((l) => window.fakeRaindrop.items().filter((i) => i.link === l && i.collectionId !== -99).map((i) => i._id), CATALOG);
  await p.ready();
  await p.click("[data-act=new_tag]");
  await p.fill("#dialog-input", "新標籤");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((l) => window.fakeRaindrop.items().some((i) => i.link === l), CATALOG);
  await p.gone(DIALOG);
  await p.idle();
  const trash = { collection: { $ref: "collections", $id: -99, oid: -99 }, collectionId: -99 };
  await p.elsewhere((await catalogs())[0], { ...trash, lastUpdate: new Date().toISOString() });
  await p.click("[data-act=nav][data-arg=settings]");
  for (let i = 0; i < 3; i++) {
    // From the page: the dialog covers the button, as when the 5-minute sync runs behind it.
    await p.eval(() => document.querySelector<HTMLElement>("[data-act=sync_now]")?.click());
    await p.idle();
  }
  let asked = 0;
  while (await p.has(DIALOG)) {
    asked++;
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.idle();
  }
  expect(asked).toBe(1);
  expect((await catalogs()).length).toBe(1);
});

browserTest("D91: a sync that returns an older record does not undo a newer edit", {
  engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await edit(p, A, "newer");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "newer", A);
  const at = Date.parse((await p.stored(A)).lastUpdate);
  const sync = async () => {
    // 立即同步 does nothing while a sync runs, and WebKit's own focus starts one.
    await p.idle();
    const n = (await p.calls("GET /raindrops/0")).length;
    await p.click("[data-act=nav][data-arg=settings]");
    await p.click("[data-act=sync_now]");
    await p.until((c) => window.fakeRaindrop.log.filter((l) => l.path.startsWith("/raindrops/0")).length > c, n);
    await p.idle();
    await p.click(INBOX);
    return p.text(row(A));
  };
  await p.elsewhere(A, { title: "older", lastUpdate: new Date(at - 1_000).toISOString() });
  expect(await sync()).toContain("newer");
  await p.elsewhere(A, { title: "newest", lastUpdate: new Date(at + 60_000).toISOString() });
  expect(await sync()).toContain("newest");
});

const TAG = (path: string) => `#side [data-act=tag][data-arg="${path}"]`;
const rightClick = (p: Page, selector: string) =>
  p.eval((s) => {
    const el = document.querySelector(s) as Element;
    const { x, y } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x + 20, clientY: y + 8 }));
  }, selector);

for (const form of ["rename", "create", "describe", "query", "add"]) {
  browserTest(`D92: ${form} confirmed offline keeps the form, and goes through once online`, {}, async (p) => {
    const field = form === "add" ? "#add-link" : "#dialog-input";
    await p.ready();
    if (form === "add") await p.click("[data-act=open_add]");
    else if (form === "query") {
      await p.click(KEYWORD("rust"));
      await p.click("[data-act=save_query]");
    } else {
      await p.click(TAG("/閱讀"));
      await rightClick(p, TAG("/閱讀"));
      await p.click(`[data-act=menu][data-arg=${form}]`);
    }
    await p.fill(field, "https://example.org/typed".slice(form === "add" ? 0 : 20));
    const typed = await p.value(field);
    await p.offline(true);
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.settle();
    expect(await p.value(field)).toBe(typed);
    expect(await p.writes()).toEqual([]);
    await p.offline(false);
    await p.idle();
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.gone(field);
    // A rename asks first when it changes many bookmarks.
    if (await p.has(`${DIALOG} [data-act=confirm]`)) await p.click(`${DIALOG} [data-act=confirm]`);
    await p.until(() => window.fakeRaindrop.log.some((c) => c.method !== "GET"));
  });
}

browserTest("D92: a description the core refuses stays in its form", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(TAG("/閱讀"));
  await rightClick(p, TAG("/閱讀"));
  await p.click("[data-act=menu][data-arg=describe]");
  await p.see("#dialog-input");
  await p.eval(() => ((document.querySelector("#dialog-input") as HTMLInputElement).value = "字".repeat(12_000)));
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.settle();
  expect((await p.value("#dialog-input")).length).toBe(12_000);
});

browserTest("D92: a tag picked offline stays in the picker", {}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.press("t");
  await p.see("#picker-input");
  await p.type("閱讀");
  await p.offline(true);
  await p.press("Enter");
  await p.settle();
  expect(await p.value("#picker-input")).toBe("閱讀");
  await p.offline(false);
  await p.ready();
  await p.press("Enter");
  await p.gone("#picker-input");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).tags.includes("/閱讀"), A);
});

// Each tries to leave a bookmark whose typed title is not saved; 工作 lists its bookmarks and has child tags.
const LEAVE: Record<string, (p: Page) => Promise<unknown>> = {
  "a right-click on another tag": (p) => rightClick(p, TAG("/閱讀")),
  "a search": async (p) => {
    await p.fill("#query", "zzz");
    await p.idle();
    await p.press("Enter");
  },
  "an arrow key in the tree": (p) => p.press("ArrowDown"),
  "只列這層": (p) => p.click("[data-act=subtree][data-arg=off]"),
};
for (const [how, leave] of Object.entries(LEAVE)) {
  browserTest(`D93: ${how} does not drop an unsaved edit`, {}, async (p) => {
    await p.ready();
    await p.click(TAG("/工作"));
    await p.click("[data-act=subtree][data-arg=on]");
    await p.fill("#edit-title", "typed");
    await p.eval(() => (document.activeElement as HTMLElement).blur());
    const head = await p.text("#head");
    await leave(p);
    await p.settle();
    expect(await p.value("#edit-title")).toBe("typed");
    expect(await p.text("#head")).toBe(head);
    await p.shows("#toasts", "有未儲存的修改");
    // Given up, the way is free.
    await p.click("#edit-title");
    await p.press("Escape");
    // The first click clears the place, the second selects it again.
    await p.click(TAG("/工作"));
    await p.click(TAG("/工作"));
    await leave(p);
    await p.until((h) => document.querySelector<HTMLElement>("#head")?.innerText !== h, head);
  });
}

browserTest("D93: a folder row does not drop an unsaved edit", {}, async (p) => {
  await p.ready();
  // A bookmark at 工作 itself, so it is listed below the folder rows.
  await p.elsewhere(A, { tags: ["/工作"], collectionId: -1, lastUpdate: new Date(Date.now() + 60_000).toISOString() });
  await p.click("[data-act=nav][data-arg=settings]");
  await p.click("[data-act=sync_now]");
  await p.idle();
  await p.click(TAG("/工作"));
  await p.click(row(A));
  await p.fill("#edit-title", "typed");
  await p.click("#list [data-act=folder]");
  await p.settle();
  expect(await p.value("#edit-title")).toBe("typed");
  await rightClick(p, "#list [data-act=folder]");
  await p.settle();
  expect(await p.value("#edit-title")).toBe("typed");
});

browserTest("D93: an unsaved edit stays through a lost connection and is saved after it", {}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.fill("#edit-title", "typed");
  await p.offline(true);
  await p.press("Enter");
  await p.settle();
  expect(await p.value("#edit-title")).toBe("typed");
  expect(await p.writes()).toEqual([]);
  await p.offline(false);
  await p.ready();
  await p.click("[data-act=save_edit]");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "typed", A);
});

browserTest("D93: a narrowed window and a new language wait for an unsaved edit", {}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.fill("#edit-title", "typed");
  await p.resize(600, 900);
  await p.eval(() => {
    Object.defineProperty(navigator, "languages", { value: ["en"], configurable: true });
    dispatchEvent(new Event("languagechange"));
  });
  await p.settle();
  expect(await p.value("#edit-title")).toBe("typed");
  await p.click("[data-act=save_edit]");
  await p.see("[data-act=tab]");
  expect(await p.text("[data-act=tab][data-arg=inbox]")).toContain("Inbox");
  expect((await p.stored(A)).title).toBe("typed");
});

browserTest("D93: a turned phone keeps the edit sheet and the add form while they hold text", { phone: true }, async (p) => {
  await p.ready();
  await p.click("[data-act=tab][data-arg=inbox]");
  await p.click(`[data-act=row_more][data-arg="${A}"]`);
  await p.click("[data-act=pmenu][data-arg=edit]");
  await p.fill("#p-edit-title", "typed");
  await p.resize(844, 390);
  await p.settle();
  expect(await p.value("#p-edit-title")).toBe("typed");
  await p.click("[data-act=save_edit]");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "typed", A);
  await p.see("#side");
  await p.resize(390, 844);
  await p.click("[data-act=tab][data-arg=tree]");
  await p.click("[data-act=open_add]");
  await p.fill("#add-link", "https://example.org/typed");
  await p.resize(844, 390);
  await p.settle();
  expect(await p.value("#add-link")).toBe("https://example.org/typed");
  await p.click(`${DIALOG} [data-act=dismiss]`);
  await p.see("#side");
});

browserTest("D94: leaving is asked about while text is unsaved or a batch is not done", { engines: ["chrome", "webkit"] }, async (p) => {
  const asks = () => p.eval(() => !dispatchEvent(new Event("beforeunload", { cancelable: true })));
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  expect(await asks()).toBe(false);
  await p.fill("#edit-title", "typed");
  expect(await asks()).toBe(true);
  await p.eval(() => {
    const f = document.querySelector("#edit-title") as HTMLInputElement;
    f.value = f.defaultValue;
  });
  expect(await asks()).toBe(false);
  // A delete that waits for its answer, then stops.
  await p.rule(async (method) => {
    if (method !== "DELETE") return undefined;
    while (!sessionStorage.getItem("go")) await new Promise((r) => setTimeout(r, 10));
    return 500;
  });
  await p.click("[data-act=delete_selected]");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until(() => !dispatchEvent(new Event("beforeunload", { cancelable: true })));
  await p.eval(() => sessionStorage.setItem("go", "1"));
  await p.see(DIALOG);
  expect(await asks()).toBe(true);
  await p.rule(null);
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((id) => !window.fakeRaindrop.items().some((i) => i._id === id && i.collectionId !== -99), A);
  await p.until(() => dispatchEvent(new Event("beforeunload", { cancelable: true })));
});

for (const [what, broken] of Object.entries({
  "app.js": { missOnce: "/app.js" },
  "the wasm": { missOnce: "/wenmarks_ffi_bg.wasm" },
  "IndexedDB": { noDatabaseOnce: true },
})) {
  browserTest(`D95: a start without ${what} says so, and its button starts the app`, {
    engines: ["chrome", "webkit"],
    ...broken,
  }, async (p) => {
    await p.see("[role=alert] button");
    expect(await p.text("[role=alert] h1")).toContain("wenmarks");
    expect(await p.text("[role=alert] p:nth-of-type(2)")).not.toBe("");
    await p.click("[role=alert] button");
    await p.ready();
  });
}

/// Opens bookmark A for editing: the detail panel, or the phone's edit sheet.
async function openEdit(p: Page, phone: boolean): Promise<void> {
  if (!phone) {
    await p.click(INBOX);
    await p.click(row(A));
    await p.see("#edit-title");
    return;
  }
  await p.click("[data-act=tab][data-arg=inbox]");
  await p.click(`[data-act=row_more][data-arg="${A}"]`);
  await p.click("[data-act=pmenu][data-arg=edit]");
  await p.see("#p-edit-title");
}

/// Another device changes A, and this one hears of it on coming back to the window. A focus during a
/// delta is ignored, and WebKit sends one of its own: focus until a delta read all after the change (D106).
async function heard(p: Page, changes: Record<string, unknown>): Promise<void> {
  await p.elsewhere(A, { lastUpdate: await p.eval(() => new Date(Date.now() + 5000).toISOString()), ...changes });
  const before = (await p.calls("")).length;
  await p.until((n) => {
    const paths = window.fakeRaindrop.log.slice(n).map((c) => c.path);
    const start = paths.findIndex((path) => path.startsWith("/raindrops/0?search"));
    if (start < 0) dispatchEvent(new Event("focus"));
    return start >= 0 && paths.slice(start).some((path) => path.startsWith("/raindrops/-99?search"));
  }, before);
  await p.idle();
}

for (const phone of [false, true]) {
  const [form, at] = phone ? ["the edit sheet", "#p-edit"] : ["the detail panel", "#edit"];
  const engines = { engines: ["chrome", "webkit"] as ("chrome" | "webkit")[], phone };
  for (const focused of [true, false]) {
    browserTest(`D103: ${form} keeps typed text ${focused ? "being typed" : "left in its field"} and says it changed elsewhere`, engines, async (p) => {
      await p.ready();
      await openEdit(p, phone);
      await p.fill(`${at}-title`, "typed");
      if (!focused) await p.eval((s) => document.querySelector<HTMLElement>(s)?.focus(), `${at}-note`);
      await heard(p, { title: "there", note: "their note" });
      expect(await p.value(`${at}-title`)).toBe("typed");
      expect(await p.value(`${at}-note`)).toBe("their note");
      expect(await p.text("#toasts")).toContain("你打的字還在");
      expect(await p.text("#toasts")).not.toContain("沒有儲存");
      expect((await p.stored(A)).title).toBe("there");
      // Saved on purpose, the typed text wins and nothing more is said.
      await p.click("[data-act=save_edit]");
      await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "typed", A);
      expect((await p.stored(A)).note).toBe("their note");
    });
  }

  browserTest(`D103: ${form} says so when its bookmark is deleted elsewhere while text is unsaved`, engines, async (p) => {
    await p.ready();
    await openEdit(p, phone);
    await p.fill(`${at}-title`, "typed");
    await heard(p, { collection: { $id: -99 }, collectionId: -99 });
    expect(await p.value(`${at}-title`)).not.toBe("typed");
    expect(await p.text("#toasts")).toContain("剛才的修改沒有儲存");
    expect(await p.writes()).toEqual([]);
  });

  browserTest(`D103: ${form} says nothing after its own save`, engines, async (p) => {
    await p.ready();
    await openEdit(p, phone);
    // The core trims both, so the saved values differ from the typed ones.
    await p.fill(`${at}-title`, " typed ");
    await p.fill(`${at}-link`, " https://example.org/typed ");
    await p.click("[data-act=save_edit]");
    await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "typed", A);
    await p.idle();
    expect((await p.stored(A)).link).toBe("https://example.org/typed");
    expect(await p.text("#toasts")).not.toMatch(/你打的字還在|沒有儲存/);
    if (!phone) expect(await p.value("#edit-title")).toBe("typed");
  });
}

browserTest("D103: text typed on after a save stays, without a word about elsewhere", {}, async (p) => {
  await p.ready();
  await openEdit(p, false);
  await p.fill("#edit-title", "first");
  await p.rule(async (method) => {
    while (method === "PUT" && !sessionStorage.getItem("go")) await new Promise((r) => setTimeout(r, 10));
    return undefined;
  });
  await p.click("[data-act=save_edit]");
  await p.fill("#edit-title", "second");
  await p.eval(() => sessionStorage.setItem("go", "1"));
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "first", A);
  await p.idle();
  expect(await p.value("#edit-title")).toBe("second");
  expect(await p.text("#toasts")).not.toMatch(/你打的字還在|沒有儲存/);
});

/// Another device deletes a bookmark and empties the trash: no listing names it any more.
const goneForGood = (p: Page, id: number) =>
  p.eval((n) => {
    const db = JSON.parse(localStorage.getItem("fake-raindrop") ?? "");
    db.items = db.items.filter((i: { _id: number }) => i._id !== n);
    localStorage.setItem("fake-raindrop", JSON.stringify(db));
  }, id);

browserTest("D97: a tab left open drops a bookmark deleted for good, once a day", { engines: ["chrome", "webkit"] }, async (p) => {
  const listings = async () => (await p.calls("GET /raindrops/0")).filter((c) => !c.path.includes("search")).length;
  const back = async () => {
    await p.eval(() => void dispatchEvent(new Event("focus")));
    await p.idle();
  };
  await p.ready();
  await p.click(INBOX);
  await p.see(row(A));
  await p.idle();
  await goneForGood(p, A);
  // Counted first: the 5-minute sync comes due with the day and may check right away.
  const before = await listings();
  await p.advance(86_400_000);
  await back();
  await p.until((s) => document.querySelector(s) === null, row(A));
  await back();
  expect(await listings()).toBe(before + 1);
});

browserTest("D97: a delete goes on past a bookmark deleted for good elsewhere", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await goneForGood(p, B);
  for (const id of [B, 1044]) await p.click(row(id), ["Meta"]);
  await p.click("[data-act=delete_selected]");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((s) => document.querySelector(s) === null, row(1044));
  await p.idle();
  expect(await p.has(DIALOG)).toBe(false);
  expect((await p.calls("DELETE")).map((c) => c.status)).toEqual([200, 200]);
  expect(await p.text("#toasts")).toContain("1 個書籤已在別處永久刪除，已略過。");
});

/// Where the fake account holds a bookmark; undefined when it is gone for good.
const collectionOf = (p: Page, id: number) =>
  p.eval((n) => window.fakeRaindrop.items().find((i) => i._id === n)?.collectionId, id);

browserTest("D107: a retried delete leaves the bookmark in the trash while the search lags", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.eval(() => window.fakeRaindrop.lag());
  await p.rule((method) => (method === "DELETE" ? "lost" : undefined));
  await p.click("[data-act=delete_selected]");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id)?.collectionId === -99, A);
  await p.until((d) => document.querySelector(`${d} [data-act=dismiss]`) !== null, DIALOG);
  await p.idle();
  await p.rule(null);
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((s) => document.querySelector(s) === null, row(A));
  await p.idle();
  expect(await collectionOf(p, A)).toBe(-99);
  expect(await p.has(DIALOG)).toBe(false);
});

browserTest("D107: a delete leaves a bookmark another device just moved to the trash", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await p.eval((id) => {
    window.fakeRaindrop.lag();
    const db = JSON.parse(localStorage.getItem("fake-raindrop") ?? "");
    db.items.find((i: { _id: number }) => i._id === id).collectionId = -99;
    db.items.find((i: { _id: number }) => i._id === id).collection.$id = -99;
    localStorage.setItem("fake-raindrop", JSON.stringify(db));
  }, A);
  await p.click("[data-act=delete_selected]");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((s) => document.querySelector(s) === null, row(A));
  await p.idle();
  expect(await collectionOf(p, A)).toBe(-99);
});

const tagsOf = async (p: Page, id: number): Promise<string[]> => (await p.stored(id)).tags;
const tagged = (p: Page, id: number, tag: string) =>
  p.until((n, t) => window.fakeRaindrop.items().find((i) => i._id === n).tags.includes(t), id, tag);

browserTest("D111: a deleted bookmark stays away while the search lags, also after a reload", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await edit(p, A, "changed today");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "changed today", A);
  await p.idle();
  await p.eval(() => window.fakeRaindrop.lag(true));
  await p.click("[data-act=delete_selected]");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.gone(row(A));
  await p.idle();
  const n = (await p.calls("GET /raindrops/-99")).length;
  await p.advance(301_000);
  await p.until((c) => window.fakeRaindrop.log.filter((l) => l.path.startsWith("/raindrops/-99")).length > c, n);
  await p.idle();
  expect(await p.has(row(A))).toBe(false);
  await p.load();
  await p.ready();
  await p.until(() => window.fakeRaindrop.log.some((l) => l.path.startsWith("/raindrops/-99")));
  await p.idle();
  await p.click(INBOX);
  await p.see(row(B));
  expect(await p.has(row(A))).toBe(false);
});

browserTest("D108: a tag added by a bulk call stays after a reload while the search lags", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await edit(p, A, "changed today");
  await p.until((id) => window.fakeRaindrop.items().find((i) => i._id === id).title === "changed today", A);
  await p.idle();
  await p.eval(() => window.fakeRaindrop.lag(true));
  await p.press("t");
  await p.see("#picker-input");
  await p.type("閱讀");
  await p.click("#picker-options [data-act=pick]");
  await tagged(p, A, "/閱讀");
  await p.gone(row(A));
  await p.idle();
  await p.load();
  await p.ready();
  await p.until(() => window.fakeRaindrop.log.some((l) => l.path.startsWith("/raindrops/-99")));
  await p.idle();
  await p.click(INBOX);
  await p.see(row(B));
  expect(await p.has(row(A))).toBe(false);
});

browserTest("D112: removing a tag keeps the one another device just set while the search lags", {}, async (p) => {
  await p.ready();
  await p.click(INBOX);
  for (const id of [A, B]) {
    await p.drag(row(id), TAG("/閱讀"));
    await tagged(p, id, "/閱讀");
    await p.gone(row(id));
  }
  await p.click(TAG("/閱讀"));
  await p.click(row(A));
  await p.see("[data-act=remove_selected]");
  await p.eval(() => window.fakeRaindrop.lag());
  await p.elsewhere(A, { tags: ["/閱讀", "phone"], lastUpdate: new Date().toISOString() });
  await p.click("[data-act=remove_selected]");
  await p.until((id) => !window.fakeRaindrop.items().find((i) => i._id === id).tags.includes("/閱讀"), A);
  expect(await tagsOf(p, A)).toEqual(["phone"]);
});

browserTest("D110: a retried add makes no second bookmark while the search lags", { engines: ["chrome", "webkit"] }, async (p) => {
  const link = "https://example.org/new";
  const copies = () => p.eval((l) => window.fakeRaindrop.items().filter((i) => i.link === l).length, link);
  await p.ready();
  await p.eval(() => window.fakeRaindrop.lag());
  await p.rule((method, path) => (method === "POST" && path === "/raindrop" ? "lost" : undefined));
  await p.click("[data-act=open_add]");
  await p.fill("#add-link", link);
  await p.fill("#add-title", "added");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until((d) => document.querySelector(`${d} [data-act=dismiss]`) !== null, DIALOG);
  await p.idle();
  expect(await copies()).toBe(1);
  await p.rule(null);
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.gone(DIALOG);
  await p.click(INBOX);
  await p.until(() => document.querySelector<HTMLElement>("#list")?.innerText.includes("added"));
  await p.idle();
  expect(await copies()).toBe(1);
});

/// Adds a bookmark whose reply waits until `reply` is called.
async function addHeld(p: Page): Promise<() => Promise<void>> {
  await p.ready();
  await p.rule(async (method) => {
    if (method === "POST") sessionStorage.setItem("asked", "1");
    while (method === "POST" && !sessionStorage.getItem("go")) await new Promise((r) => setTimeout(r, 10));
    return undefined;
  });
  await p.click("[data-act=open_add]");
  await p.fill("#add-link", "https://example.org/new");
  await p.fill("#add-title", "added");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.gone(DIALOG);
  await p.until(() => sessionStorage.getItem("asked"));
  return () => p.eval(() => sessionStorage.setItem("go", "1"));
}

const inboxCount = (p: Page) => p.text(INBOX);

browserTest("D116: a slow click is not lost when a reply comes during it", {}, async (p) => {
  const reply = await addHeld(p);
  const before = await inboxCount(p);
  await p.clickSlowly(INBOX, async () => {
    await reply();
    await p.idle();
  });
  await p.until(() => document.querySelector<HTMLElement>("#list")?.innerText.includes("added"));
  expect(await inboxCount(p)).not.toBe(before);
});

browserTest("D116: a press that never ends does not hold up what a reply shows", {}, async (p) => {
  const reply = await addHeld(p);
  const before = await inboxCount(p);
  const send = (type: string, init: MouseEventInit) =>
    p.eval((t, i) => void document.body.dispatchEvent(new MouseEvent(t, { bubbles: true, ...i })), type, init);
  await send("mousedown", { button: 0, buttons: 1 });
  await reply();
  await p.idle();
  await send("mousemove", { buttons: 1 });
  await p.settle();
  expect(await inboxCount(p)).toBe(before);
  // A right press in between changes nothing.
  await send("mousedown", { button: 2, buttons: 2 });
  await send("mousemove", { buttons: 0 });
  await p.until((s, b) => document.querySelector<HTMLElement>(s)?.innerText !== b, INBOX, before);
});

// The wait is a 429 on the write, or the host's own after a read that was the last call allowed.
for (const [how, rule] of [
  ["a 429", (m: string) => {
    if ((m !== "DELETE" && m !== "PUT") || sessionStorage.getItem("cut")) return undefined;
    sessionStorage.setItem("cut", "1");
    return { retryIn: 60 };
  }],
  ["the last call allowed", (m: string, path: string) => {
    if (m !== "GET" || !path.startsWith("/raindrop/") || sessionStorage.getItem("cut")) return undefined;
    sessionStorage.setItem("cut", "1");
    return { spent: 60 };
  }],
] as const) {
  browserTest(`D113: a delete that waited after ${how} leaves what another device trashed`, { engines: ["chrome", "webkit"] }, async (p) => {
    await p.ready();
    await p.click(INBOX);
    await p.click(row(A));
    await p.rule(rule);
    await p.click("[data-act=delete_selected]");
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.until(() => sessionStorage.getItem("cut"));
    await p.idle();
    await p.elsewhere(A, { collectionId: -99, collection: { $id: -99 }, lastUpdate: new Date().toISOString() });
    await p.advance(62_000);
    await p.gone(row(A));
    await p.idle();
    expect(await collectionOf(p, A)).toBe(-99);
  });

  browserTest(`D109, D113: a new tag that waited after ${how} keeps the one another device made`, { engines: ["chrome", "webkit"] }, async (p) => {
    const create = async (name: string) => {
      await p.click("[data-act=new_tag]");
      await p.fill("#dialog-input", name);
      await p.click(`${DIALOG} [data-act=confirm]`);
      await p.gone(DIALOG);
    };
    const catalog = () => p.eval(() => window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog")));
    await p.ready();
    await create("一");
    await p.see(TAG("/一"));
    await p.idle();
    await p.rule(rule);
    await create("二");
    await p.until(() => sessionStorage.getItem("cut"));
    await p.idle();
    const { _id, note } = await catalog();
    const there = JSON.parse(note);
    there.tags["三"] = {};
    await p.elsewhere(_id, { note: JSON.stringify(there), lastUpdate: new Date().toISOString() });
    await p.advance(62_000);
    await p.see(TAG("/二"));
    expect(Object.keys(JSON.parse((await catalog()).note).tags).sort()).toEqual(["/一", "三", "/二"].sort());
  });
}

browserTest("D97: an edit of a bookmark deleted for good elsewhere says it was not saved", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.click(row(A));
  await goneForGood(p, A);
  await p.fill("#edit-title", "typed");
  await p.click("[data-act=save_edit]");
  await p.until((s) => document.querySelector(s) === null, row(A));
  expect(await p.has(DIALOG)).toBe(false);
  expect(await p.text("#toasts")).toContain("這個書籤已在別處永久刪除，修改沒有儲存。");
});

const inBox = (p: Page) => p.eval(() => document.activeElement?.id === "query");

browserTest("D105: the first click out of the search box opens the tag or selects the bookmark", {
  engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  await p.click(TAG("/工作"));
  await p.click("#query");
  await p.idle();
  expect(await inBox(p)).toBe(true);
  await p.click(TAG("/開發"));
  await p.shows("#head", "開發");
  await p.click(INBOX);
  await p.click(row(A));
  await p.click("#query");
  await p.idle();
  expect(await inBox(p)).toBe(true);
  await p.click(row(B));
  await p.until((title) => document.querySelector<HTMLInputElement>("#edit-title")?.value === title, (await p.stored(B)).title);
});

browserTest("D105: a tag is dragged straight out of the search box", {}, async (p) => {
  await p.ready();
  await p.click(TAG("/工作"));
  await p.click("#query");
  await p.idle();
  expect(await inBox(p)).toBe(true);
  await p.drag(TAG("/工作"), TAG("/開發"));
  await p.see(TAG("/開發/工作"));
});

// Real clicks and keys here come well within the 200 ms the search box waits.
const QUERY = "#query";
const tab = (name: string) => `[data-act=tab][data-arg=${name}]`;
const D99 = { engines: ["chrome", "webkit"] as ("chrome" | "webkit")[] };

browserTest("D99: text typed in the search box is searched for when the box is left at once", D99, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await p.fill(QUERY, "deno");
  await p.click("#status");
  expect(await p.value(QUERY)).toBe("deno");
  await p.gone(row(A - 1));
  expect(await p.value(QUERY)).toBe("deno");
  // The ✕ and Esc still win over text that has not run.
  await p.fill(QUERY, "rust");
  await p.click("#query-clear");
  await p.settle();
  expect(await p.value(QUERY)).toBe("");
  await p.see(row(A));
  await p.fill(QUERY, "nowhere");
  await p.press("Escape");
  await p.settle();
  expect(await p.value(QUERY)).toBe("");
  await p.fill(QUERY, "rust");
  await p.click("#status");
  // Outside the box, the first Esc only drops the row highlight (D78).
  await p.press("Escape");
  await p.press("Escape");
  await p.settle();
  expect(await p.value(QUERY)).toBe("");
  await p.see(row(A));
});

browserTest("D99: a tag clicked right after typing opens with the search", D99, async (p) => {
  await p.ready();
  await p.click(TAG("/開發"));
  // The first tag, which the search leaves in its place.
  await p.fill(QUERY, "範例");
  await p.click(TAG("/工作"));
  await p.idle();
  expect(await p.text("#head")).toContain("工作");
  expect(await p.value(QUERY)).toBe("範例");
});

browserTest("D99: opening a saved query wins over typed text", D99, async (p) => {
  await p.ready();
  await p.click(KEYWORD("rust"));
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click(`${DIALOG} [data-act=confirm]`);
  await p.until(() => window.fakeRaindrop.items().some((i) => i.link.endsWith("/tag-catalog")));
  const note = await p.eval(() => window.fakeRaindrop.items().find((i) => i.link.endsWith("/tag-catalog")).note);
  expect(JSON.parse(note).queries).toEqual({ mine: "rust" });
  await p.gone(DIALOG);
  await p.click("[data-act=toggle_section][data-arg=saved]");
  await p.click(KEYWORD("web"));
  await p.fill(QUERY, "typed");
  await p.click('[data-act=saved][data-arg="mine"]');
  await p.idle();
  expect(await p.filters()).toBe('rust ""');
});

browserTest("D99: the phone keeps a search typed right before another tab or a keyword", { ...D99, phone: true }, async (p) => {
  await p.ready();
  await p.fill(QUERY, "css");
  await p.click(tab("inbox"));
  await p.idle();
  // The other tab lists everything.
  await p.see(`[data-act=row_more][data-arg="${A}"]`);
  await p.click(tab("tree"));
  await p.idle();
  expect(await p.value(QUERY)).toBe("css");
  await p.fill(QUERY, "範例");
  await p.click("[data-act=keyword_sheet]");
  await p.click('#keyword-sheet [data-act=keyword][data-arg="開發"]');
  await p.idle();
  expect(await p.filters()).toBe('開發 "範例"');
});

browserTest("D99: a slow click right after typing is not lost when the search runs during it", {}, async (p) => {
  await p.ready();
  await p.click(TAG("/開發"));
  await p.fill(QUERY, "範例");
  await p.clickSlowly(TAG("/工作"), () => p.idle());
  await p.idle();
  expect(await p.text("#head")).toContain("工作");
  expect(await p.value(QUERY)).toBe("範例");
  // A press that never ends, as after a drag whose source left the page, does not hold up a search.
  await p.eval(() => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  await p.fill(QUERY, "nowhere");
  await p.gone(TAG("/閱讀"));
});

for (const rebuilt of [false, true]) {
  const how = rebuilt ? "rebuilt by another device is used" : "deleted for good is rebuilt once";
  browserTest(`D104: a tag catalog ${how}`, { engines: ["chrome", "webkit"] }, async (p) => {
    const notes = () =>
      p.eval(() => window.fakeRaindrop.items().filter((i) => i.link.endsWith("/tag-catalog")).map((i) => [i._id, Object.keys(JSON.parse(i.note).tags)]));
    const create = async (name: string) => {
      await p.click("[data-act=new_tag]");
      await p.fill("#dialog-input", name);
      await p.click(`${DIALOG} [data-act=confirm]`);
    };
    await p.ready();
    await create("一");
    await p.see(TAG("/一"));
    await p.gone(DIALOG);
    await p.idle();
    await p.eval((again) => {
      const db = JSON.parse(localStorage.getItem("fake-raindrop") as string);
      const old = db.items.find((i: any) => i.link.endsWith("/tag-catalog"));
      db.items = db.items.filter((i: any) => i !== old);
      if (again) db.items.push({ ...old, _id: 9001, lastUpdate: new Date().toISOString() });
      localStorage.setItem("fake-raindrop", JSON.stringify(db));
    }, rebuilt);
    await create("二");
    // The next question or the end, however long the request pace takes.
    const next = () => p.until((d, t) => document.querySelector(d) !== null || document.querySelector(t) !== null, DIALOG, TAG("/二"));
    await next();
    let asked = 0;
    for (; asked < 5 && await p.has(DIALOG); asked++) {
      await p.click(`${DIALOG} [data-act=confirm]`);
      await next();
    }
    await p.see(TAG("/二"));
    await p.idle();
    const now = await notes();
    expect(now.length).toBe(1);
    expect(now[0][1].sort()).toEqual(["/一", "/二"]);
    // Gone: the stopped batch, the rebuild, the batch again. Rebuilt elsewhere: nothing to ask.
    if (rebuilt) expect([asked, now[0][0]]).toEqual([0, 9001]);
    else expect(asked).toBe(3);
  });
}

/// The browser's cache takes no writes (a full disk) until it is let go.
const full = (p: Page) => p.eval(() => {
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof transaction>) {
    if (args[1] === "readwrite" && !sessionStorage.getItem("freed")) throw new DOMException("Internal error opening backing store", "UnknownError");
    return transaction.apply(this, args);
  };
});

const SAVED = '#saved [data-act=saved][data-arg="mine"]';

async function deleteSavedOnFullDisk(p: Page): Promise<void> {
  await p.ready();
  await p.click(KEYWORD("rust"));
  await p.click("[data-act=save_query]");
  await p.fill("#dialog-input", "mine");
  await p.click("[role=dialog] [data-act=confirm]");
  await p.see(SAVED);
  await p.idle();
  await full(p);
  await p.eval((s) => {
    window.fakeRaindrop.lag(true);
    const row = document.querySelector(s) as HTMLElement;
    const at = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.x + 20, clientY: at.y + 10 }));
  }, SAVED);
  await p.click("#popup [data-arg=delete]");
  await p.until((s) => document.querySelector(s) === null, SAVED);
  await p.idle();
}

browserTest("D120: a deleted saved query stays deleted when the cache was not written and the search is behind", { engines: ["chrome", "webkit"] }, async (p) => {
  await deleteSavedOnFullDisk(p);
  await p.load();
  await p.ready();
  await p.idle();
  expect(await p.has(SAVED)).toBe(false);
});

browserTest("D120: a cache write that failed is written once the browser can write again", {
  engines: ["chrome", "webkit"],
  rule: () => (sessionStorage.getItem("cut") ? "net" : undefined),
}, async (p) => {
  await deleteSavedOnFullDisk(p);
  expect(await p.text("#toasts")).toContain("快取沒有寫入");
  await p.eval(() => sessionStorage.setItem("freed", "1"));
  await p.advance(61_000);
  await p.idle();
  // Without a network only the cache can tell.
  await p.eval(() => sessionStorage.setItem("cut", "1"));
  await p.load();
  await p.until(() => document.body.innerText.includes("閱讀"));
  expect(await p.has(SAVED)).toBe(false);
});

const D122 = { engines: ["chrome", "webkit"] as const, seed: 300 };
for (const phone of [false, true]) {
  browserTest(`D122: a sync that lost a page goes on from it, and a delta after an import is short${phone ? ", on the phone" : ""}`, {
    ...D122, engines: [...D122.engines], phone,
    // The second page of the full comparison is lost once.
    rule: (_, path, q) => (path === "/raindrops/0" && !q.search && q.page === "1" && sessionStorage.getItem("cut") === "1"
      ? (sessionStorage.setItem("cut", "2"), "net")
      : undefined),
  }, async (p) => {
    const failed = () => p.eval(() => document.body.innerText.includes("連不上"));
    const asked = async () => (await p.calls("GET /raindrops/")).map((c) => {
      const q = new URLSearchParams(c.path.split("?")[1]);
      return `${q.has("search") ? (c.path.includes("-99") ? "trash" : "changed") : "all"} ${q.get("page")}`;
    });
    await p.ready();
    await p.idle();
    // The whole account was changed three hours ago, as by an import.
    await p.eval(() => {
      const db = JSON.parse(localStorage.getItem("fake-raindrop") ?? "");
      for (const i of db.items) i.lastUpdate = new Date(Date.now() - 3 * 3_600_000).toISOString();
      localStorage.setItem("fake-raindrop", JSON.stringify(db));
      sessionStorage.setItem("cut", "1");
    });
    await p.load();
    await p.until(() => document.body.innerText.includes("連不上"));
    await p.idle();
    expect(await asked()).toEqual(["changed 0", "trash 0", "all 0"]);
    await p.advance(31_000);
    await p.until(() => !document.body.innerText.includes("連不上"));
    await p.until(() => window.fakeRaindrop.log.some((c) => /raindrops\/0\?(?!.*search).*page=6/.test(c.path)));
    await p.idle();
    expect(await asked()).toEqual(["changed 0", "trash 0", ...[0, 1, 2, 3, 4, 5, 6].map((n) => `all ${n}`)]);
    expect(await failed()).toBe(false);
  });
}

const SETTINGS_TAB = "[data-act=tab][data-arg=settings]";
browserTest("D123: a request the browser never ends is given up, and the sync goes on", {
  engines: ["chrome", "webkit"], phone: true,
}, async (p) => {
  await p.ready();
  await p.idle();
  await p.click(SETTINGS_TAB);
  await p.rule(() => {
    sessionStorage.setItem("hung", "1");
    return new Promise(() => {});
  });
  const before = (await p.calls("GET")).length;
  await p.click("[data-act=sync_now]");
  await p.until(() => sessionStorage.getItem("hung"));
  await p.until(() => document.body.innerText.includes("同步中"));
  await p.rule(null);
  await p.advance(31_000);
  await p.until(() => document.body.innerText.includes("連不上"));
  expect(await p.text()).toContain("未完成");
  await p.click("[data-act=sync_now]");
  await p.until((n) => window.fakeRaindrop.log.length > n, before);
  await p.until(() => document.body.innerText.includes("已同步"));
  expect(await p.text()).not.toContain("連不上");
});

browserTest("D123: back in front, a request given up is sent again at once", { engines: ["chrome", "webkit"], phone: true }, async (p) => {
  await p.ready();
  await p.idle();
  await p.rule(() => {
    sessionStorage.setItem("hung", "1");
    return new Promise(() => {});
  });
  const before = (await p.calls("GET")).length;
  await p.eval(() => window.dispatchEvent(new Event("focus")));
  await p.until(() => sessionStorage.getItem("hung"));
  await p.rule(null);
  // Ten minutes in which no timer ran, then the app is shown.
  await p.eval(() => {
    const now = Date.now;
    Date.now = () => now() + 600_000;
    window.dispatchEvent(new Event("focus"));
  });
  await p.until((n) => window.fakeRaindrop.log.length > n, before);
});

browserTest("D123: the phone's settings show a full comparison and the sync record", {
  engines: ["chrome", "webkit"], phone: true, seed: 300,
  rule: (_, path, q) => (path === "/raindrops/0" && !q.search && q.page === "3" && sessionStorage.getItem("wait") === "1"
    ? new Promise((go) => {
      const look = () => (sessionStorage.getItem("wait") === "1" ? setTimeout(look, 20) : go(undefined));
      look();
    })
    : undefined),
}, async (p) => {
  const value = (label: string) =>
    p.eval((l) => [...document.querySelectorAll("section div > div")].find((e) => e.firstElementChild?.textContent === l)?.lastElementChild?.textContent?.trim(), label);
  await p.ready();
  await p.idle();
  await p.click(SETTINGS_TAB);
  await p.advance(3 * 60_000);
  await p.until(() => document.body.innerText.includes("3 分鐘前"));
  expect(await value("上次完整比對")).toBe("3 分鐘前");
  await p.eval(() => sessionStorage.setItem("wait", "1"));
  await p.click("[data-act=reconcile_now]");
  await p.until(() => /同步中 [1-9]\d?%/.test(document.body.innerText));
  await p.eval(() => sessionStorage.setItem("wait", "0"));
  await p.until(() => document.body.innerText.includes("已同步"));
  expect(await value("上次完整比對")).toBe("剛剛");
  // The record outlives a restart, and one line stands for all the pages.
  await p.load();
  await p.ready();
  await p.click(SETTINGS_TAB);
  await p.click("[data-act=settings_page][data-arg=log]");
  const record = await p.text();
  expect(record).toMatch(/GET \/raindrops\/0 p0-6 · 200 · /);
  expect(record).toContain("full comparison");
  expect(record.match(/ · start/g)?.length).toBe(2);
  await p.eval(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (t: string) => sessionStorage.setItem("copied", t) },
    })
  );
  await p.click("[data-act=copy_log]");
  const copied = String(await p.until(() => sessionStorage.getItem("copied")));
  expect(copied).toContain("full comparison");
  expect(copied).not.toMatch(/bearer/i);
  expect(copied).not.toContain("lastUpdate");
});

browserTest("D125: the desktop status line shows how far a full comparison is", {
  engines: ["chrome", "webkit"], seed: 300,
  rule: (_, path, q) => (path === "/raindrops/0" && !q.search && q.page === "3" && sessionStorage.getItem("wait") === "1"
    ? new Promise((go) => {
      const look = () => (sessionStorage.getItem("wait") === "1" ? setTimeout(look, 20) : go(undefined));
      look();
    })
    : undefined),
}, async (p) => {
  await p.ready();
  await p.idle();
  await p.click("[data-act=nav][data-arg=settings]");
  await p.eval(() => sessionStorage.setItem("wait", "1"));
  await p.click("[data-act=reconcile_now]");
  await p.until(() => /同步中 [1-9]\d?%/.test(document.querySelector("#status")?.textContent ?? ""));
  await p.eval(() => sessionStorage.setItem("wait", "0"));
  await p.until(() => document.querySelector("#status")?.textContent?.includes("已同步"));
  expect(await p.text("#status")).not.toContain("%");
});

browserTest("D136: a crumb of a tag whose name holds / opens that tag, and is where a drop goes", {}, async (p) => {
  const B = 1045;
  await p.ready();
  const at = { collectionId: -1, lastUpdate: new Date(Date.now() + 60_000).toISOString() };
  await p.elsewhere(A, { ...at, tags: ["/m/I\\/O/x"] });
  await p.elsewhere(B, { ...at, tags: ["/P\\/Q/y"] });
  await p.click("[data-act=nav][data-arg=settings]");
  await p.click("[data-act=sync_now]");
  await p.idle();
  const crumbs = () => p.eval(() => [...document.querySelectorAll<HTMLElement>("#head .text-title")].map((e) => e.innerText));
  const open = (arg: string) => p.eval((a) => [...document.querySelectorAll<HTMLElement>("#side [data-act=tag]")].find((e) => e.dataset.arg === a)?.click(), arg);
  // The level under a closed tag is reached through the bookmark's own chip.
  for (const [id, top, tag, up, names] of [
    [A, "/m", "/m/I\\/O/x", "/m/I\\/O", ["root", "m", "I/O"]],
    [B, "/P\\/Q", "/P\\/Q/y", "/P\\/Q", ["root", "P/Q"]],
  ] as const) {
    const visit = async () => {
      // A click on the selected place clears it.
      await open(top);
      if (!await p.has("[data-act=subtree]")) await open(top);
      await p.click("[data-act=subtree][data-arg=on]");
      await p.see(row(id));
      await p.eval((t) => [...document.querySelectorAll<HTMLElement>("#list [data-act=chip]")].find((e) => e.dataset.arg === t)?.click(), tag);
      await p.until((n) => document.querySelectorAll("#head .text-title").length === n, names.length + 1);
    };
    await visit();
    await p.eval((n) => document.querySelectorAll<HTMLElement>("#head [data-act=crumb]")[n - 1]!.click(), names.length);
    await p.idle();
    expect(await crumbs()).toEqual([...names]);
    expect(await p.has(row(id))).toBe(true);
    await visit();
    await p.drag(row(id), `#head span:nth-of-type(${names.length * 2 - 1})`);
    await p.until((i) => window.fakeRaindrop.log.some((c) => c.method === "PUT" && c.path.startsWith("/raindrop") && i > 0), id);
    await p.idle();
    expect((await p.stored(id)).tags).toEqual([up]);
  }
});

browserTest("D138: 描述… shows the kept description of a tag whose parent is closed in the Tag tree", {
  engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  await p.click(TAG("/開發"));
  const folder = '#list [data-act=folder][data-arg="/開發/rust"]';
  await p.see(folder);
  expect(await p.has(TAG("/開發/rust"))).toBe(false);
  const open = async () => {
    await rightClick(p, folder);
    await p.click("[data-act=menu][data-arg=describe]");
    await p.see("#dialog-input");
  };
  const save = async () => {
    await p.click(`${DIALOG} [data-act=confirm]`);
    await p.gone(DIALOG);
    await p.idle();
  };
  await open();
  await p.fill("#dialog-input", "my words");
  await save();
  // Saved unchanged, it stays.
  for (let i = 0; i < 2; i++) {
    await open();
    expect(await p.value("#dialog-input")).toBe("my words");
    await save();
  }
});

browserTest("D137: a tag whose name holds / is named whole on 移除, and is not dropped where it is", {
  engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  const at = { collectionId: -1, lastUpdate: new Date(Date.now() + 60_000).toISOString() };
  await p.elsewhere(A, { ...at, tags: ["/P\\/Q", "/P\\/Q/y"] });
  await p.click("[data-act=nav][data-arg=settings]");
  await p.click("[data-act=sync_now]");
  await p.idle();
  const tag = (path: string) => `[data-arg="${path.replaceAll("\\", "\\\\")}"]`;
  await p.click(`#side [data-act=tag]${tag("/P\\/Q")}`);
  await p.click(row(A));
  await p.see("[data-act=remove_selected]");
  expect(await p.text("[data-act=remove_selected]")).toBe("移除「P/Q」");
  // Whether root takes the row: a target takes a drag by cancelling its dragover.
  const taken = (from: string) =>
    p.eval((s) => {
      const data = new DataTransfer();
      const send = (type: string, to: string) =>
        document.querySelector(to)!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
      send("dragstart", s);
      const kept = send("dragover", "#side [data-drop=root]");
      send("dragend", s);
      return !kept;
    }, from);
  expect(await taken(`#side [data-act=tag]${tag("/P\\/Q")}`)).toBe(false);
  expect(await taken(`#list [data-act=folder]${tag("/P\\/Q/y")}`)).toBe(true);
});

/// The lowest contrast of the shown `selector` elements' own text on their own fill, light and dark.
const contrast = (p: Page, selector: string) =>
  p.eval((s) => {
    const light = (rgb: string) => {
      const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).map((v) => {
        const c = Number(v) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return [false, true].map((dark) => {
      document.documentElement.classList.toggle("theme-dark", dark);
      return Math.min(...[...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).map((e) => {
        const { color, backgroundColor } = getComputedStyle(e);
        const [low, high] = [light(color), light(backgroundColor)].sort((a, b) => a - b);
        return (high! + 0.05) / (low! + 0.05);
      }));
    });
  }, selector);

async function readable(p: Page, selector: string): Promise<void> {
  await p.see(selector);
  for (const ratio of await contrast(p, selector)) {
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeLessThan(21);
  }
}

browserTest("D135: the text of a tag chip reaches 4.5:1 in both themes", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(TAG("/開發"));
  await p.click("[data-act=subtree][data-arg=on]");
  await readable(p, "#list [data-act=chip]");
  await p.click("#list [data-act=row]");
  await readable(p, "#detail .rounded-chip:has([data-act=remove_tag])");
});

browserTest("D135: the text of a tag chip reaches 4.5:1 in both themes, on the phone", {
  phone: true, engines: ["chrome", "webkit"],
}, async (p) => {
  await p.ready();
  await p.click('[data-act=drill][data-arg="/開發"]');
  await p.click("[data-act=subtree][data-arg=on]");
  await readable(p, "[data-row] .rounded-chip");
  await p.click("[data-act=row_more]");
  await p.click("[data-act=pmenu][data-arg=edit]");
  await readable(p, "[role=dialog] .rounded-chip:has([data-act=edit_untag])");
});

browserTest("D139: the text of a selected row reaches 4.5:1 in both themes", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(INBOX);
  await readable(p, "#sidebar [data-act=nav][aria-current=page]");
  await p.click("[data-act=toggle_section][data-arg=facet]");
  await p.click("#facet [data-act=collection]");
  await readable(p, "#facet [data-act=collection].bg-selected");
});

browserTest("D140: the search bar fills the header up to the status on a wide window", {}, async (p) => {
  await p.ready();
  for (const n of ["工作", "工具", "生活", "開發", "閱讀", "rust", "web", "待讀", "書", "書籤", "會議", "食譜"]) await p.click(KEYWORD(n), ["Shift"]);
  for (const width of [1920, 2560]) {
    await p.resize(width, 900);
    await p.until((w) => innerWidth === w, width);
    await p.settle();
    // The gap of the header is 16 px.
    expect(await p.eval(() => {
      const left = (id: string) => (document.getElementById(id) as HTMLElement).getBoundingClientRect();
      return Math.round(left("status").left - left("search").right);
    })).toBe(16);
  }
  expect(await p.eval(() => document.querySelectorAll("#chips [data-chip]:not([hidden])").length)).toBe(12);
  expect(await p.eval(() => (document.getElementById("chips-more") as HTMLElement).hidden)).toBe(true);
});

const MENU_KEYS = () => [...document.querySelectorAll<HTMLElement>("#menu [data-arg]")].map((e) => e.dataset.arg);
const RUST_CHIP = '#chips [data-act=chip_menu][data-arg="rust"]';
const RUST_DROP = '#chips [data-act=chip_drop][data-arg="rust"]';

browserTest("D141: the menu of a chip has no 拿掉, the menu of a keyword has", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  await p.click(KEYWORD("rust"));
  await p.click(RUST_CHIP);
  await p.see("#menu [data-arg=include]");
  expect(await p.eval(MENU_KEYS)).toEqual(["include", "any", "exclude"]);
  await p.click("#menu [data-arg=any]");
  await p.gone("#menu");
  await p.eval((s) => document.querySelector(s)?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), KEYWORD("rust"));
  await p.see("#menu [data-arg=include]");
  expect(await p.eval(MENU_KEYS)).toEqual(["include", "any", "exclude", "none", "pivot", "rename_all"]);
  await p.click("#menu [data-arg=none]");
  await p.gone(RUST_CHIP);
  await p.click(KEYWORD("rust"));
  await p.click(RUST_DROP);
  await p.gone(RUST_CHIP);
});

browserTest("D141: the menu of a chip has no 拿掉, the menu of a keyword has, on the phone", {
  phone: true, engines: ["chrome", "webkit"],
}, async (p) => {
  const inSheet = '#p-sheet [data-act=keyword][data-arg="rust"]';
  await p.ready();
  await p.click("[data-act=keyword_sheet]");
  await p.click(inSheet);
  await p.eval((s) => document.querySelector(s)?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), inSheet);
  await p.see("#menu [data-arg=include]");
  expect(await p.eval(MENU_KEYS)).toEqual(["include", "any", "exclude", "pivot", "none", "rename_all"]);
  await p.click("#menu [data-arg=any]");
  await p.gone("#menu");
  await p.click("[data-act=keyword_see]");
  await p.gone("#p-sheet > *");
  await p.click(RUST_CHIP);
  await p.see("#menu [data-arg=include]");
  expect(await p.eval(MENU_KEYS)).toEqual(["include", "any", "exclude", "pivot"]);
  await p.click("#menu [data-arg=include]");
  await p.gone("#menu");
  await p.click(RUST_DROP);
  await p.gone(RUST_CHIP);
});

const PRIVACY_LINK = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('a[href$="/PRIVACY.md"]')].map((a) => [a.innerText.trim(), a.href, a.target, a.rel]);
const PRIVACY_WANT = [["隱私說明", "https://github.com/superyngo/wenmarks/blob/main/PRIVACY.md", "_blank", "noopener noreferrer"]];
const COLLECTION_HEADS = () => document.body.innerText.split("\n").map((t) => t.trim()).filter((t) => t.startsWith("收藏集"));

for (const phone of [false, true]) {
  const on = phone ? ", on the phone" : "";
  browserTest(`D142: the heading of the collections is 收藏集${on}`, { phone, engines: ["chrome", "webkit"] }, async (p) => {
    await p.ready();
    // At root: the rows of a list name their collection too.
    if (!phone) await p.click("#side [data-act=root]");
    expect(await p.eval(COLLECTION_HEADS)).toEqual(["收藏集"]);
  });
  browserTest(`D131: the settings link to the privacy document${on}`, { phone, engines: ["chrome", "webkit"] }, async (p) => {
    await p.ready();
    await p.click(`[data-act=${phone ? "tab" : "nav"}][data-arg=settings]`);
    await p.see(phone ? "#max-depth" : "[data-scroll=settings]");
    expect(await p.eval(PRIVACY_LINK)).toEqual(PRIVACY_WANT);
  });
}
