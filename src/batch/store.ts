// store.ts — persistence for the batch feature (spec §3; RULE 13).
// Owns: preset list + last-used name (state/safestorage.ts), and directory handles
// in IndexedDB (structured-cloneable, survive restarts, permission re-requested
// on use). JSON is validated on read; corrupt payloads fall back to defaults.

import { parsePresetList, serializePresetList, type Preset } from "../lib/presets";
import type { DirHandleLike } from "../lib/fs";
import { packRoot, unpackRoot } from "../lib/combinedroot";
import { readKey, writeKey } from "../state/safestorage";

const PRESETS_KEY = "iconSplitter.presets.v1";
const LAST_KEY = "iconSplitter.lastPreset.v1";
const DB_NAME = "iconSplitter";
const DB_STORE = "handles";
const SECRET_STORE = "secrets";
export const PREVIEW_STORE = "batchPreviews";
/** Captured full paths, each WITH the folder handle it was captured for (I-63). */
export const ROOTPATHS_STORE = "rootpaths";
/** The SVG builder's lists of templates and artboards, stamped (svgBuilder/listbackup.ts, 2026-12-08). */
export const LISTS_STORE = "builderLists";
/** The Upload tab's last scan per folder, shown at the next start before the folder is read (stockupload/scansnapshot.ts, 2026-12-16). */
export const SCANS_STORE = "scanSnapshots";

export function loadPresets(): Preset[] {
  const text = readKey(PRESETS_KEY);
  return text ? parsePresetList(text) : [];
}

export function savePresets(list: Preset[]): void {
  writeKey(PRESETS_KEY, serializePresetList(list));
}

export function loadLastName(): string | null {
  return readKey(LAST_KEY);
}

export function saveLastName(name: string): void {
  writeKey(LAST_KEY, name);
}

export interface StoredHandles {
  source?: DirHandleLike;
  dest?: DirHandleLike;
}

/** Persists picked directory handles for a preset (best effort). */
export async function saveHandles(presetName: string, handles: StoredHandles): Promise<void> {
  // a combined root (lib/combinedroot.ts, 2026-11-30) is kept as its member folders
  const packed = { ...(handles.source ? { source: packRoot(handles.source) } : {}), ...(handles.dest ? { dest: packRoot(handles.dest) } : {}) };
  await idbPut(DB_STORE, presetName, packed);
}

/** Loads persisted handles; null when nothing stored or IDB unavailable. */
export async function loadHandles(presetName: string): Promise<StoredHandles | null> {
  const stored = await idbGet<{ source?: unknown; dest?: unknown }>(DB_STORE, presetName);
  if (!stored) return null;
  const source = unpackRoot(stored.source), dest = unpackRoot(stored.dest);
  return { ...(source ? { source } : {}), ...(dest ? { dest } : {}) };
}

/**
 * Version 2 added the `secrets` object store (RULE 20). Version 3 adds
 * `rootpaths` (I-63): captured folder paths travel with their handle. Version 4
 * adds `batchPreviews`: rendered split previews survive a restart. Anyone who
 * used an older build never gets a new store without a version bump —
 * opening at the same version never runs `onupgradeneeded`, so every write
 * would fail. Bumping the version is what creates the store for them.
 */
export const DB_VERSION = 6;

/**
 * The page's ONE connection. Opening a fresh connection per read and per write
 * leaked handles (every op left one behind) and — worse — those handles blocked
 * any later upgrade of the same database: another tab's version bump, or a
 * delete, waits forever, and while it waits every write here fails. That is how
 * a saved API key could be reported as stored and then be missing at the next
 * boot.
 */
let dbPromise: Promise<IDBDatabase | null> | null = null;
/** Which `indexedDB` the cached connection came from (a polyfill swap invalidates it). */
let dbFrom: unknown = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise === null || dbFrom !== indexedDB) {
    dbFrom = indexedDB;
    dbPromise = connect();
  }
  return dbPromise;
}

function connect(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    // A failed or blocked open is not cached: the next call may well succeed
    // (the other tab may have closed by then).
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(releaseDb());
      return;
    }
    req.onupgradeneeded = () => upgrade(req);
    req.onsuccess = () => {
      adopt(req.result);
      resolve(req.result);
    };
    req.onerror = () => resolve(releaseDb());
    // Another tab still holds an older version open. Reporting "no storage"
    // keeps the caller moving (the session fallback), and the retry in
    // `openDb` means the key is written for real once that tab lets go.
    req.onblocked = () => resolve(releaseDb());
  });
}

/** First open of a database (or of a new version): every store must exist. */
function upgrade(req: IDBOpenDBRequest): void {
  const db = req.result;
  if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
  if (!db.objectStoreNames.contains(SECRET_STORE)) db.createObjectStore(SECRET_STORE);
  if (!db.objectStoreNames.contains(ROOTPATHS_STORE)) db.createObjectStore(ROOTPATHS_STORE);
  if (!db.objectStoreNames.contains(PREVIEW_STORE)) db.createObjectStore(PREVIEW_STORE);
  if (!db.objectStoreNames.contains(LISTS_STORE)) db.createObjectStore(LISTS_STORE);
  if (!db.objectStoreNames.contains(SCANS_STORE)) db.createObjectStore(SCANS_STORE);
}

/** Lets go the moment someone else needs the database, then reopens on demand. */
function adopt(db: IDBDatabase): void {
  db.onversionchange = () => {
    db.close();
    releaseDb();
  };
  db.onclose = () => releaseDb();
}

/** A connection that failed, closed or was taken away is never kept. */
function releaseDb(): null {
  dbPromise = null;
  return null;
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    let t: IDBTransaction;
    try {
      t = db.transaction(store, mode);
    } catch (error) {
      releaseDb(); // a closed or torn connection: reopen on the next call
      reject(error);
      return;
    }
    // A transaction that aborts after its request said "success" must not be
    // reported as a durable write.
    t.onerror = () => reject(t.error ?? new Error("the transaction failed"));
    t.onabort = () => reject(t.error ?? new Error("the transaction was aborted"));
    const req = use(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Generic IndexedDB put/get used by the local secret store (RULE 20: the API
 * key never touches localStorage, a preset or the repository). Both report
 * whether the write really happened, so a caller can be honest about it.
 */
export async function idbPut(store: string, key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  await tx(db, store, "readwrite", (s) => s.put(value, key));
  return true;
}

export async function idbGet<T>(store: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return tx<T>(db, store, "readonly", (s) => s.get(key));
}

export async function idbDelete(store: string, key: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  await tx(db, store, "readwrite", (s) => s.delete(key));
  return true;
}

export async function idbGetAll<T>(store: string): Promise<T[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve, reject) => {
    let t: IDBTransaction;
    try { t = db.transaction(store, "readonly"); } catch (e) { releaseDb(); reject(e); return; }
    t.onerror = () => reject(t.error ?? new Error("tx failed"));
    t.onabort = () => reject(t.error ?? new Error("tx aborted"));
    const req = t.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function idbClear(store: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  await tx(db, store, "readwrite", (s) => s.clear());
  return true;
}

export async function idbGetAllKeys(store: string): Promise<string[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve, reject) => {
    let t: IDBTransaction;
    try { t = db.transaction(store, "readonly"); } catch (e) { releaseDb(); reject(e); return; }
    t.onerror = () => reject(t.error ?? new Error("tx failed"));
    t.onabort = () => reject(t.error ?? new Error("tx aborted"));
    const req = t.objectStore(store).getAllKeys();
    req.onsuccess = () => resolve((req.result as string[]).map(String));
    req.onerror = () => reject(req.error);
  });
}
