//! Headless core of wenmarks (MVP spec §3).
//!
//! Pure logic only: no filesystem, environment, process, network or clock access.
//! The host performs I/O and passes time in through intents; `tests/no_fs_gate.rs`
//! enforces this.

pub mod backend;
pub mod catalog;
#[cfg(test)]
pub(crate) mod fake;
pub mod health;
pub mod ops;
pub mod path;
pub mod pool;
pub mod query;
pub mod record;
pub mod session;
pub mod strings;
pub mod sync;
pub mod text;
pub mod views;
