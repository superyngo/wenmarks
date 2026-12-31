# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Puts `/` before every stored path tag of the account (D146).

Usage:
  uv run scripts/slash-tags.py                    reads the account, prints what would change
  uv run scripts/slash-tags.py --execute          copies the account to a file, then changes the tags
  uv run scripts/slash-tags.py --execute --catalog   the same, then the Tag catalog note
  uv run scripts/slash-tags.py --restore COPY [--execute]   puts back tags and note from a copy
  uv run scripts/slash-tags.py --selftest         runs on a fake account; no network
  Options: --plain FILE  one-word tags that stay plain, one per line
           --path FILE   one-word tags that become `/name`, one per line
                         (a one-word tag in neither file stops --execute; one with child tags
                         always becomes `/name`)
           --dir DIR     where copies go (default docs/tmp/claude-scratch/d146, gitignored)

Writes: `PUT /tags/0`, one string per call; where strings differ only in case, `PUT /raindrop/{id}`
        with that bookmark's tags; with --catalog the `note` of the meta raindrop. Deletes nothing.
        It can be stopped and started again: it does what is left.
Token:  secrets/raindrop.env (docs/reference/secrets.md), sent only to api.raindrop.io, never printed.
"""

import argparse
import copy
import datetime as dt
import json
import math
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
API = "https://api.raindrop.io/rest/v1"
CATALOG_LINK = "https://wenmarks.invalid/tag-catalog"
UNTAGGED, UNPLACED = "(untagged)", "(unplaced)"
GAP = {"tags": 1.05, "other": 0.55}  # seconds between calls: 60 and 120 a minute


class Stop(Exception):
    pass


class Api:
    def __init__(self):
        self.token, self.last = None, {}
        for line in (REPO / "secrets/raindrop.env").read_text().splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "RAINDROP_TOKEN":
                self.token = value.strip().strip("'\"")
        if not self.token:
            raise Stop("no RAINDROP_TOKEN in secrets/raindrop.env; ask the owner")

    def call(self, method, path, body=None):
        kind = "tags" if path.startswith("/tags") else "other"
        for attempt in range(4):
            time.sleep(max(0, self.last.get(kind, 0) + GAP[kind] - time.monotonic()))
            self.last[kind] = time.monotonic()
            req = urllib.request.Request(
                API + path, method=method, data=None if body is None else json.dumps(body).encode(),
                headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                if e.code != 429 and e.code < 500:
                    raise Stop(f"{method} {path.split('?')[0]} -> {e.code}") from None
                reset = int(e.headers.get("x-ratelimit-reset") or 0) - time.time()
                time.sleep(min(90, max(5, reset + 1)))
            except (urllib.error.URLError, TimeoutError):
                time.sleep(5)
        raise Stop(f"{method} {path.split('?')[0]} failed 4 times")


def split_esc(s, sep):
    parts, cur, i = [], "", 0
    while i < len(s):
        if s[i] == "\\" and i + 1 < len(s):
            cur, i = cur + s[i:i + 2], i + 2
            continue
        if s[i] == sep:
            parts.append(cur)
            cur = ""
        else:
            cur += s[i]
        i += 1
    return parts + [cur]


def names(tag):
    return [p for p in split_esc(tag, "/") if p]


def pull(api):
    """({id: {tags, link}}, meta raindrop or None); the meta raindrop is no bookmark."""
    marks, meta, page = {}, None, 0
    while True:
        items = api.call("GET", f"/raindrops/0?perpage=50&page={page}&sort=created")["items"]
        for b in items:
            if b["link"] == CATALOG_LINK:
                if meta:
                    raise Stop("two Tag catalogs; merge them in the app first")
                meta = {"id": b["_id"], "note": b.get("note") or ""}
            else:
                marks[b["_id"]] = {"tags": b["tags"], "link": b["link"]}
        if len(items) < 50:
            return marks, meta
        page += 1


def read_catalog(meta):
    if not meta or not meta["note"].strip():
        return None
    note = json.loads(meta["note"])
    if note.get("version") != 1:
        raise Stop("the Tag catalog has an unknown version")
    return note


def mapping(strings, plain, path):
    """{old: new} for what changes, and the one-word tags nobody decided on."""
    parents = {names(s)[0] for s in strings if len(names(s)) > 1}
    new, open_ = {}, []
    for s in sorted(strings):
        parts = names(s)
        if not parts or parts[0] == UNTAGGED:
            continue
        if parts[0] == UNPLACED:
            raise Stop(f"the name {UNPLACED} is reserved; rename that tag first")
        if s.startswith("/"):
            continue
        if len(parts) > 1 or parts[0] in parents or s in path:
            new[s] = "/" + "/".join(parts)
        elif s not in plain:
            open_.append(s)
    return new, open_


def steps(marks, new):
    """Bulk renames, and the bookmarks to write alone because strings differ only in case."""
    folded = {}
    for b in marks.values():
        for t in b["tags"]:
            folded.setdefault(t.casefold(), set()).add(t)
    used = {t for b in marks.values() for t in b["tags"]}
    bulk = [s for s in new if s in used and len(folded[s.casefold()]) == 1]
    mixed = set(new) - set(bulk)
    return bulk, [i for i, b in marks.items() if mixed & set(b["tags"])]


def convert(tags, new):
    return list(dict.fromkeys(new.get(t, t) for t in tags))


def terms(q):
    """The query's terms without their quotes, as the app reads them."""
    out, cur, quoted, seen, i = [], "", False, False, 0
    while i < len(q):
        c = q[i]
        if c == "\\":
            cur, i = cur + q[i:i + 2], i + 2
            continue
        if c == '"':
            quoted, seen = not quoted, True
        elif (c.isspace() or c == ",") and not quoted:
            if cur or seen:
                out.append(cur)
            cur, seen = "", False
        else:
            cur += c
        i += 1
    if quoted:
        raise Stop("a saved query has an open quote; fix it in the app first")
    return out + ([cur] if cur or seen else [])


