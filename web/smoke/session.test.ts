// Purpose: smoke test of the built wasm (MVP plan M1.11): the session scripts of M1.10 run through
//          wenmarks-ffi against a minimal in-memory Raindrop, and a 10,000-bookmark load is timed.
// Usage:   wasm-pack build crates/wenmarks-ffi --release --target web --out-dir ../../web/pkg
//          bun test --tsconfig-override web/tsconfig.json web/smoke   (scripts/check-core runs both;
//          the web tsconfig maps the JSX runtime for the render checks)
// Writes:  nothing.
import { expect, test } from "bun:test";
import { initSync, Session } from "../pkg/wenmarks_ffi.js";
import * as P from "../src/phone.tsx";
import * as R from "../src/render.tsx";
import { type Snapshot, SNAPSHOT_KEYS } from "../src/types.ts";
import { sorted } from "../src/sort.ts";
import { tagSegments } from "../src/ui/parts.tsx";

const root = new URL("../../", import.meta.url).pathname;
initSync({ module: await Bun.file(root + "web/pkg/wenmarks_ffi_bg.wasm").arrayBuffer() });

/// A Raindrop item as the API sends it; only the fields the fake reads are typed.
type Item = { _id: number; tags: string[]; collection: { $id: number }; lastUpdate: string } & Record<string, unknown>;
type Body = { ids?: number[]; tags?: string[]; replace?: string };
type Req = { method: string; path: string; query: [string, string][]; body: Body | null };
type Effect =
  | ({ effect: "request"; id: number } & Req)
  | { effect: "confirm"; id: number; title: string; lines: string[] }
  | { effect: "toast"; id: number; text: string }
  | { effect: "persist"; id: number };
/// The snapshot fields these tests read (the full type is the core's `Snapshot`).
type Snap = {
  effects: Effect[];
  total: number;
  inbox_count: number;
  can_edit: boolean;
  list: { _id: number }[];
  tree: { path: string }[];
};
type Intent = { intent: string } & Record<string, unknown>;

// A recorded Raindrop item (M0 probe), the shape every fake item copies.
const page: { body: { items: Item[] } } = await Bun.file(
  root + "crates/wenmarks-core/tests/fixtures/raindrop/raindrops-page.json",
).json();
const template = page.body.items[0];

/// Raindrop as the M0 probe saw it, for the calls these scripts make. Tag matching folds case.
class Raindrop {
  items = new Map<number, Item>();
  clock = Date.UTC(2026, 11, 17);
  next = 1000;
  log: Req[] = [];

  add(tags: string[]): number {
    const id = ++this.next;
    this.clock += 1000;
    const at = new Date(this.clock).toISOString();
    this.items.set(id, {
      ...structuredClone(template),
      _id: id,
      link: `https://example.com/${id}`,
      title: `t${id}`,
      tags,
      created: at,
      lastUpdate: at,
    });
    return id;
  }

  private touch(item: Item, tags: string[]) {
    if (JSON.stringify(tags) === JSON.stringify(item.tags)) return;
    this.clock += 1000;
    item.tags = tags;
    item.lastUpdate = new Date(this.clock).toISOString();
  }

  handle(r: Req): { status: number; headers: Record<string, string>; body: string } {
    this.log.push(r);
    const q = Object.fromEntries(r.query);
    const ok = (b: object) => ({
      status: 200,
      headers: { "x-ratelimit-limit": "240", "x-ratelimit-remaining": "200", "x-ratelimit-reset": "1797495289" },
      body: JSON.stringify({ result: true, ...b }),
    });
    const fold = (s: string) => s.toLowerCase();
    const all = [...this.items.values()];
    const body = r.body ?? {};
    switch (`${r.method} ${r.path}`) {
      case "GET /collections":
      case "GET /collections/childrens":
        return ok({ items: [] });
      case "GET /raindrops/0":
      case "GET /raindrops/-99": {
        const after = q.search?.replace("lastUpdate:>", "");
        const trash = r.path.endsWith("-99");
        const hit = all.filter(
          (i) => (i.collection.$id === -99) === trash && (!after || i.lastUpdate.slice(0, 10) > after),
        );
        const per = Number(q.perpage);
        const from = Number(q.page ?? 0) * per;
        return ok({ items: hit.slice(from, from + per), count: hit.length });
      }
      case "PUT /raindrops/0": {
        const ids = body.ids ?? [];
        const add = body.tags ?? [];
        for (const id of ids) {
          const i = this.items.get(id);
          if (i) this.touch(i, [...i.tags, ...add.filter((t) => !i.tags.includes(t))]);
        }
        return ok({ matched: ids.length, modified: ids.length });
      }
      case "PUT /tags/0": {
        const from = fold((body.tags ?? [])[0] ?? "");
        const to = body.replace ?? "";
        for (const i of all) this.touch(i, i.tags.map((t) => (fold(t) === from ? to : t)));
        return ok({});
      }
      case "DELETE /tags/0": {
        const del = (body.tags ?? []).map(fold);
        for (const i of all) this.touch(i, i.tags.filter((t) => !del.includes(fold(t))));
        return ok({});
      }
    }
    throw new Error(`fake Raindrop: unhandled ${r.method} ${r.path}`);
  }
}

