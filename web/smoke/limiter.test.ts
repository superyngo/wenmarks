// The request pace (spec §7.4): a burst, then an even rate, corrected by the response headers.
import { expect, test } from "bun:test";
import { Limiter } from "../src/limiter.ts";

const NOW = Date.UTC(2026, 0, 1);
/// The wait of the call after `n` calls at the same moment.
function after(n: number, path: string, l = new Limiter()): number {
  for (let i = 0; i < n; i++) l.delay(path, NOW);
  return l.delay(path, NOW);
}

test("ten calls go at once, then one every half second", () => {
  expect(after(9, "/raindrops/0")).toBe(0);
  expect(after(10, "/raindrops/0")).toBe(500);
});

test("/tags calls go at half the rate", () => {
  expect(after(10, "/tags/0")).toBe(1000);
});

test("the limit in a response sets the rate", () => {
  const l = new Limiter();
  l.observe("/raindrops/0", { "x-ratelimit-limit": "240" });
  expect(after(10, "/raindrops/0", l)).toBe(250);
});

test("no calls left holds every path until the reset", () => {
  const l = new Limiter();
  l.observe("/raindrops/0", { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(NOW / 1000 + 30) });
  expect(l.delay("/raindrops/0", NOW)).toBe(30_000);
  expect(l.delay("/tags/0", NOW)).toBe(30_000);
  expect(l.delay("/raindrops/0", NOW + 30_000)).toBe(0);
});
