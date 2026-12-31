// Purpose: an in-page fake of the Raindrop API for browser checks of the built web client
//          (MVP plan M3): it replaces `fetch` for https://api.raindrop.io/ and answers every call
//          the core makes, with the behaviour the M0 probe saw (bulk and /tags calls fold case,
//          duplicate links are accepted, a delete moves to the trash `-99`). State lives in
//          localStorage under `fake-raindrop`, so a reload sees the same account.
// Usage:   inject before the app loads, e.g. Puppeteer
//          `page.evaluateOnNewDocument(await Bun.file("web/smoke/fake-raindrop.js").text())`;
//          `window.FAKE_RAINDROP = { seed: N, latency: ms }` set earlier picks the seed size
//          (default 40 plus 6 untagged) and the delay per call (default 120 ms).
//          `window.fakeRaindrop` exposes `{ log, items(), reset(n), lag(all) }` to the checking script; `reset(n)`
//          reseeds with `n` tagged bookmarks; after `lag()` the searches answer as of now, as
//          Raindrop's did for minutes (D107), also after a reload; `lag(true)` holds the listing
//          without a search too, which Raindrop did not do.
// Writes:  localStorage `fake-raindrop` and `fake-raindrop-listed` in the page's origin; nothing on disk.
(() => {
  const KEY = "fake-raindrop";
  const API = "https://api.raindrop.io/rest/v1";
  const opts = Object.assign({ seed: 40, latency: 120 }, window.FAKE_RAINDROP ?? {});
  const TAGS = [
    ["/開發/rust/wasm"],
    ["/開發/web", "/工具/書籤"],
    ["/開發/web/css"],
    ["/開發/rust", "/閱讀/書"],
    ["/開發/rust/async"],
    ["/生活/食譜"],
    ["/閱讀/待讀"],
    ["/閱讀/待讀/論文"],
    ["/工作/會議"],
    ["/開發/rust", "/開發/rust/wasm"],
  ];
  const UNTAGGED = [
    ["Designing Data-Intensive Applications 筆記", "https://github.com/ddia/notes"],
    ["IndexedDB 在 Safari 的儲存限制", "https://webkit.org/blog/storage"],
    ["番茄燉牛肉做法", "https://icook.tw/recipes/123456"],
    ["Fetch API 使用說明", "https://developer.mozilla.org/docs/Web/API/Fetch_API"],
    ["CSS grid 版面指南", "https://developer.mozilla.org/docs/Web/CSS/CSS_grid_layout"],
    ["Deno 2.9 發布", "https://deno.com/blog/v2.9"],
  ];

  function seed() {
    let clock = Date.UTC(2026, 11, 1);
    const items = [];
    let id = 1000;
    const make = (title, link, tags, collection) => {
      clock += 3_600_000;
      const at = new Date(clock).toISOString();
      items.push({
        _id: ++id,
        link,
        title,
        excerpt: "",
        note: "",
        type: "link",
        cover: "",
        tags,
        collection: { $ref: "collections", $id: collection, oid: collection },
        collectionId: collection,
        created: at,
        lastUpdate: at,
        domain: new URL(link).host,
      });
    };
    for (let i = 0; i < opts.seed; i++) {
      make(`範例書籤 ${i + 1}`, `https://example.com/b/${i + 1}`, TAGS[i % TAGS.length], i % 3 === 0 ? 2001 : -1);
    }
    for (const [title, link] of UNTAGGED) make(title, link, [], -1);
    return {
      clock,
      next: id,
      items,
      collections: [{ _id: 2001, title: "開發" }],
    };
  }

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) ?? seed();
    } catch {
      return seed();
    }
  };
  let db = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  save();
  const log = [];
  let listed = JSON.parse(localStorage.getItem(`${KEY}-listed`));

  const fold = (s) => s.toLowerCase();
  const touch = (item) => {
    db.clock = Math.max(db.clock + 1000, Date.now());
    item.lastUpdate = new Date(db.clock).toISOString();
  };
  const reply = (status, body) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "content-type": "application/json",
        "x-ratelimit-limit": "240",
        "x-ratelimit-remaining": "200",
        "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 60),
      },
    });
  const ok = (b) => reply(200, { result: true, ...b });
  const missing = () => reply(404, { result: false, error: "not_found", errorMessage: "Not found" });
  const live = (i) => i.collection.$id !== -99;
  const setCollection = (item, c) => {
    item.collection = { $ref: "collections", $id: c, oid: c };
    item.collectionId = c;
  };

  function handle(method, url, body) {
    const path = url.pathname.replace("/rest/v1", "");
    const q = Object.fromEntries(url.searchParams);
    const one = path.match(/^\/raindrop\/(\d+)$/);
    const list = path.match(/^\/raindrops\/(-?\d+)$/);
    if (method === "GET" && path === "/collections") return ok({ items: db.collections.filter((c) => !c.parent) });
    if (method === "GET" && path === "/collections/childrens") {
      return ok({ items: db.collections.filter((c) => c.parent) });
    }
    if (method === "POST" && path === "/collection") {
      const c = { _id: ++db.next, title: body.title };
      db.collections.push(c);
      return ok({ item: c });
    }
    if (method === "GET" && list) {
      const c = Number(list[1]);
      const after = (q.search ?? "").replace("lastUpdate:>", "");
      const hit = (listed !== null && (after || listed.all) ? listed.items : db.items)
        .filter((i) => (c === 0 ? live(i) : i.collection.$id === c))
        .filter((i) => !after || i.lastUpdate.slice(0, 10) > after)
        .sort((a, b) => (q.sort === "-lastUpdate" ? (a.lastUpdate < b.lastUpdate ? 1 : -1) : a.created < b.created ? 1 : -1));
      const per = Number(q.perpage ?? 25);
      const from = Number(q.page ?? 0) * per;
      return ok({ items: hit.slice(from, from + per), count: hit.length });
    }
    if (method === "PUT" && path === "/raindrops/0") {
      let modified = 0;
      for (const id of body.ids ?? []) {
        const i = db.items.find((x) => x._id === id && live(x));
        if (!i) continue;
        const add = (body.tags ?? []).filter((t) => !i.tags.some((s) => fold(s) === fold(t)));
        if (add.length > 0) {
          i.tags = [...i.tags, ...add];
          touch(i);
          modified++;
        }
      }
      return ok({ matched: (body.ids ?? []).length, modified });
    }
    if (method === "PUT" && path === "/tags/0") {
      const from = fold((body.tags ?? [])[0] ?? "");
      for (const i of db.items) {
        if (i.tags.some((t) => fold(t) === from)) {
          i.tags = [...new Set(i.tags.map((t) => (fold(t) === from ? body.replace : t)))];
          touch(i);
        }
      }
      return ok({});
    }
    if (method === "DELETE" && path === "/tags/0") {
      const del = (body.tags ?? []).map(fold);
      for (const i of db.items) {
        if (i.tags.some((t) => del.includes(fold(t)))) {
          i.tags = i.tags.filter((t) => !del.includes(fold(t)));
          touch(i);
        }
      }
      return ok({});
    }
    if (method === "POST" && path === "/raindrop") {
      const c = body.collection?.$id ?? -1;
      const link = body.link;
      let title = body.title ?? "";
      if (title === "" && body.pleaseParse) title = `${new URL(link).host} 頁面`;
      db.clock = Math.max(db.clock + 1000, Date.now());
      const at = new Date(db.clock).toISOString();
      const item = {
        _id: ++db.next,
        link,
        title,
        excerpt: body.excerpt ?? "",
        note: body.note ?? "",
        type: "link",
        cover: "",
        tags: body.tags ?? [],
        created: at,
        lastUpdate: at,
        domain: new URL(link).host,
      };
      setCollection(item, c);
      db.items.push(item);
      return ok({ item });
    }
    if (one) {
      const item = db.items.find((x) => x._id === Number(one[1]));
      if (!item) return missing();
      if (method === "GET") return ok({ item });
      if (method === "PUT") {
        for (const k of ["link", "title", "excerpt", "note", "tags"]) if (k in body) item[k] = body[k];
        if (body.collection) setCollection(item, body.collection.$id);
        if ("link" in body) item.domain = new URL(body.link).host;
        touch(item);
        return ok({ item });
      }
      if (method === "DELETE") {
        if (live(item)) {
          setCollection(item, -99);
          touch(item);
        } else db.items = db.items.filter((x) => x !== item);
        return ok({});
      }
    }
    return reply(400, { result: false, errorMessage: `fake Raindrop: unhandled ${method} ${path}` });
  }

  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!url.href.startsWith(API)) return real(input, init);
    const method = (init.method ?? "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    await new Promise((r) => setTimeout(r, opts.latency));
    db = load();
    const res = handle(method, url, body);
    save();
    log.push({ method, path: url.pathname.replace("/rest/v1", "") + url.search, body, status: res.status });
    return res;
  };
  window.fakeRaindrop = {
    log,
    items: () => load().items,
    lag: (all = false) => {
      listed = { items: load().items, all };
      localStorage.setItem(`${KEY}-listed`, JSON.stringify(listed));
    },
    reset: (n) => {
      if (n !== undefined) opts.seed = n;
      db = seed();
      save();
    },
  };
})();