def new_query(q, plain):
    def alternative(a):
        if a.startswith(("*/", "/")) or len(split_esc(a, "/")) == 1:
            return a
        parts = names(a)
        # `a/` of a tag that stays plain is the keyword.
        if len(parts) == 1 and parts[0] in plain:
            return parts[0]
        return "/" + "/".join(parts)

    out, changed = [], False
    for t in terms(q):
        sign = t[:1] if t[:1] in ("-", "+") else ""
        n = sign + "|".join(alternative(a) for a in split_esc(t[len(sign):], "|"))
        changed |= n != t
        bare = len(split_esc(n, ",")) == 1 and not any(c.isspace() for c in n)
        out.append(n if bare and n else f'"{n}"')
    return " ".join(out) if changed else q


def new_catalog(note, new, plain):
    note = copy.deepcopy(note)
    tags = {}
    for k, v in note.get("tags", {}).items():
        k = new.get(k, k)
        tags[k] = {**v, **tags.get(k, {})}
    note["tags"] = tags
    for name, q in note.get("queries", {}).items():
        if isinstance(q, str):
            note["queries"][name] = new_query(q, plain)
        elif isinstance(q, dict):
            if "q" in q:
                q["q"] = new_query(q["q"], plain)
            place = q.get("in")
            if place and not place.startswith("/"):
                q["in"] = "/" + "/".join(names(place))
    return note


def dump(note):
    return json.dumps(note, ensure_ascii=False, separators=(",", ":"))