/// A headless host: dispatches, answers every request, collects dialogs and toasts.
class Host {
  s = new Session();
  srv = new Raindrop();
  confirms: Extract<Effect, { effect: "confirm" }>[] = [];
  toasts: string[] = [];
  wire: string[] = [];

  send(intent: Intent): Snap {
    const queue: Intent[] = [intent];
    let snap: Snap | undefined;
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      this.wire.push(JSON.stringify(i));
      const next: Snap = this.s.dispatch(i);
      this.wire.push(JSON.stringify(next));
      for (const e of next.effects) {
        if (e.effect === "request") {
          queue.push({ intent: "response", now: this.srv.clock, id: e.id, ...this.srv.handle(e) });
        } else if (e.effect === "confirm") {
          this.confirms.push(e);
        } else if (e.effect === "toast") {
          this.toasts.push(e.text);
        }
      }
      snap = next;
    }
    if (snap === undefined) throw new Error("no snapshot");
    return snap;
  }

  load(bookmarks: object[] = [], hasToken = true): Snap {
    return this.send({
      intent: "load",
      now: this.srv.clock,
      has_token: hasToken,
      online: true,
      bookmarks,
      collections: [],
      catalog: { meta: null, entries: {} },
      sync: {},
    });
  }

  run(op: { op: string } & Record<string, unknown>): Snap {
    return this.send({ intent: "run", now: this.srv.clock, op });
  }
}

const paths = (s: Snap) => s.tree.map((r) => r.path);

test("first pull, Inbox triage, rename, delete tag", () => {
  const h = new Host();
  const kinds = [["dev/rust"], ["read", "dev/web"], []];
  for (let i = 0; i < 30; i++) h.srv.add(kinds[i % 3]);

  let snap = h.load();
  expect(Object.keys(snap).sort()).toEqual(Object.keys(SNAPSHOT_KEYS).sort());
  expect(snap.total).toBe(30);
  expect(snap.inbox_count).toBe(10);
  expect(snap.can_edit).toBe(true);

  snap = h.send({ intent: "show_inbox" });
  const ids = snap.list.map((b) => b._id);
  expect(ids.length).toBe(10);
  snap = h.run({ op: "add_tag", ids, tag: "read/later" });
  expect(snap.inbox_count).toBe(0);
  expect(h.srv.items.get(ids[0])?.tags).toEqual(["read/later"]);

  snap = h.run({ op: "rename", tag: "read", name: "reading" });
  expect(paths(snap)).toContain("reading");
  expect(h.srv.log.filter((r) => r.path === "/tags/0").length).toBe(2);

  h.run({ op: "delete_tag", tag: "reading" });
  const dialog = h.confirms.pop();
  if (dialog === undefined) throw new Error("no dialog");
  expect(dialog.title).toBe("刪除 tag reading？");
  expect(dialog.lines[1]).toBe("20 個書籤會移除這些 tag；其中 10 個沒有其他 tag，會回到收件匣。");
  snap = h.send({ intent: "confirmed", now: h.srv.clock, id: dialog.id });
  expect(snap.inbox_count).toBe(10);
  expect(paths(snap)).not.toContain("reading");
  // Each finished batch says what it did (page 21), nothing else.
  expect(h.toasts).toEqual([
    "10 個書籤加上「read/later」，已離開收件匣",
    "「read」已重新命名為「reading」",
    "已刪除 tag「reading」，10 個回到收件匣",
  ]);
  h.toasts.length = 0;

  // A refusal comes back as a zh-TW toast.
  h.run({ op: "rename", tag: "nope", name: "x" });
  expect(h.toasts).toEqual(["找不到 tag nope。"]);

  // Nothing on the wire carries a token: the host adds it to requests itself.
  for (const w of h.wire) expect(w.toLowerCase()).not.toMatch(/authorization|bearer|"token"/);
});

test("10,000 bookmarks load under 1 s", () => {
  const words = ["dev", "web", "rust", "read", "life", "tools", "notes", "ml", "go", "css"];
  const bookmarks = Array.from({ length: 10_000 }, (_, i) => {
    const depth = 1 + (i % 4);
    const segs = Array.from({ length: depth }, (_, d) => words[(i * 7 + d * 3) % words.length] + (d ? i % 13 : ""));
    return {
      _id: i + 1,
      link: `https://example.com/${i}`,
      title: `bookmark ${i}`,
      excerpt: "",
      note: "",
      tags: i % 10 === 0 ? [] : [segs.join("/"), words[i % words.length]],
      collection: -1,
      created: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
      lastUpdate: "2026-12-01T00:00:00.000Z",
      domain: "example.com",
      type: "link",
      cover: "",
    };
  });
  const h = new Host();
  const t = performance.now();
  const snap = h.load(bookmarks, false);
  const ms = performance.now() - t;
  console.log(`load 10,000 bookmarks into the wasm session: ${ms.toFixed(0)} ms`);
  expect(snap.total).toBe(10_000);
  expect(snap.inbox_count).toBe(1_000);
  expect(snap.effects).toEqual([]);
  expect(ms).toBeLessThan(1000);
});

