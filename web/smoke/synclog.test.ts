// The sync record (D123): what it keeps, joins and leaves out.
import { beforeEach, expect, test } from "bun:test";
import { reason } from "../src/http.ts";
import * as synclog from "../src/synclog.ts";

const stored = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
} as Storage;

beforeEach(() => synclog.clear());

const page = (n: number, end = "200") => synclog.done(synclog.begin("GET", "/raindrops/0", [["page", String(n)]]), end);
const texts = () => synclog.shown().map((l) => l.split(" · ").slice(1).join(" · ").replace(/\d\.\d s/, "T"));

test("answered pages in a row are one line; an error and what follows it are not", () => {
  for (const n of [0, 1, 2]) page(n);
  page(3, "TimeoutError: timed out");
  page(3);
  page(4);
  expect(texts()).toEqual([
    "GET /raindrops/0 p3-4 · 200 · T",
    "GET /raindrops/0 p3 · TimeoutError: timed out · T",
    "GET /raindrops/0 p0-2 · 200 · T",
  ]);
});

test("a request without an answer is there after a restart, and what is searched is not", () => {
  synclog.begin("GET", "/raindrops/0", [["search", "secret"], ["page", "0"]]);
  synclog.load();
  expect(texts()).toEqual(["GET /raindrops/0 search p0 · no answer"]);
  expect([...stored.values()].join()).not.toContain("secret");
});

test("only the last 100 lines stay, and a late answer after signing out adds none", () => {
  for (let i = 0; i < 130; i++) synclog.event(`e${i}`);
  expect(texts().length).toBe(100);
  expect(texts()[0]).toBe("e129");
  const line = synclog.begin("GET", "/user", []);
  synclog.clear();
  synclog.done(line, "200");
  expect(texts()).toEqual([]);
});

test("an error about the header never repeats the token", () => {
  expect(reason(new TypeError("Load failed"))).toBe("TypeError: Load failed");
  expect(reason(new TypeError("Header 'Authorization' has invalid value: 'Bearer abc'"))).toBe("TypeError");
});
