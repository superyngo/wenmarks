# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Live probe of the Raindrop.io API for the MVP spec §11 unknowns (MVP plan M0).

Usage:
  uv run scripts/raindrop-probe.py read             read-only calls; prints account aggregates
  uv run scripts/raindrop-probe.py write            prints the write call list; sends nothing
  uv run scripts/raindrop-probe.py write --execute  runs the write probe (owner-approved list only)
  uv run scripts/raindrop-probe.py record LOG...    writes test fixtures from call logs; no network
  Options: --log DIR  where the JSON-lines call log goes
                      (default docs/tmp/claude-scratch/probe, gitignored)
           --out DIR  record: fixture directory
                      (default crates/wenmarks-core/tests/fixtures/raindrop)

Writes: the call log in --log DIR (method, path, status, rate-limit headers, sanitized body;
        never request headers). `write --execute` creates, in the owner's account, one
        collection `wenmarks-probe` and bookmarks under https://example.com/wenmarks-probe/ and
        https://wenmarks.invalid/, tagged only `wenmarks-probe/...`; its cleanup removes those
        tags and moves every probe bookmark and the collection to the trash. It never empties
        the trash. `record` writes one JSON file per endpoint shape to --out, sanitized again
        with the current rules, plus a hand-written 429 marked as such.
Token:  loaded by the script from secrets/raindrop.env (RAINDROP_TOKEN), sent only as
        `Authorization: Bearer` to api.raindrop.io (docs/reference/secrets.md).
Guards: every write is checked before sending: /tags names only `wenmarks-probe/...`; single and
        bulk raindrop writes name only ids created in this run; no search-based bulk write; no
        DELETE /raindrops; the collection delete names only the one created in this run. The
        write run refuses to start if a `wenmarks-probe` tag or collection already exists.
Callers: the owner and agents during M0 (docs/plan/2026-12-17-mvp-implementation.md).
"""

import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
ENV_FILE = REPO / "secrets" / "raindrop.env"
API = "https://api.raindrop.io/rest/v1"
PREFIX = "wenmarks-probe"
TAG = PREFIX + "/"
LINK = "https://example.com/wenmarks-probe/"
CATALOG_LINKS = ["https://wenmarks.invalid/tag-catalog", "https://example.com/wenmarks/tag-catalog"]
MIN_INTERVAL = 0.6  # seconds between calls, ~100 a minute, under the 120 limit


class Refused(Exception):
    pass


def load_token() -> str:
    if ENV_FILE.is_file():
        for line in ENV_FILE.read_text().splitlines():
            key, sep, value = line.partition("=")
            if sep and key.strip() == "RAINDROP_TOKEN":
                return value.strip().strip("'\"")
    sys.exit("secrets/raindrop.env missing or has no RAINDROP_TOKEN; ask the owner")


# ---------------------------------------------------------------- sanitizing

class Sanitizer:
    """Replaces ids and personal fields; keeps probe data and the tag segment structure."""

    ID_KEYS = {"_id", "$id", "oid", "collectionId", "sort"}  # sort is derived from the real id
    KEEP_DOMAINS = {"example.com", "wenmarks.invalid"}
    TEXT_KEYS = {"title", "excerpt", "note", "link", "domain", "slug", "description", "name",
                 "fullName", "email", "avatar", "cover", "url"}
    DROP_KEYS = {"media", "highlights", "collaborators", "files", "file", "cache", "reminder",
                 "creatorRef", "user", "access", "author", "password", "config", "groups"}

    def __init__(self):
        self.ids: dict = {}
        self.segs: dict = {}

    def id(self, v):
        if isinstance(v, str) and v.isdigit():
            v = int(v)
        if isinstance(v, int) and v <= 0:
            return v  # system collections 0, -1, -99
        return self.ids.setdefault(v, 1000 + len(self.ids))

    def tag(self, t: str) -> str:
        if t.startswith(TAG):
            return t
        out = []
        for seg in t.split("/"):
            base = self.segs.setdefault(seg.casefold(), f"t{len(self.segs) + 1}")
            out.append(base.upper() if seg != seg.lower() else base)
        return "/".join(out)

    def __call__(self, v, key=None, tag_ids=False):
        if isinstance(v, dict):
            out = {}
            for k, x in v.items():
                if k in self.DROP_KEYS:  # keep the JSON type so parsers still see the shape
                    out[k] = {"$id": self.id(x["$id"])} if isinstance(x, dict) and "$id" in x \
                        else {} if isinstance(x, dict) else [] if isinstance(x, list) \
                        else "<dropped>" if isinstance(x, str) else x
                else:
                    out[k] = self(x, k, tag_ids)
            return out
        if isinstance(v, list):
            if key == "ids":
                return [self.id(x) for x in v]
            if key == "tags":
                return [self.tag(t) if isinstance(t, str) else t for t in v]
            return [self(x, key, tag_ids) for x in v]
        if key == "_id" and tag_ids and isinstance(v, str):
            return self.tag(v)
        if key in self.ID_KEYS and isinstance(v, (int, str)):
            return self.id(v)
        if key in self.TEXT_KEYS and isinstance(v, str):
            if v == "" or self.probe_owned(key, v):
                return v
            return f"https://example.com/b/{self.id(v)}" if key in ("link", "url") else \
                ("example.com" if key == "domain" else f"<{key}>")
        return v

    def probe_owned(self, key, v: str) -> bool:
        """Only values the probe itself wrote are kept; anything else is the owner's."""
        if key in ("link", "url"):
            return v.startswith(LINK) or v in CATALOG_LINKS
        if key == "domain":
            return v in self.KEEP_DOMAINS
        return key == "title" and v.startswith(PREFIX)


