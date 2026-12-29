// Purpose: runs the built web client in a real browser over `web/smoke/fake-raindrop.js`, for the
//          tests in this folder (D96). Every use of `Bun.WebView`, which Bun marks experimental, is here.
// Usage:   `browserTest("name", { phone: true }, async (p) => { … })`; run by scripts/check-web.
//          `WENMARKS_DIST` names the build under test (default `web/dist`).
// Writes:  nothing on disk; each browser runs on a temporary profile.
import { test } from "bun:test";
import { resolve } from "node:path";

const DIST = resolve(process.env.WENMARKS_DIST ?? `${import.meta.dir}/../dist`);
const FAKE = await Bun.file(`${import.meta.dir}/../smoke/fake-raindrop.js`).text();
const WAIT_MS = 8_000;

export type Engine = "chrome" | "webkit";
/// What a rule does to one API call: nothing, no network, served but its answer lost, no answer ever, a status, a 429 that ends in
/// `retryIn` seconds, or served as the last call allowed for `spent` seconds.
type Verdict = "net" | "lost" | "hang" | number | { retryIn: number } | { spent: number } | undefined;
export type Rule = (method: string, path: string, query: Record<string, string>) => Verdict | Promise<Verdict>;
type Call = { method: string; path: string; body: any; status: number };

type Options = {
  /// WebKit gets no `keydown` for Enter, Tab and the arrow keys and no drag, so it is asked for by name.
  engines?: Engine[];
  phone?: boolean;
  token?: boolean;
  /// Tagged bookmarks in the fake account.
  seed?: number;
  /// A file of the build that is not found the first time the page asks for it.
  missOnce?: string;
  /// The browser refuses IndexedDB on the first load.
  noDatabaseOnce?: boolean;
  /// In force from the first request on. It runs in the page, so it can use nothing from the test.
  rule?: Rule;
};

// The page's own names for the tests, set before the app loads.
declare global {
  interface Window {
    fakeRaindrop: { log: Call[]; items(): any[]; reset(n?: number): void; lag(all?: boolean): void };
    rule: Rule | null;
    errors: string[];
    advance(ms: number): void;
    /// What the page has under way, and when that last changed.
    busy: { count: number; at: number };
  }
}

/// Runs in the page before the app: page errors, a clock the test moves, and the failure rules.
/// Timers of 5 s and longer wait for `advance`; shorter ones run by themselves. API calls, cache
/// transactions and timers under 2 s (the request pace, the search box; not a toast) count as busy.
function clock(): void {
  const HELD_FROM = 5_000;
  const BUSY_UNDER = 2_000;
  window.busy = { count: 0, at: 0 };
  const busy = (by: 1 | -1) => (window.busy = { count: window.busy.count + by, at: performance.now() });
  window.errors = [];
  addEventListener("error", (e) => window.errors.push((e as ErrorEvent).message));
  document.addEventListener("securitypolicyviolation", (e) => window.errors.push(`policy: ${e.violatedDirective} ${e.blockedURI}`));
  addEventListener("unhandledrejection", (e) => window.errors.push(String((e as PromiseRejectionEvent).reason)));
  const [set, clear, now] = [window.setTimeout.bind(window), window.clearTimeout.bind(window), Date.now.bind(Date)];
  const held = new Map<number, { at: number; run: () => void }>();
  const short = new Set<number>();
  let skew = 0;
  let id = 1e9;
  Date.now = () => now() + skew;
  const hold = (key: number, ms: number, run: () => void) => held.set(key, { at: Date.now() + ms, run });
  window.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...args: unknown[]) => {
    if (ms < BUSY_UNDER) {
      busy(1);
      const key: number = set(() => {
        short.delete(key);
        try {
          f(...args);
        } finally {
          busy(-1);
        }
      }, ms);
      short.add(key);
      return key;
    }
    if (ms < HELD_FROM) return set(f, ms, ...args);
    hold(++id, ms, () => f(...args));
    return id;
  }) as typeof window.setTimeout;
  window.clearTimeout = (key) => {
    if (held.delete(Number(key))) return;
    clear(Number(key));
    if (short.delete(Number(key))) busy(-1);
  };
  window.setInterval = ((f: () => void, ms: number) => {
    const key = ++id;
    const again = () =>
      hold(key, ms, () => {
        again();
        f();
      });
    again();
    return key;
  }) as typeof window.setInterval;
  AbortSignal.timeout = (ms) => {
    const c = new AbortController();
    window.setTimeout(() => c.abort(new DOMException("timed out", "TimeoutError")), ms);
    return c.signal;
  };
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    busy(1);
    for (const end of ["complete", "abort"]) tx.addEventListener(end, () => busy(-1));
    return tx;
  };
  window.advance = (ms) => {
    skew += ms;
    for (const [key, h] of [...held]) {
      if (h.at <= Date.now() && held.delete(key)) h.run();
    }
  };
}

