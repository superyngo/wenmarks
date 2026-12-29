# 0002 — Core and host stack

Date: 2026-12-17
Status: Accepted

## Context

The MVP is a Rust headless core compiled to wasm, driven by a thin TypeScript web host (MVP spec
§3; [implementation plan](../plan/2026-12-17-mvp-implementation.md) Decisions and M1.1). The
dev profile records core dependencies as an ADR once code builds on them. The core must build for
`wasm32-unknown-unknown` with no randomness or clock source, and must load 10,000 bookmarks in
under 1 s (spec §6).

## Decision

Core crate `wenmarks-core` (edition 2024, rustc 1.98), workspace dependencies:

| Crate | Version | Why |
|---|---|---|
| `serde` (derive), `serde_json` | 1.0.230, 1.0.157 | Records, cache, intents, snapshots and effects cross the wasm boundary and the network as JSON |
| `roaring` | 0.12.0 | Direct and subtree member sets per tag node; fast unions and intersections for queries and counts |
| `rustc-hash` | 2.1.5 | Deterministic hashing with no `getrandom`, so maps build on wasm32 and iterate the same way in tests |
| `caseless` | 0.2.2 | Full Unicode case folding for case-insensitive queries and case-variant detection |
| `proptest` | 1.12.0, dev only | Round-trip and model-vs-linear-scan property tests |

Host stack:

- `wenmarks-ffi` exposes the session through `wasm-bindgen` and `serde-wasm-bindgen`, built by
  `wasm-pack --target web` with `wasm-opt = false`; it holds no logic.
- The web host is TypeScript on the DOM with no UI framework, bundled by `esbuild`, with `bun`
  as the runner and test tool, following confy.
- The release profile optimizes for size (`opt-level = "z"`, LTO, one codegen unit): the wasm
  bundle is the only release artifact.

`Cargo.lock` is committed and pins the exact versions.

## Alternatives rejected

- **std `HashMap`.** Randomly seeded; deterministic iteration would need a custom hasher anyway.
- **Simple lowercase instead of `caseless`.** Misses full folding (`ß` = `ss`), which the
  case-variant health check and queries rely on.
- **A UI framework in the host.** The core owns state and the host only renders snapshots; a
  framework adds build weight without taking on any logic.

## Consequences

- Changing any of these crates, or adding a runtime dependency to the core, needs a new ADR.
- `tests/no_fs_gate.rs` keeps I/O and clocks out of the core, so time enters only through intents.