# ---------------------------------------------------------------- http

class Client:
    def __init__(self, log_dir: pathlib.Path, dry: bool):
        self.dry = dry
        self.n = 0
        self.last = 0.0
        self.token = None if dry else load_token()
        self.sanitize = Sanitizer()
        self.created: set = set()
        self.created_collections: set = set()
        log_dir.mkdir(parents=True, exist_ok=True)
        stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
        self.log = None if dry else (log_dir / f"{stamp}.jsonl").open("w")
        self.fake = 0

    # Guards ---------------------------------------------------------------
    def guard(self, method, path, body):
        if method == "GET":
            return
        body = body or {}
        m = re.fullmatch(r"/(\w+)(?:/([^/]+))?", path)
        if not m:
            raise Refused(f"{method} {path}")
        kind, ident = m.groups()
        if kind == "collection" and method == "POST" and body.get("title") == PREFIX:
            return
        if kind == "collection" and method == "DELETE" and ident in self.created_collections:
            return
        if kind == "raindrop" and method == "POST":
            if not any(body.get("link", "").startswith(p) for p in [LINK, *CATALOG_LINKS]):
                raise Refused("POST /raindrop with a non-probe link")
            if not all(t.startswith(TAG) for t in body.get("tags", [])):
                raise Refused("POST /raindrop with a non-probe tag")
            return
        if kind == "raindrop" and method in ("PUT", "DELETE") and ident in self.created:
            if not all(t.startswith(TAG) for t in body.get("tags", [])):
                raise Refused("PUT /raindrop with a non-probe tag")
            return
        if kind == "tags" and method in ("PUT", "DELETE"):
            names = list(body.get("tags", [])) + ([body["replace"]] if "replace" in body else [])
            if names and all(isinstance(t, str) and t.startswith(TAG) for t in names):
                return
            raise Refused(f"{method} {path} names a tag outside {TAG}")
        if kind == "raindrops" and method == "PUT":
            ids = [str(i) for i in body.get("ids", [])]
            if ids and "search" not in body and set(ids) <= self.created \
                    and all(t.startswith(TAG) for t in body.get("tags", [])):
                return
            raise Refused("bulk PUT /raindrops outside the probe ids")
        raise Refused(f"{method} {path}")

    # Call -----------------------------------------------------------------
    def call(self, method, path, query=None, body=None, name=None, quiet_body=False):
        self.guard(method, path, body)
        self.n += 1
        qs = ("?" + urllib.parse.urlencode(query, quote_via=urllib.parse.quote)) if query else ""
        if self.dry:
            shown = json.dumps(body, ensure_ascii=False) if body else ""
            print(f"{self.n:3}. {method:6} {path}{urllib.parse.unquote(qs)} {shown}".rstrip())
            return self.fake_response(method, path, body, name)
        wait = MIN_INTERVAL - (time.monotonic() - self.last)
        if wait > 0:
            time.sleep(wait)
        for attempt in range(2):
            self.last = time.monotonic()
            status, headers, data = self.send(method, path + qs, body)
            if status != 429 or attempt:
                break
            reset = int(headers.get("x-ratelimit-reset", "0") or 0)
            pause = max(1, min(90, reset - int(time.time()) + 1)) if reset else 60
            print(f"     429; waiting {pause}s")
            time.sleep(pause)
        rl = {k: v for k, v in headers.items() if "ratelimit" in k or k == "content-type"}
        tag_ids = path.startswith("/tags")
        self.log.write(json.dumps({
            "n": self.n, "method": method, "path": path, "query": query or {},
            "request": body, "status": status, "headers": rl,
            "body": None if quiet_body else self.sanitize(data, tag_ids=tag_ids),
        }, ensure_ascii=False) + "\n")
        self.log.flush()
        print(f"{self.n:3}. {method:6} {path}{urllib.parse.unquote(qs)} -> {status}"
              f"  remaining={rl.get('ratelimit-remaining', rl.get('x-ratelimit-remaining', '?'))}")
        if method == "POST" and isinstance(data, dict) and isinstance(data.get("item"), dict):
            new_id = str(data["item"].get("_id"))
            (self.created_collections if path == "/collection" else self.created).add(new_id)
        return status, data

    def send(self, method, path, body):
        req = urllib.request.Request(
            API + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Authorization": f"Bearer {self.token}", "Accept": "application/json",
                     "Content-Type": "application/json", "User-Agent": "wenmarks-probe/1"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                status, headers, raw = r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            status, headers, raw = e.code, e.headers, e.read()
        headers = {k.lower(): v for k, v in headers.items()}
        try:
            data = json.loads(raw) if raw else None
        except ValueError:
            data = {"<non-json>": raw[:200].decode(errors="replace")}
        return status, headers, data

    def fake_response(self, method, path, body, name):
        if method == "POST":
            ident = f"<{name or 'new'}>"
            (self.created_collections if path == "/collection" else self.created).add(ident)
            return 200, {"result": True, "item": {**(body or {}), "_id": ident}}
        return 200, {"result": True, "item": {}, "items": []}

    def close(self):
        if self.log:
            self.log.close()
            print(f"log: {pathlib.Path(self.log.name).relative_to(REPO)}")


# ---------------------------------------------------------------- read

def depth(tag):
    return len(tag.split("/"))


def run_read(c: Client):
    st, _ = c.call("GET", "/user", quiet_body=True)
    if st != 200:
        sys.exit(f"GET /user -> {st}; token invalid or missing? Ask the owner.")
    _, roots = c.call("GET", "/collections")
    _, kids = c.call("GET", "/collections/childrens")
    _, page = c.call("GET", "/raindrops/0", {"perpage": 50, "page": 0, "sort": "-created"})
    _, tags = c.call("GET", "/tags/0")
    yday = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    _, delta = c.call("GET", "/raindrops/0", {"search": f"lastUpdate:>{yday}", "perpage": 50})
    _, trash = c.call("GET", "/raindrops/-99", {"perpage": 1})
    names = [t["_id"] for t in tags.get("items", [])]
    folded: dict = {}
    for t in names:
        folded.setdefault(t.casefold(), set()).add(t)
    colls = roots.get("items", []) + kids.get("items", [])
    print(json.dumps({
        "bookmarks (collection 0)": page.get("count"),
        "trash": trash.get("count"),
        "changed since yesterday": delta.get("count"),
        "collections": len(colls),
        "collection named wenmarks / wenmarks-probe": [
            sum(x.get("title") == "wenmarks" for x in colls),
            sum(x.get("title") == PREFIX for x in colls)],
        "tags": len(names),
        "tags with /": sum("/" in t for t in names),
        "max depth": max(map(depth, names), default=0),
        "tags deeper than 4": sum(depth(t) > 4 for t in names),
        "tags with backslash": sum("\\" in t for t in names),
        "tags with space": sum(" " in t for t in names),
        "case-variant groups": sum(len(v) > 1 for v in folded.values()),
        "tags starting wenmarks-probe": sum(t.startswith(PREFIX) for t in names),
        "untagged in first page": sum(not x.get("tags") for x in page.get("items", [])),
    }, indent=1, ensure_ascii=False))


# ---------------------------------------------------------------- write

def run_write(c: Client):
    seen: dict = {}

    def note(label, item):
        if not c.dry:
            keep = {k: item.get(k) for k in ("link", "title", "domain", "tags", "lastUpdate",
                                             "type", "broken")}
            keep["collection"] = (item.get("collection") or {}).get("$id")
            seen[label] = keep
            print("     " + label + ": " + json.dumps(keep, ensure_ascii=False))

    def get(ident, label):
        _, d = c.call("GET", f"/raindrop/{ident}")
        note(label, (d or {}).get("item") or {})

    def create(name, link, collection, tags=(), parse=False):
        body = {"link": link, "title": f"{PREFIX} {name}", "collection": {"$id": collection}}
        if tags:
            body["tags"] = list(tags)
        if parse:
            body["pleaseParse"] = {}
        _, d = c.call("POST", "/raindrop", body=body, name=name)
        return str(((d or {}).get("item") or {}).get("_id"))

    def search(q, label):
        _, d = c.call("GET", "/raindrops/0", {"search": q, "perpage": 50})
        hits = [x.get("title") for x in (d or {}).get("items", [])]
        if not c.dry:
            seen[label] = hits
            print(f"     {label}: {hits}")

    def probe_tags(label):
        _, d = c.call("GET", "/tags/0")
        rows = {t["_id"]: t.get("count") for t in (d or {}).get("items", [])
                if str(t.get("_id", "")).startswith(PREFIX)}
        if not c.dry:
            seen[label] = rows
            print(f"     {label}: {json.dumps(rows, ensure_ascii=False)}")
        return rows

    # Pre-flight: the namespace must be unused.
    print("# pre-flight")
    if probe_tags("pre-flight tags") and not c.dry:
        raise Refused("a wenmarks-probe tag already exists")
    for p in ("/collections", "/collections/childrens"):
        _, d = c.call("GET", p)
        if any(x.get("title") == PREFIX for x in (d or {}).get("items", [])):
            raise Refused("a wenmarks-probe collection already exists")

    _, d = c.call("POST", "/collection", body={"title": PREFIX}, name="C")
    C = str(((d or {}).get("item") or {}).get("_id"))
    Cid = int(C) if C.lstrip("-").isdigit() else C

    print("# Q5 fixed link for the meta raindrop, with and without pleaseParse")
    metas = []
    for i, link in enumerate(CATALOG_LINKS):
        metas.append((f"M{2*i+1}", create(f"M{2*i+1}", link, Cid)))
        metas.append((f"M{2*i+2}", create(f"M{2*i+2}", link, Cid, parse=True)))
    if not c.dry:
        time.sleep(15)  # give pleaseParse time to run
    for name, ident in metas:
        get(ident, f"Q5 {name}")

    print("# Q2 tag strings with space, escaped slash, backslash")
    q2 = [TAG + "a b", TAG + "I\\/O", TAG + "back\\\\slash"]
    R = create("R", LINK + "q2", -1, q2)
    get(R, "Q2 after create")
    for t in q2:
        search(f'#"{t}"', f"Q2 search {t}")
    c.call("PUT", "/tags/0", body={"tags": [TAG + "a b"], "replace": TAG + "c d"})
    c.call("PUT", "/tags/0", body={"tags": [TAG + "I\\/O"], "replace": TAG + "X\\/Y"})
    get(R, "Q2 after rename")
    for t in (TAG + "c d", TAG + "X\\/Y"):
        search(f'#"{t}"', f"Q2 search {t}")

    print("# Q1 case variants through /tags")
    A = create("A", LINK + "q1a", -1, [TAG + "Case", TAG + "Del"])
    B = create("B", LINK + "q1b", -1, [TAG + "case", TAG + "del"])
    probe_tags("Q1 tags listed")
    c.call("PUT", "/tags/0", body={"tags": [TAG + "Case"], "replace": TAG + "Case2"})
    get(A, "Q1 A after rename Case")
    get(B, "Q1 B after rename Case")
    c.call("DELETE", "/tags/0", body={"tags": [TAG + "del"]})
    get(A, "Q1 A after delete del")
    get(B, "Q1 B after delete del")

    print("# Q4 /tags/0 across collections")
    X = create("X", LINK + "q4x", -1, [TAG + "both"])
    Y = create("Y", LINK + "q4y", Cid, [TAG + "both"])
    c.call("PUT", "/tags/0", body={"tags": [TAG + "both"], "replace": TAG + "both2"})
    get(X, "Q4 X (unsorted) after rename")
    get(Y, "Q4 Y (probe collection) after rename")

    print("# Q3 bulk update on collection 0, then per collection")
    st, d = c.call("PUT", "/raindrops/0", body={"ids": [X, Y], "tags": [TAG + "bulk0"]})
    if not c.dry:
        seen["Q3 PUT /raindrops/0"] = {"status": st, "body": d}
        print(f"     Q3 PUT /raindrops/0: {st} {json.dumps(d, ensure_ascii=False)}")
    get(X, "Q3 X after bulk 0")
    get(Y, "Q3 Y after bulk 0")
    st, d = c.call("PUT", "/raindrops/-1", body={"ids": [X, Y], "tags": [TAG + "bulk"]})
    if not c.dry:
        seen["Q3 PUT /raindrops/-1"] = {"status": st, "body": d}
        print(f"     Q3 PUT /raindrops/-1: {st} {json.dumps(d, ensure_ascii=False)}")
    get(X, "Q3 X after bulk -1 (appended?)")
    get(Y, "Q3 Y after bulk -1 (Y is not in -1)")

    print("# Q6 move to trash and lastUpdate")
    Z = create("Z", LINK + "q6", -1)
    get(Z, "Q6 Z before")
    if not c.dry:
        time.sleep(2)
    c.call("DELETE", f"/raindrop/{Z}")
    get(Z, "Q6 Z after move to trash")
    yday = (dt.date.today() - dt.timedelta(days=1)).isoformat()
    _, d = c.call("GET", "/raindrops/-99", {"search": f"lastUpdate:>{yday}", "perpage": 50})
    if not c.dry:
        seen["Q6 Z in -99 delta"] = any(str(x.get("_id")) == Z for x in d.get("items", []))
        print(f"     Q6 Z in -99 delta: {seen['Q6 Z in -99 delta']}")

    print("# cleanup: probe tags, probe bookmarks to trash, probe collection")
    left = probe_tags("cleanup tags before") or ({TAG + "<each listed>": 0} if c.dry else {})
    if left:
        c.call("DELETE", "/tags/0", body={"tags": list(left)})
    for ident in [R, A, B, X, Y] + [i for _, i in metas]:
        c.call("DELETE", f"/raindrop/{ident}")
    c.call("DELETE", f"/collection/{C}")
    probe_tags("cleanup tags after")
    if not c.dry:
        out = c.log.name.replace(".jsonl", "-answers.json")
        pathlib.Path(out).write_text(json.dumps(seen, indent=1, ensure_ascii=False))
        print(f"answers: {pathlib.Path(out).relative_to(REPO)}")


# ---------------------------------------------------------------- record

def _search(prefix):
    return lambda q, b: str(q.get("search", "")).startswith(prefix)


# (fixture name, endpoint shape, method, path pattern, extra test on query and body)
SHAPES = [
    ("collections", "GET /collections", "GET", r"/collections", None),
    ("collections-childrens", "GET /collections/childrens", "GET", r"/collections/childrens", None),
    ("raindrops-page", "GET /raindrops/0?page=N", "GET", r"/raindrops/0", lambda q, b: "page" in q),
    ("raindrops-delta", "GET /raindrops/0?search=lastUpdate:>DATE", "GET", r"/raindrops/0",
     _search("lastUpdate:")),
    ("raindrops-search-tag", "GET /raindrops/0?search=#\"tag\"", "GET", r"/raindrops/0",
     lambda q, b: str(q.get("search", "")).startswith("#") and b.get("count")),
    ("raindrops-trash-delta", "GET /raindrops/-99?search=lastUpdate:>DATE", "GET",
     r"/raindrops/-99", _search("lastUpdate:")),
    ("tags", "GET /tags/0", "GET", r"/tags/0", lambda q, b: b.get("items")),
    ("raindrop-get", "GET /raindrop/{id}", "GET", r"/raindrop/\d+",
     lambda q, b: b.get("item", {}).get("tags")),
    ("raindrop-get-trashed", "GET /raindrop/{id}", "GET", r"/raindrop/\d+",
     lambda q, b: b.get("item", {}).get("collection", {}).get("$id") == -99),
    ("raindrop-create", "POST /raindrop", "POST", r"/raindrop", None),
    ("raindrop-delete", "DELETE /raindrop/{id}", "DELETE", r"/raindrop/\d+", None),
    ("raindrops-bulk-update", "PUT /raindrops/0", "PUT", r"/raindrops/0", None),
    ("tags-rename", "PUT /tags/0", "PUT", r"/tags/0", None),
    ("tags-delete", "DELETE /tags/0", "DELETE", r"/tags/0", None),
    ("collection-create", "POST /collection", "POST", r"/collection", None),
    ("collection-delete", "DELETE /collection/{id}", "DELETE", r"/collection/\d+", None),
]
MAX_ITEMS = 3  # owner data in a list is cut to this many items
# Logs written before 2026-12-17 16:14 hold "<dropped>" for these. media, highlights, creatorRef:
# types seen on the live API; access (object) and author (boolean): types from the API docs.
DROPPED_TYPES = {"media": [], "highlights": [], "creatorRef": {}, "access": {}, "author": True}


def restore_types(v):
    if isinstance(v, dict):
        return {k: (DROPPED_TYPES[k] if x == "<dropped>" and k in DROPPED_TYPES
                    else restore_types(x)) for k, x in v.items()}
    return [restore_types(x) for x in v] if isinstance(v, list) else v


HANDWRITTEN_429 = {
    "_source": "HAND-WRITTEN: no 429 was seen in the M0 probe (2026-12-17). Status and header "
               "names match observed responses; the body shape is a guess.",
    "endpoint": "any", "query": {}, "request": None, "status": 429,
    "headers": {"content-type": "application/json; charset=utf-8", "x-ratelimit-limit": "240",
                "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1797493767"},
    "body": {"result": False, "errorMessage": "Too Many Requests"},
}


def run_record(logs, out: pathlib.Path):
    z = Sanitizer()
    entries = []
    for log in logs:
        for line in pathlib.Path(log).read_text().splitlines():
            entries.append((pathlib.Path(log).stem, json.loads(line)))
    out.mkdir(parents=True, exist_ok=True)
    for name, endpoint, method, pattern, test in SHAPES:
        hit = next(((stem, e) for stem, e in entries
                    if e["method"] == method and re.fullmatch(pattern, e["path"])
                    and e.get("body") is not None
                    and (test is None or test(e.get("query") or {}, e["body"] or {}))), None)
        if not hit:
            print(f"  no log entry for {name}")
            continue
        stem, e = hit
        body = restore_types(z(e["body"], tag_ids=e["path"].startswith("/tags")))
        note = {}
        if isinstance(body, dict) and len(body.get("items") or []) > MAX_ITEMS:
            note = {"_items_cut_from": len(body["items"])}
            body["items"] = body["items"][:MAX_ITEMS]
        fixture = {"_source": f"M0 probe 2026-12-17, run {stem}, call {e['n']}", **note,
                   "endpoint": endpoint, "query": e.get("query") or {},
                   "request": z(e.get("request")), "status": e["status"],
                   "headers": e.get("headers") or {}, "body": body}
        (out / f"{name}.json").write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n")
        print(f"  {name}.json  <- {stem} #{e['n']}")
    (out / "429-handwritten.json").write_text(json.dumps(HANDWRITTEN_429, indent=1) + "\n")
    print("  429-handwritten.json  (hand-written)")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("mode", choices=["read", "write", "record"])
    ap.add_argument("logs", nargs="*", help="record: JSON-lines call logs, in priority order")
    ap.add_argument("--execute", action="store_true", help="write mode: send the calls")
    ap.add_argument("--log", default=str(REPO / "docs/tmp/claude-scratch/probe"))
    ap.add_argument("--out", default=str(REPO / "crates/wenmarks-core/tests/fixtures/raindrop"))
    a = ap.parse_args()
    if a.mode == "record":
        if not a.logs:
            sys.exit("record needs at least one call log")
        return run_record(a.logs, pathlib.Path(a.out))
    dry = a.mode == "write" and not a.execute
    c = Client(pathlib.Path(a.log), dry)
    try:
        if dry:
            print("DRY RUN: nothing is sent. <X> stands for an id returned at run time.")
        (run_read if a.mode == "read" else run_write)(c)
        print(f"calls: {c.n}")
    except Refused as e:
        sys.exit(f"REFUSED: {e}")
    finally:
        c.close()


if __name__ == "__main__":
    main()
