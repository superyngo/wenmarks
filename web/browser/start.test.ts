// The app starts, pulls the account, and shows it again from the cache.
import { expect } from "bun:test";
import { browserTest } from "./harness.ts";

for (const phone of [false, true]) {
  browserTest("starts, lists the account, and shows it again without a network", {
    phone,
    engines: ["chrome", "webkit"],
    rule: () => (sessionStorage.getItem("cut") ? "net" : undefined),
  }, async (p) => {
    await p.ready();
    expect(await p.text()).toContain("閱讀");
    await p.idle();
    await p.eval(() => sessionStorage.setItem("cut", "1"));
    await p.load();
    await p.until(() => document.body.innerText.includes("閱讀"));
    expect(await p.calls("")).toEqual([]);
  });
}

browserTest("D102: a script that got in cannot run, and nothing can be sent elsewhere", { engines: ["chrome", "webkit"] }, async (p) => {
  await p.ready();
  expect(await p.errors()).toEqual([]);
  await p.eval(async () => {
    const script = document.createElement("script");
    script.textContent = "document.title = 'got in'";
    document.head.append(script);
    const box = document.createElement("div");
    box.innerHTML = `<img src="./none.png" onerror="document.title = 'got in'"><img src="https://example.com/x.png">`;
    document.body.append(box);
    const form = document.createElement("form");
    form.action = "https://example.com/";
    document.body.append(form);
    form.submit();
    // Not `fetch`, which the fake Raindrop replaces.
    navigator.sendBeacon("https://example.com/", "token");
  });
  await p.until(() => window.errors.length >= 5);
  expect(await p.eval(() => document.title)).toBe("wenmarks");
  expect((await p.errors()).map((e) => e.split(" ")[1]).sort()).toEqual(["connect-src", "form-action", "img-src", "script-src-attr", "script-src-elem"]);
  await p.eval(() => void (window.errors = []));
});
