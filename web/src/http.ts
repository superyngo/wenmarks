// The only module that reads the Raindrop token (spec §9). The token lives in this origin's
// localStorage and leaves it only as `Authorization: Bearer` to the backend over HTTPS. Nothing
// here logs, and no error text carries a header.
import type { RequestEffect } from "./types.ts";

const KEY = "wenmarks.token";
/// The longest one request may take, its body included; after it the request counts as failed.
export const TIMEOUT_MS = 30_000;

export function hasToken(): boolean {
  return (localStorage.getItem(KEY) ?? "") !== "";
}

/// Stores a pasted token; false when it is blank.
export function saveToken(token: string): boolean {
  const t = token.trim();
  if (t === "") return false;
  localStorage.setItem(KEY, t);
  return true;
}

export function clearToken(): void {
  localStorage.removeItem(KEY);
}

export type Reply = { status: number; headers: Record<string, string>; body: string };

/// An error in a few words, for the sync record. A message about a bad header can repeat its value.
export function reason(err: unknown): string {
  if (!(err instanceof Error)) return "error";
  return /bearer|header/i.test(err.message) ? err.name : `${err.name}: ${err.message}`;
}

/// Sends one request effect. Rejects only when the network fails or `signal` ends it (reported as `network_error`).
export async function send(r: RequestEffect, signal: AbortSignal): Promise<Reply> {
  const url = new URL(r.base_url + r.path);
  for (const [k, v] of r.query) url.searchParams.append(k, v);
  const headers: Record<string, string> = { Authorization: `Bearer ${localStorage.getItem(KEY) ?? ""}` };
  let body: string | undefined;
  if (r.body !== null && r.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(r.body);
  }
  const res = await fetch(url, { method: r.method, headers, body, cache: "no-store", signal });
  const out: Record<string, string> = {};
  res.headers.forEach((value, name) => {
    out[name.toLowerCase()] = value;
  });
  return { status: res.status, headers: out, body: await res.text() };
}
