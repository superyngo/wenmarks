// Purpose: serves the built web client (MVP plan M2.4, spec §2): static files only, no-store on
//          every response so a deploy shows at the next load, wasm with its MIME type, and gzip
//          for what shrinks (D100), and the headers that `_headers` lists for all files (ADR 0005).
// Usage:   bun serve.ts <root> [port]   (root: the folder with index.html; port 3340 by default)
// Writes:  nothing; logs one line per start to stdout.
import { resolve, sep } from "node:path";

const root = resolve(process.argv[2] ?? "");
const port = Number(process.argv[3] ?? 3340);
if (!(await Bun.file(`${root}/index.html`).exists())) {
  console.error(`serve.ts: no index.html in ${root}`);
  process.exit(2);
}

// The form is Cloudflare's: a path, then its headers indented. Only the part for `/*` is sent here.
const EVERY = Object.fromEntries(
  (await Bun.file(`${root}/_headers`).text()).split(/\n(?=\S)/)[0]!.trim().split("\n").slice(1).map((line) => {
    const at = line.indexOf(":");
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }),
);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const GZIP = [".html", ".js", ".css", ".wasm"];

const server = Bun.serve({
  hostname: "0.0.0.0",
  port,
  // Never Bun's development error page: it shows the stack and local paths to the network.
  development: false,
  async fetch(req) {
    const headers = { ...EVERY, "Cache-Control": "no-store" };
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url).pathname);
    } catch {
      return new Response("bad request", { status: 400, headers });
    }
    if (path.includes("\0")) return new Response("bad request", { status: 400, headers });
    const file = resolve(root, `.${path.endsWith("/") ? `${path}index.html` : path}`);
    if (file !== root && !file.startsWith(root + sep)) return new Response("not found", { status: 404, headers });
    const f = Bun.file(file);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method", { status: 405, headers });
    if (!(await f.exists())) return new Response("not found", { status: 404, headers });
    const ext = file.slice(file.lastIndexOf("."));
    const typed = { ...headers, "Content-Type": TYPES[ext] ?? "application/octet-stream" };
    const gzip = GZIP.includes(ext) && /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "");
    if (!gzip) return new Response(f, { headers: typed });
    return new Response(Bun.gzipSync(await f.bytes()), { headers: { ...typed, "Content-Encoding": "gzip" } });
  },
});
console.log(`wenmarks: serving ${root} on http://${server.hostname}:${server.port}`);