/// Runs in the page after the fake: applies `window.rule` to each API call.
function rules(): void {
  const next = window.fetch;
  const answer = async (input: string | URL, init: RequestInit): Promise<Response> => {
    const url = new URL(input, location.href);
    const verdict = url.host === "api.raindrop.io"
      ? await window.rule?.(init.method ?? "GET", url.pathname.replace("/rest/v1", ""), Object.fromEntries(url.searchParams))
      : undefined;
    if (verdict === "lost") await next(input, init);
    if (verdict === "net" || verdict === "lost") throw new TypeError("no network");
    if (verdict === "hang") {
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    }
    if (typeof verdict === "object") {
      const spent = "spent" in verdict;
      const reset = String(Math.floor(Date.now() / 1000) + (spent ? verdict.spent : verdict.retryIn));
      const headers = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset };
      return spent ? new Response(await (await next(input, init)).text(), { headers }) : new Response("{}", { status: 429, headers });
    }
    if (typeof verdict === "number") return new Response('{"result":false,"errorMessage":"refused"}', { status: verdict });
    return next(input, init);
  };
  const busy = (by: 1 | -1) => (window.busy = { count: window.busy.count + by, at: performance.now() });
  window.fetch = ((input: string | URL, init: RequestInit = {}) => {
    busy(1);
    return answer(input, init).finally(() => busy(-1));
  }) as typeof window.fetch;
}

// The headers for all files, as Cloudflare and serve.ts send them; a build before ADR 0005 has none.
const HEADERS_FILE = Bun.file(`${DIST}/_headers`);
const EVERY = Object.fromEntries(
  ((await HEADERS_FILE.exists()) ? await HEADERS_FILE.text() : "").split(/\n(?=\S)/)[0]!.trim().split("\n").slice(1)
    .map((line) => line.trim().split(/: (.*)/).slice(0, 2)),
);

/// A server on its own port, so an origin of its own: Chrome shares storage between its pages.
function serve(o: Options) {
  const first = [
    `window.FAKE_RAINDROP = { seed: ${o.seed ?? 40}, latency: 10 };`,
    o.token === false ? "" : `if (!sessionStorage.used) { sessionStorage.used = 1; localStorage.setItem("wenmarks.token", "x"); }`,
    `window.rule = ${o.rule?.toString() ?? "null"};`,
    o.noDatabaseOnce
      ? `if (!sessionStorage.refused) { sessionStorage.refused = 1; indexedDB.open = () => { throw new DOMException("no database"); }; }`
      : "",
    `(${clock})();`,
    FAKE,
    `(${rules})();`,
  ].join("\n");
  let miss = o.missOnce;
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/blank") return new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
      if (path === "/first.js") return new Response(first, { headers: { "content-type": "text/javascript" } });
      if (path === "/") {
        const html = await Bun.file(`${DIST}/index.html`).text();
        return new Response(html.replace("<head>", '<head><script src="/first.js"></script>'), {
          headers: { ...EVERY, "content-type": "text/html" },
        });
      }
      if (path === miss) {
        miss = undefined;
        return new Response("", { status: 404 });
      }
      const file = Bun.file(DIST + path);
      return (await file.exists()) ? new Response(file, { headers: EVERY }) : new Response("", { status: 404 });
    },
  });
}

export class Page {
  constructor(private view: Bun.WebView, private url: string) {}

  /// Calls `fn` in the page. It can use nothing from the test but its JSON arguments.
  eval<A extends unknown[], T>(fn: (...args: A) => T, ...args: A): Promise<Awaited<T>> {
    return this.view.evaluate(`(${fn})(...${JSON.stringify(args)})`) as Promise<Awaited<T>>;
  }

  /// Waits until `fn` is truthy in the page, and returns what it gave.
  async until<A extends unknown[], T>(fn: (...args: A) => T, ...args: A): Promise<Awaited<T>> {
    const end = performance.now() + WAIT_MS;
    for (;;) {
      const got = await this.eval(fn, ...args);
      if (got) return got;
      if (performance.now() > end) {
        const seen = await this.eval(() => `${window.errors.join("; ")}\n${document.body.innerText.slice(0, 600)}`);
        throw new Error(`never true: ${fn} ${JSON.stringify(args)}\npage: ${seen}`);
      }
      await Bun.sleep(15);
    }
  }

