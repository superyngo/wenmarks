# wenmarks

A personal bookmark manager on top of your Raindrop.io account. It shows path tags (`/dev/web`) as a
tree and as a flat list, works on desktop and iPhone, and keeps a local copy so browsing stays fast.
It is written for its owner's use; the interface opens in the browser's language (繁體中文, 简体中文,
English, 日本語).

It is served at <https://wenmarks.turkeyang.net>. To use it you need your own Raindrop token (a test
token from Raindrop's Settings, Integrations), pasted into the app. The token stays in your browser
and goes only to Raindrop: see [Privacy](PRIVACY.md).

## Layout

- `crates/`: the headless core in Rust, compiled to WebAssembly.
- `web/`: the web host in TypeScript.
- `design/`: the design system and page mock-ups.
- `docs/`: specs, plans, decisions and references; start at [CONTEXT.md](CONTEXT.md).

## Build

Needs Rust with the `wasm32-unknown-unknown` target, [wasm-pack](https://github.com/rustwasm/wasm-pack)
and [Bun](https://bun.sh).

```sh
scripts/build-web              # builds web/dist
bun web/serve.ts web/dist      # serves it on port 3340, on all interfaces
```

`scripts/check-core` checks the core; `scripts/check-web` runs the browser tests (macOS with Chrome).

## License

[MIT](LICENSE).