def save(folder, marks, meta):
    folder.mkdir(parents=True, exist_ok=True)
    file = folder / f"copy-{dt.datetime.now():%Y%m%d-%H%M%S-%f}.json"
    with os.fdopen(os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        json.dump({"marks": marks, "meta": meta}, f, ensure_ascii=False)
    return file


def run(api, folder, plain=(), path=(), execute=False, catalog=False, say=print):
    marks, meta = pull(api)
    note = read_catalog(meta)
    stored = {t for b in marks.values() for t in b["tags"]}
    in_note = set((note or {}).get("tags", {}))
    new, open_ = mapping(stored | in_note, set(plain), set(path))
    bulk, alone = steps(marks, new)
    touched = sum(any(t in new for t in b["tags"]) for b in marks.values())
    seconds = len(bulk) * GAP["tags"] + len(alone) * 2 * GAP["other"]
    say(f"bookmarks {len(marks)}, different tags {len(stored)}, catalog entries {len(in_note)}, "
        f"saved queries {len((note or {}).get('queries', {}))}")
    say(f"already with /: {sum(t.startswith('/') for t in stored)}; to change: "
        f"{sum(t in new for t in stored)} tags on {touched} bookmarks")
    say(f"calls: {len(bulk)} renames, {len(alone)} bookmarks one by one; "
        f"about {math.ceil(seconds / 60)} min, plus reading the account again")
    if open_:
        count = {s: sum(s in b["tags"] for b in marks.values()) for s in open_}
        say(f"one-word tags without child tags, not decided: {len(open_)}")
        for s in sorted(open_, key=lambda s: (-count[s], s)):
            say(f"  {count[s]:5}  {s}")
    note_after = new_catalog(note, new, plain) if note else None
    if note_after and len(dump(note_after).encode("utf-16-le")) // 2 > 10_000:
        raise Stop("the Tag catalog would pass 10,000 characters")
    if not execute:
        return
    if open_:
        raise Stop("decide on the one-word tags first (--plain, --path)")
    say(f"copy: {save(folder, marks, meta)}")
    for n, s in enumerate(bulk, 1):
        api.call("PUT", "/tags/0", {"tags": [s], "replace": new[s]})
        if n % 25 == 0:
            say(f"  {n}/{len(bulk)}")
    for i in alone:
        now = api.call("GET", f"/raindrop/{i}")["item"]["tags"]
        if convert(now, new) != now:
            api.call("PUT", f"/raindrop/{i}", {"tags": convert(now, new)})
    after, _ = pull(api)
    wrong = [i for i, b in marks.items()
             if i in after and set(after[i]["tags"]) != set(convert(b["tags"], new))]
    gone = len(marks.keys() - after.keys())
    left = sum(t in new for b in after.values() for t in b["tags"])
    say(f"read again: {len(after)} bookmarks, {len(wrong)} with other tags than expected, "
        f"{gone} gone, {left} old tags left")
    if wrong or left:
        raise Stop(f"not as expected, look before going on: {wrong[:10]}")
    if catalog and note:
        now = api.call("GET", f"/raindrop/{meta['id']}")["item"].get("note") or ""
        if now != meta["note"]:
            raise Stop("the Tag catalog changed meanwhile; run again")
        if note_after != note:
            api.call("PUT", f"/raindrop/{meta['id']}", {"note": dump(note_after)})
            now = api.call("GET", f"/raindrop/{meta['id']}")["item"]["note"]
            if json.loads(now) != note_after:
                raise Stop("the Tag catalog was not kept as written")
        say("catalog done")


def restore(api, file, execute=False, say=print):
    old = json.loads(pathlib.Path(file).read_text())
    marks, meta = pull(api)
    todo = [(i, b["tags"]) for i, b in ((int(i), b) for i, b in old["marks"].items())
            if i in marks and set(marks[i]["tags"]) != set(b["tags"])]
    note = bool(old["meta"] and meta and old["meta"]["note"] != meta["note"])
    say(f"to put back: {len(todo)} bookmarks, catalog: {'yes' if note else 'no'}")
    if execute:
        for i, tags in todo:
            api.call("PUT", f"/raindrop/{i}", {"tags": tags})
        if note:
            api.call("PUT", f"/raindrop/{meta['id']}", {"note": old["meta"]["note"]})


class Fake:
    """The part of Raindrop in use: renames fold case. `die` stops it after that many writes."""

    def __init__(self, tags, note):
        self.items = [{"_id": n, "link": f"https://e.x/{n}", "tags": t} for n, t in enumerate(tags, 1)]
        self.items.append({"_id": 999, "link": CATALOG_LINK, "tags": [], "note": dump(note)})
        self.die, self.writes = None, 0

    def call(self, method, path, body=None):
        if method == "GET" and path.startswith("/raindrops/0"):
            page = int(path.split("&page=")[1].split("&")[0])
            return {"items": copy.deepcopy(self.items[page * 50:page * 50 + 50])}
        if method == "PUT":
            if self.writes == self.die:
                raise Stop("fake stop")
            self.writes += 1
        if path == "/tags/0":
            old = body["tags"][0].casefold()
            for b in self.items:
                b["tags"] = list(dict.fromkeys(
                    body["replace"] if t.casefold() == old else t for t in b["tags"]))
            return {}
        item = next(b for b in self.items if b["_id"] == int(path.split("/")[2]))
        item.update(body or {})
        return {"item": copy.deepcopy(item)}


def selftest():
    import tempfile
    tags = [["dev/rust", "repo"], ["Dev/rust"], ["dev"], [], ["/dev/rust", "dev/rust"], ["m/I\\/O"],
            ["I\\/O", "later"], ["a b/c"], ["x//y"]] + [["bulk/t"]] * 60
    note = {"version": 1, "tags": {"dev/rust": {"description": "d"}, "empty": {}, "later": {}},
            "settings": {"lang": "en"}, "keep": 1, "queries": {
                "s": 'repo dev/ -"a b/c" */x/y rust|dev/rust later/ (untagged)',
                "o": {"q": "k", "in": "dev/rust"}}}
    want = [["/dev/rust", "repo"], ["/Dev/rust"], ["/dev"], [], ["/dev/rust"], ["/m/I\\/O"],
            ["I\\/O", "/later"], ["/a b/c"], ["/x/y"]] + [["/bulk/t"]] * 60
    plain, path = ["repo", "I\\/O"], ["later", "empty"]
    quiet = lambda *_: None
    with tempfile.TemporaryDirectory(dir=REPO / "docs/tmp") as d:
        d = pathlib.Path(d)

        def result(f):
            return [b["tags"] for b in f.items[:-1]]
        f = Fake(tags, note)
        run(f, d, say=quiet)
        assert f.writes == 0 and not list(d.iterdir()), "a dry run writes nothing"
        try:
            run(f, d, plain, [], True, say=quiet)
            raise AssertionError("undecided tags must stop it")
        except Stop:
            assert f.writes == 0
        run(f, d, plain, path, True, True, quiet)
        assert result(f) == want, result(f)
        got, total = json.loads(f.items[-1]["note"]), f.writes
        assert got["tags"] == {"/dev/rust": {"description": "d"}, "/empty": {}, "/later": {}}, got
        assert got["queries"]["s"] == \
            'repo /dev -"/a b/c" */x/y rust|/dev/rust /later (untagged)'.replace('-"/', '"-/'), got
        assert got["queries"]["o"] == {"q": "k", "in": "/dev/rust"}
        assert got["settings"] == note["settings"] and got["keep"] == 1
        run(f, d, plain, path, True, True, quiet)
        assert f.writes == total, "a second run has nothing to do"
        copies = sorted(d.iterdir())
        restore(f, copies[0], True, quiet)
        assert result(f) == tags and json.loads(f.items[-1]["note"]) == note
        for die in range(total):  # stopped after every write, then started again
            f = Fake(tags, note)
            f.die = die
            try:
                run(f, d, plain, path, True, True, quiet)
                raise AssertionError("not stopped")
            except Stop:
                f.die = None
            run(f, d, plain, path, True, True, quiet)
            assert result(f) == want and json.loads(f.items[-1]["note"]) == got, die
    print(f"selftest ok, stopped after each of {total} writes")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    for flag in ("--execute", "--catalog", "--selftest"):
        ap.add_argument(flag, action="store_true")
    for opt in ("--plain", "--path", "--restore"):
        ap.add_argument(opt, type=pathlib.Path)
    ap.add_argument("--dir", type=pathlib.Path, default=REPO / "docs/tmp/claude-scratch/d146")
    a = ap.parse_args()
    lines = lambda f: [x for x in f.read_text().splitlines() if x] if f else []
    try:
        if a.selftest:
            selftest()
        elif a.restore:
            restore(Api(), a.restore, a.execute)
        else:
            run(Api(), a.dir, lines(a.plain), lines(a.path), a.execute, a.catalog)
    except Stop as e:
        sys.exit(f"STOPPED: {e}")


if __name__ == "__main__":
    main()
