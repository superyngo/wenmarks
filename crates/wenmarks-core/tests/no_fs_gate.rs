//! Boundary gate (MVP spec §3): `wenmarks-core` runtime code never touches the
//! filesystem, the environment, processes, the network or the clock. The host
//! owns all I/O and passes time in through intents.
//!
//! Walks `src/`, skips each file's trailing `#[cfg(test)]` module and any
//! `tests.rs` file, and fails on a forbidden token in the remaining runtime
//! code. This file lives under `tests/`, outside the scanned tree.

use std::fs;
use std::path::Path;

const FORBIDDEN: &[&str] = &[
    "std::fs",
    "std::env",
    "std::process",
    "std::net",
    "SystemTime",
    "Instant",
];

#[test]
fn core_runtime_is_io_and_clock_free() {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut violations = Vec::new();
    scan(&src, &mut violations);
    assert!(
        violations.is_empty(),
        "wenmarks-core runtime code must stay free of I/O and clocks \
         (move it to the host); offending lines:\n{}",
        violations.join("\n")
    );
}

fn scan(dir: &Path, out: &mut Vec<String>) {
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            scan(&path, out);
            continue;
        }
        if path.extension().and_then(|e| e.to_str()) != Some("rs")
            || path.file_name().and_then(|f| f.to_str()) == Some("tests.rs")
        {
            continue;
        }
        let text = fs::read_to_string(&path).unwrap();
        let runtime = match text.find("#[cfg(test)]") {
            Some(i) => &text[..i],
            None => text.as_str(),
        };
        for (n, line) in runtime.lines().enumerate() {
            for tok in FORBIDDEN {
                if line.contains(tok) {
                    out.push(format!(
                        "{}:{}: `{tok}` in `{}`",
                        path.display(),
                        n + 1,
                        line.trim()
                    ));
                }
            }
        }
    }
}