test("only http(s) links get an href; escaped tags show unescaped", () => {
  expect(R.safeLink("https://example.com/a")).toBe("https://example.com/a");
  expect(R.safeLink("http://example.com")).toBe("http://example.com");
  for (const bad of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "nota url"]) {
    expect(R.safeLink(bad)).toBeNull();
  }
  expect(tagSegments("m/I\\/O")).toEqual(["m", "I/O"]);
  expect(tagSegments("a\\\\/b")).toEqual(["a\\", "b"]);

  const bookmark = {
    ...template,
    _id: 1,
    link: "javascript:alert(document.domain)",
    title: "bad",
    excerpt: "",
    note: "",
    tags: ["m/I\\/O"],
    collection: -1,
    created: "2026-12-01T00:00:00.000Z",
    lastUpdate: "2026-12-01T00:00:00.000Z",
  };
  const session = new Session();
  session.dispatch({
    intent: "load",
    now: Date.parse("2026-12-17T00:00:00.000Z"),
    has_token: true,
    online: true,
    bookmarks: [bookmark],
    collections: [],
    catalog: { meta: null, entries: {} },
    sync: {},
  });
  const snap: Snapshot = session.dispatch({ intent: "show_tree", tag: "m/I\\/O" });
  expect(snap.list.length).toBe(1);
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
    homeHint: false,
    tokenError: null,
    version: "",
    stamp: "",
    now: Date.parse("2026-12-17T00:00:00.000Z"),
    phone: false,
    phoneTab: "tree",
    searchAs: "list",
    keyword: null,
    level: null,
    foldedLevels: [],
    rootFolded: false,
    suggest: null,
    moreChips: false,
    searchQuery: "",
    searchBad: false,
    treeTag: null,
    shown: 100,
    sort: "newest",
    selecting: false,
    finding: null,
    phoneMenu: null,
    settingsPage: null,
  };
  // The phone level lists the bookmark with no href for its `javascript:` link (M4.1).
  const level = P.body(snap, { ...ui, phone: true }).html;
  expect(level).toContain(">bad<");
  expect(level).toContain("<span>I/O</span>");
  expect(level).not.toContain("href=");
  const html = R.detail(snap, ui);
  expect(html).not.toBe("");
  if (html === "") return;
  expect(html.html).toContain("javascript:alert(document.domain)");
  expect(html.html).not.toContain("href=");
  expect(html.html).toContain("<span>I/O</span>");
  // The tag picker's completion crosses the boundary as `{ path, count }` (M3.1).
  expect(session.complete("i\\/o", 5)).toEqual([{ path: "m/I\\/O", count: 1 }]);
});

test("the three orders keep each bookmark beside its paths; a new title moves its row", () => {
  const session = new Session();
  // Newest first the core lists 6, 5, 4, 3, 2, 1. 甲 has 5 strokes, 一 has 1.
  const titles = ["b10", "B2", "甲", "一", "", "b10"];
  session.dispatch({
    intent: "load",
    now: Date.parse("2026-12-17T00:00:00.000Z"),
    has_token: true,
    online: true,
    bookmarks: titles.map((title, i) => ({
      _id: i + 1,
      link: `https://a.example/${i + 1}`,
      title,
      excerpt: "",
      note: "",
      tags: [`a/k${i + 1}`],
      collection: -1,
      created: `2026-12-0${i + 1}T00:00:00.000Z`,
      lastUpdate: `2026-12-0${i + 1}T00:00:00.000Z`,
    })),
    collections: [],
    catalog: { meta: null, entries: {} },
    sync: {},
  });
  session.dispatch({ intent: "show_tree", tag: "a" });
  const core: Snapshot = { ...session.dispatch({ intent: "set_subtree", on: true }), lang: "zh-Hant" };
  const ids = (s: Snapshot) => s.list.map((b) => b._id);
  expect(ids(sorted(core, "newest"))).toEqual([6, 5, 4, 3, 2, 1]);
  expect(ids(sorted(core, "oldest"))).toEqual([1, 2, 3, 4, 5, 6]);
  const en = sorted({ ...core, lang: "en" }, "title");
  // Untitled 5 sorts by its link; numbers by value; equal titles newest first.
  expect(ids(en).filter((id) => id !== 3 && id !== 4)).toEqual([2, 6, 1, 5]);
  const zh = ids(sorted(core, "title"));
  expect(zh.indexOf(4)).toBeLessThan(zh.indexOf(3));
  for (const s of [sorted(core, "oldest"), en]) {
    s.list.forEach((b, i) => expect(s.under[i].join()).toContain(`k${b._id}`));
  }
  const renamed = { ...core, list: core.list.map((b) => (b._id === 2 ? { ...b, title: "zz" } : b)) };
  expect(ids(sorted({ ...renamed, lang: "en" }, "title")).filter((id) => id !== 3 && id !== 4)).toEqual([6, 1, 5, 2]);
});
