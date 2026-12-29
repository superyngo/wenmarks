// The sync record (D123): what each request to the backend did and when, for a fault only the
// owner's phone shows. It outlives a restart, since a restart is what cures that fault. A line has
// the method, the path and the page, never the token, a search or a bookmark's content.

const KEY = "wenmarks.synclog";
const LINES = 100;

export type Line = {
  at: number;
  what: string;
  /// The first and the last page of answered requests that one line stands for, and how many.
  pages?: [number, number];
  count?: number;
  /// The longest wait for an answer.
  ms?: number;
  /// A status or an error; null while there is no answer. An event such as `start` has none.
  end?: string | null;
  /// `x-ratelimit-remaining` of the last answer.
  left?: string;
};

let lines: Line[] = [];

function keep(): void {
  lines = lines.slice(-LINES);
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // Full or refused storage: the record is only for this run.
  }
}

export function load(): void {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    lines = Array.isArray(stored) ? stored : [];
  } catch {
    lines = [];
  }
}

export function clear(): void {
  lines = [];
  localStorage.removeItem(KEY);
}

export function event(what: string): void {
  lines.push({ at: Date.now(), what });
  keep();
}

/// A request goes out; `done` takes the line it returns.
export function begin(method: string, path: string, query: [string, string][]): Line {
  const of = (key: string) => query.find(([k]) => k === key)?.[1];
  const page = of("page");
  const line: Line = { at: Date.now(), what: `${method} ${path}${of("search") === undefined ? "" : " search"}`, count: 1, end: null };
  if (page !== undefined) line.pages = [Number(page), Number(page)];
  lines.push(line);
  keep();
  return line;
}

/// Pages answered one after the other become one line, or a full comparison would push out the rest.
export function done(line: Line, end: string, left?: string): void {
  const i = lines.indexOf(line);
  // Already given up, or signed out since.
  if (i < 0 || line.end !== null) return;
  line.end = end;
  line.ms = Date.now() - line.at;
  if (left !== undefined) line.left = left;
  const before = lines[i - 1];
  if (
    before?.pages !== undefined && line.pages !== undefined && before.what === line.what && before.end === end && end === "200" &&
    before.pages[1] + 1 === line.pages[0]
  ) {
    before.pages[1] = line.pages[1];
    before.count = (before.count ?? 1) + 1;
    before.ms = Math.max(before.ms ?? 0, line.ms);
    before.left = line.left;
    lines.splice(i, 1);
  }
  keep();
}

function two(n: number): string {
  return String(n).padStart(2, "0");
}

/// The record as text, latest first.
export function shown(): string[] {
  return lines.map((l) => {
    const t = new Date(l.at);
    const at = `${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}:${two(t.getMinutes())}:${two(t.getSeconds())}`;
    if (l.end === undefined) return `${at} · ${l.what}`;
    const pages = l.pages === undefined ? "" : l.pages[0] === l.pages[1] ? ` p${l.pages[0]}` : ` p${l.pages[0]}-${l.pages[1]}`;
    const end = l.end === null ? "no answer" : `${l.end} · ${((l.ms ?? 0) / 1000).toFixed(1)} s`;
    return `${at} · ${l.what}${pages} · ${end}${l.left === undefined ? "" : ` · left ${l.left}`}`;
  }).reverse();
}
