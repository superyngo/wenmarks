// The local cache (spec §6): one IndexedDB database per origin, four stores. The host reads it
// all on start and hands it to the core; `persist` effects write it back.
import type { Bookmark, CatalogStore, Collection, PersistEffect, SyncState } from "./types.ts";

const NAME = "wenmarks";
const STORES = ["bookmarks", "catalog", "collections", "sync"] as const;

export type Stored = { bookmarks: Bookmark[]; collections: Collection[]; catalog: CatalogStore; sync: SyncState };

function done(r: IDBRequest | IDBTransaction): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  if (r instanceof IDBTransaction) {
    r.oncomplete = () => resolve();
    r.onabort = r.onerror = () => reject(r.error ?? new Error("IndexedDB transaction aborted"));
  } else {
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
  }
  return promise;
}

export async function open(): Promise<IDBDatabase> {
  const req = indexedDB.open(NAME, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    db.createObjectStore("bookmarks", { keyPath: "_id" });
    db.createObjectStore("catalog");
    db.createObjectStore("collections", { keyPath: "_id" });
    db.createObjectStore("sync");
  };
  await done(req);
  return req.result;
}

function all<T>(store: IDBObjectStore): Promise<T[]> {
  const r = store.getAll();
  return done(r).then(() => r.result as T[]);
}

function one<T>(store: IDBObjectStore, key: string): Promise<T | undefined> {
  const r = store.get(key);
  return done(r).then(() => r.result as T | undefined);
}

export async function load(db: IDBDatabase): Promise<Stored> {
  const tx = db.transaction([...STORES], "readonly");
  const [bookmarks, collections, catalog, sync] = await Promise.all([
    all<Bookmark>(tx.objectStore("bookmarks")),
    all<Collection>(tx.objectStore("collections")),
    one<CatalogStore>(tx.objectStore("catalog"), "catalog"),
    one<SyncState>(tx.objectStore("sync"), "state"),
  ]);
  return {
    bookmarks,
    collections,
    catalog: catalog ?? { meta: null, entries: {} },
    sync: sync ?? { lastPull: null, lastDelta: null, lastReconcile: null },
  };
}

/// Applies one `persist` effect in one transaction.
export async function persist(db: IDBDatabase, p: PersistEffect): Promise<void> {
  const tx = db.transaction([...STORES], "readwrite");
  const bookmarks = tx.objectStore("bookmarks");
  for (const b of p.upserts) bookmarks.put(b);
  for (const id of p.deletes) bookmarks.delete(id);
  if (p.collections !== null) {
    const c = tx.objectStore("collections");
    c.clear();
    for (const x of p.collections) c.put(x);
  }
  if (p.catalog !== null) tx.objectStore("catalog").put(p.catalog, "catalog");
  if (p.sync_state !== null) tx.objectStore("sync").put(p.sync_state, "state");
  await done(tx);
}

/// Sign-out: empties every store of this origin (spec §8.7). Raindrop is not touched.
export async function clear(db: IDBDatabase): Promise<void> {
  const tx = db.transaction([...STORES], "readwrite");
  for (const s of STORES) tx.objectStore(s).clear();
  await done(tx);
}