  /// Real time, long enough for the app to do what it must not do. For what it must do, `until` or `idle`.
  settle(): Promise<void> {
    return Bun.sleep(250);
  }

  /// The app has done all it had under way, however long that took. The short quiet at the end covers
  /// the gap between an answer and what it leads to.
  async idle(): Promise<void> {
    await this.eval(() => void (window.busy.at = performance.now()));
    await this.until(() => window.busy.count === 0 && performance.now() - window.busy.at > 100);
  }

  /// Waits until the element's text has `text` in it.
  shows(selector: string, text: string): Promise<boolean> {
    return this.until((s, t) => document.querySelector<HTMLElement>(s)?.innerText.includes(t) === true, selector, text);
  }

  async load(): Promise<void> {
    await this.view.navigate(this.url);
  }

  /// The first pull has ended and editing is on.
  async ready(): Promise<void> {
    await this.until(() => document.querySelector("[draggable=true], [data-act=drill]") !== null);
  }

  has(selector: string): Promise<boolean> {
    return this.eval((s) => document.querySelector(s) !== null, selector);
  }

  see(selector: string): Promise<boolean> {
    return this.until((s) => document.querySelector(s) !== null, selector);
  }

  gone(selector: string): Promise<boolean> {
    return this.until((s) => document.querySelector(s) === null, selector);
  }

  text(selector = "body"): Promise<string> {
    return this.eval((s) => document.querySelector<HTMLElement>(s)?.innerText ?? "", selector);
  }

  value(selector: string): Promise<string> {
    return this.eval((s) => document.querySelector<HTMLInputElement>(s)?.value ?? "", selector);
  }

  /// A real click, with a row out of its list's sight scrolled in first: the element must not be covered.
  async click(selector: string, modifiers: ("Shift" | "Control" | "Alt" | "Meta")[] = []): Promise<void> {
    await this.see(selector);
    await this.eval((s) => document.querySelector(s)?.scrollIntoView({ block: "nearest" }), selector);
    await this.view.click(selector, { modifiers });
  }

