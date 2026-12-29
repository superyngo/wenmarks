# Workstation

What this repo requires of a host. What a host offers (tools, versions, paths) is in the file that
`~/.config/repo-guides/index.md` names; without that index, check the tools below directly.

| Need | Version | For |
|---|---|---|
| Rust through rustup | 1.98 or later (`rust-version` in `Cargo.toml`), target `wasm32-unknown-unknown`, rustfmt, clippy | `scripts/check-core`, `scripts/build-web` |
| wasm-pack | 0.15.0 used; no lower version tried | `scripts/check-core`, `scripts/build-web` |
| Bun | 1.4.5 or later (`@types/bun` in `web/package.json`) | Web build, tests, `web/serve.ts` |
| uv | any recent | The Python scripts in `scripts/` |
| macOS with Google Chrome | — | `scripts/check-web` (headless Chrome and WebKit) |
