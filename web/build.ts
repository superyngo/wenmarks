// Purpose: builds the static web bundle into web/dist (MVP plan M2.3): the app script (esbuild),
//          the stylesheet (Tailwind 4 over the design tokens), index.html with the build stamp,
//          and the wasm from web/pkg.
// Usage:   bun web/build.ts   (scripts/build-web runs wasm-pack first)
// Writes:  web/dist/ (gitignored), replaced on each run.
import { build } from "esbuild";
import { compile } from "tailwindcss";
import { FAILED, showFailed } from "./src/failed.ts";
import { browserLang } from "./src/strings.ts";
import { COLOR, COLOR_DARK, FONT, RADIUS, SHADOW, TEXT } from "../design/system/theme.ts";

const web = new URL("./", import.meta.url).pathname;
const root = new URL("../", import.meta.url).pathname;
const dist = `${web}dist/`;

const run = (cmd: string[]) => Bun.spawnSync(cmd, { cwd: root }).stdout.toString().trim();
const describe = run(["git", "describe", "--always", "--dirty"]);
const time = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const stamp = `${describe} ${time}`;
const cargo = await Bun.file(`${root}Cargo.toml`).text();
const version = cargo.match(/\[workspace\.package\][^[]*?version\s*=\s*"([^"]+)"/)?.[1] ?? "0.0.0";

await Bun.$`mkdir -p ${dist}`;
for (const old of ["app.js", "app.css", "index.html", "wenmarks_ffi_bg.wasm"]) {
  const f = Bun.file(dist + old);
  if (await f.exists()) await f.delete();
}

// Script.
await build({
  entryPoints: [`${web}src/main.tsx`],
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  sourcemap: false,
  outfile: `${dist}app.js`,
  tsconfig: `${web}tsconfig.json`,
  define: { __VERSION__: JSON.stringify(version), __STAMP__: JSON.stringify(stamp) },
  logLevel: "warning",
});

// Stylesheet: the tokens of design/system/theme.ts and the cascade order of design/system/build.ts.
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const variables = (prefix: string, group: Record<string, string>) =>
  Object.entries(group).map(([name, value]) => `--${prefix}-${kebab(name)}: ${value};`).join(" ");
const textVariables = Object.entries(TEXT).map(([name, [size, lineHeight]]) =>
  `--text-${kebab(name)}: ${size}; --text-${kebab(name)}--line-height: ${lineHeight};`
).join(" ");
const stylesheet = [
  '@import "tailwindcss/theme.css" layer(theme);',
  '@import "tailwindcss/preflight.css" layer(base);',
  `@theme { ${variables("color", COLOR)} ${textVariables} ${variables("radius", RADIUS)} ${variables("shadow", SHADOW)} ${variables("font", FONT)} }`,
  // 深色 (spec §8.10): the same roles under `theme-dark`, which main.tsx puts on <html>.
  `.theme-dark { color-scheme: dark; ${variables("color", COLOR_DARK)} }`,
  await Bun.file(`${root}design/system/styles.css`).text(),
  "@tailwind utilities;",
  // One focus ring in the side tree: a focused saved query takes it from the tag row (D68).
  'aside:has(#saved [data-act="saved"]:focus) .ring-focus { box-shadow: none; }',
].join("\n");
const compiler = await compile(stylesheet, {
  loadStylesheet: async (id, base) => {
    const path = Bun.resolveSync(id, web);
    return { path, base, content: await Bun.file(path).text() };
  },
});
// Candidates: every class-like token in the sources; Tailwind ignores what is not a utility.
const candidates = new Set<string>();
for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan(web)) {
  for (const m of (await Bun.file(web + file).text()).matchAll(/[A-Za-z0-9_:/.\-[\]%#()]+/g)) candidates.add(m[0]);
}
await Bun.write(`${dist}app.css`, compiler.build([...candidates]));

// Page and wasm.
const inline = `
// Paints in the last applied language and theme (wenmarks.prefs, spec §6) before the app loads.
try {
  const p = JSON.parse(localStorage.getItem("wenmarks.prefs") || "{}");
  if (p.theme === "dark" || (p.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("theme-dark");
    document.querySelector('meta[name="theme-color"]').content = "${COLOR_DARK.pane}";
  }
  if (typeof p.lang === "string") document.documentElement.lang = document.documentElement.dataset.lang = p.lang;
} catch {}
// The page for an app that cannot start (D95), here because app.js may be what did not load.
window.startFailed = (why) => {
  const texts = ${JSON.stringify(FAILED)};
  const last = document.documentElement.dataset.lang;
  const show = () => (${showFailed})(texts, last in texts ? last : (${browserLang})(navigator.languages), why);
  if (document.body) show();
  else addEventListener("DOMContentLoaded", show);
};
addEventListener("error", (e) => {
  if (e.target instanceof HTMLScriptElement) startFailed("app.js");
}, true);
`;
// The second line should a script ever get in (D102): only our own scripts run, and the page reaches
// only its origin and the backend. `wasm-unsafe-eval` lets the core compile (Safari 16 or later).
const policy = [
  "default-src 'none'",
  `script-src 'self' 'wasm-unsafe-eval' 'sha256-${new Bun.CryptoHasher("sha256").update(inline).digest("base64")}'`,
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self'",
  "manifest-src 'self'",
  "connect-src 'self' https://api.raindrop.io",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
await Bun.write(
  `${dist}index.html`,
  `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="wenmarks-build" content="${stamp}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="wenmarks">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="${COLOR.pane}">
<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" href="./apple-touch-icon.png">
<title>wenmarks</title>
<script>${inline}</script>
<link rel="stylesheet" href="./app.css">
<script type="module" src="./app.js"></script>
</head>
<body class="m-0 bg-canvas"></body>
</html>
`,
);
await Bun.write(`${dist}wenmarks_ffi_bg.wasm`, Bun.file(`${web}pkg/wenmarks_ffi_bg.wasm`));
// `_headers` (sent by Cloudflare and serve.ts, ADR 0005) and the Home Screen files (M4.2): manifest and icons; the PNGs are rendered from static/icon.svg.
for await (const file of new Bun.Glob("*").scan(`${web}static`)) {
  await Bun.write(dist + file, Bun.file(`${web}static/${file}`));
}
console.log(`web/dist: ${version} (${stamp})`);