  /// Chrome only. A click whose button stays down until `during` is done.
  async clickSlowly(selector: string, during: () => Promise<void>): Promise<void> {
    await this.see(selector);
    const at = await this.eval((s) => {
      const r = (document.querySelector(s) as Element).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, selector);
    const mouse = (type: string) => this.view.cdp("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    await mouse("mousePressed");
    await during();
    await mouse("mouseReleased");
  }

  /// The desktop's filters as drawn: the chips in order with their look, then the text (D134).
  filters(): Promise<string> {
    return this.eval(() => {
      const mark = (c: Element) => (c.classList.contains("border-dashed") ? "|" : c.classList.contains("text-danger") ? "-" : "");
      const chips = [...document.querySelectorAll<HTMLElement>("#chips [data-chip]")].map((c) => mark(c) + c.dataset.chip);
      return [...chips, `"${document.querySelector<HTMLInputElement>("#query")?.value}"`].join(" ");
    });
  }

  press(key: string, ...modifiers: ("Shift" | "Control" | "Alt" | "Meta")[]): Promise<void> {
    return this.view.press(key, { modifiers }) as Promise<void>;
  }

  /// Replaces what a field holds. Waits two frames first: WebKit runs a new dialog's `autofocus` in
  /// a later frame, which would take the focus from the field being typed in (D117).
  async fill(selector: string, text: string): Promise<void> {
    await this.see(selector);
    await this.eval(async (s) => {
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
      const field = document.querySelector<HTMLInputElement>(s);
      field?.focus();
      field?.select();
    }, selector);
    await this.view.type(text);
  }

  type(text: string): Promise<void> {
    return this.view.type(text) as Promise<void>;
  }

  /// Moves the page's clock and runs the timers that came due.
  advance(ms: number): Promise<void> {
    return this.eval((n) => window.advance(n), ms);
  }

  rule(rule: Rule | null): Promise<void> {
    return this.view.evaluate(`void (window.rule = ${rule})`) as Promise<void>;
  }

  /// The API calls the fake answered whose `METHOD /path` starts with `prefix`; not those a rule stopped.
  calls(prefix: string): Promise<Call[]> {
    return this.eval((p) => window.fakeRaindrop.log.filter((c) => `${c.method} ${c.path}`.startsWith(p)), prefix);
  }

  /// The page's errors so far; what the policy blocked starts with `policy:`.
  errors(): Promise<string[]> {
    return this.eval(() => window.errors);
  }

  /// The calls that changed the account.
  async writes(): Promise<string[]> {
    return (await this.calls("")).filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
  }

  /// Chrome only: takes the network away from the page, or gives it back; the app has heard of it.
  async offline(on: boolean): Promise<void> {
    await this.eval((event) => {
      sessionStorage.removeItem("heard");
      addEventListener(event, () => sessionStorage.setItem("heard", event), { once: true });
    }, on ? "offline" : "online");
    await this.view.cdp("Network.emulateNetworkConditions", {
      offline: on,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await this.until(() => sessionStorage.getItem("heard"));
  }

  /// Chrome only: the window narrowed, or the phone turned.
  async resize(width: number, height: number): Promise<void> {
    await this.view.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 1000 });
  }

  /// Another device changes one bookmark in the account.
  elsewhere(id: number, changes: Record<string, unknown>): Promise<void> {
    return this.eval((n, c) => {
      const db = JSON.parse(localStorage.getItem("fake-raindrop") ?? "");
      db.items = db.items.map((i: any) => (i._id === n ? { ...i, ...c } : i));
      localStorage.setItem("fake-raindrop", JSON.stringify(db));
    }, id, changes);
  }

  /// One bookmark as the account has it.
  async stored(id: number): Promise<any> {
    return this.eval((n) => window.fakeRaindrop.items().find((i) => i._id === n), id);
  }

  /// Chrome only. Picks up `from` with the mouse and drops it on `to`; `cancel` ends it there without a drop.
  async drag(from: string, to: string, cancel = false): Promise<void> {
    const v = this.view;
    const middle = (selector: string) =>
      this.eval((s) => {
        const el = document.querySelector(s);
        if (el === null) throw new Error(`nothing to drag at ${s}`);
        // Its content, not its box, so that a text drag starts on the text.
        const content = document.createRange();
        content.selectNodeContents(el);
        const r = content.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, selector);
    const mouse = (type: string, x: number, y: number) =>
      v.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });
    await v.cdp("Input.setInterceptDrags", { enabled: true });
    const picked = new Promise<unknown>((done) =>
      v.addEventListener("Input.dragIntercepted", (e) => done((e as MessageEvent).data.data), { once: true })
    );
    const a = await middle(from);
    await mouse("mousePressed", a.x, a.y);
    // On a Mac, text is dragged only after a short hold; before it the move selects instead.
    await Bun.sleep(250);
    await mouse("mouseMoved", a.x + 6, a.y + 6);
    await mouse("mouseMoved", a.x + 12, a.y + 12);
    const data = await Promise.race([picked, Bun.sleep(3_000)]);
    if (data === undefined) throw new Error(`no drag started at ${from}`);
    const b = await middle(to);
    const step = (type: string) => v.cdp("Input.dispatchDragEvent", { type, x: b.x, y: b.y, data });
    await step("dragEnter");
    // A real drag repeats this; the first one draws the highlight, which replaces the row under it.
    for (let i = 0; i < 3; i++) {
      await step("dragOver");
      await Bun.sleep(30);
    }
    await step(cancel ? "dragCancel" : "drop");
    await mouse("mouseReleased", b.x, b.y);
  }
}

/// One test per engine, each on a fresh page and account. A page error fails it.
export function browserTest(name: string, o: Options, body: (p: Page) => Promise<void>): void {
  for (const engine of o.engines ?? ["chrome"]) {
    test.concurrent(`${name} [${engine}${o.phone ? ", phone" : ""}]`, async () => {
      const server = serve(o);
      const size = o.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
      // `url: false`: never the owner's running Chrome.
      const view = new Bun.WebView({ ...size, backend: engine === "chrome" ? { type: "chrome", url: false } : "webkit" });
      try {
        await view.navigate(`${server.url}blank`);
        if (engine === "chrome") {
          await view.cdp("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: o.phone === true });
        }
        const p = new Page(view, server.url.href);
        await p.load();
        await body(p);
        const errors = await p.errors();
        if (errors.length > 0) throw new Error(`page errors: ${errors.join("; ")}`);
      } finally {
        view.close();
        void server.stop(true);
      }
    }, 30_000);
  }
}
