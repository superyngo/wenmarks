# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Count occurrences of the Raindrop token in the staged diff and in given paths.

Usage:  uv run scripts/check-no-token.py [PATH ...]
        PATH is a file or a directory (searched recursively, binary files included).

Writes: nothing. Prints one line, the total count, and never the token or where it was found.
Exit:   0 when the count is 0, 1 when it is above 0, 2 when the token file is missing or empty
        or a PATH does not exist.
Callers: the owner and agents before committing fixtures or build output
         (docs/reference/secrets.md, MVP plan M0.1).
"""

import pathlib
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent
ENV_FILE = REPO / "secrets" / "raindrop.env"


def load_token() -> bytes:
    if not ENV_FILE.is_file():
        return b""
    for line in ENV_FILE.read_text().splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip() == "RAINDROP_TOKEN":
            return value.strip().strip("'\"").encode()
    return b""


def files_under(path: pathlib.Path):
    if path.is_file():
        yield path
    elif path.is_dir():
        yield from (p for p in sorted(path.rglob("*")) if p.is_file())


def main() -> int:
    token = load_token()
    if not token:
        print("token file missing or has no RAINDROP_TOKEN", file=sys.stderr)
        return 2
    staged = subprocess.run(
        ["git", "-C", str(REPO), "diff", "--cached", "--binary"],
        capture_output=True,
        check=True,
    ).stdout
    count = staged.count(token)
    for arg in sys.argv[1:]:
        if not pathlib.Path(arg).exists():
            print(f"no such path: {arg}", file=sys.stderr)
            return 2
        for f in files_under(pathlib.Path(arg)):
            count += f.read_bytes().count(token)
    print(count)
    return 1 if count else 0


if __name__ == "__main__":
    sys.exit(main())
