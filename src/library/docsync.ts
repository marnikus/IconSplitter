// docsync.ts — the Upload tab's history and per-site statuses in the library
// database (2026-12-18, docs/current/sor/library-db-packages.md; user: "upload
// history and site statuses in the database — yes"). Both are small stores the
// app keeps whole under one storage key; in Database mode each is mirrored as a
// document under the same key:
//   * a change here is sent (after a short pause) — only when its text differs
//     from what was last sent;
//   * at start (and when the switch turns to Database) the database's copy is
//     taken — but ONLY while this browser's copy is still what was last sent or
//     empty. History made here since then is never thrown away: it is sent up.
//   * a database this browser never exchanged a store with (another one was
//     chosen in ⚙ Databases, 2026-12-22): the two copies are JOINED and sent —
//     an upload that was made stays known, whichever database recorded it.
// "What was last sent" is remembered per database and key as a short fingerprint. The stores
// validate what they adopt (RULE 13). On Folders nothing is sent or taken.
import { useEffect } from "react";
import { getDocuments, putDocuments } from "../lib/library/client";
import { fnv1a32 } from "../lib/pairing";
import { readKey, writeKey } from "../state/safestorage";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { adoptStockUploadBatches, mergeStockUploadBatches, STOCK_UPLOAD_BATCH_HISTORY_KEY, subscribeStockUploadBatches } from "../stockupload/batchhistorystore";
import { adoptStockHistory, mergeStockHistory, STOCK_HISTORY_KEY, subscribeStockHistory } from "../stockupload/historystore";
import { loadBridgeConfig } from "../upload/configstore";

export const DOC_SYNC_KEY = "iconSplitter.library.docSync.v1";
const PUSH_PAUSE_MS = 500;

export interface SyncedStore { key: string; adopt: (text: string) => void; merge: (text: string) => void; subscribe: (fn: () => void) => () => void }

export const SYNCED_STORES: readonly SyncedStore[] = [
  { key: STOCK_UPLOAD_BATCH_HISTORY_KEY, adopt: adoptStockUploadBatches, merge: mergeStockUploadBatches, subscribe: subscribeStockUploadBatches },
  { key: STOCK_HISTORY_KEY, adopt: adoptStockHistory, merge: mergeStockHistory, subscribe: subscribeStockHistory },
];

const markOf = (text: string): string => `${text.length}:${fnv1a32(text).toString(16)}`;

function sentMarks(): Record<string, string> {
  try { const raw: unknown = JSON.parse(readKey(DOC_SYNC_KEY) ?? "{}"); return raw !== null && typeof raw === "object" ? raw as Record<string, string> : {}; } catch { return {}; }
}

/** The database that answered last ("" = an older helper that does not say). */
let database = "";
const sentMark = (key: string): string | undefined => sentMarks()[database === "" ? key : `${key}|${database}`];

function rememberSent(key: string, text: string): void {
  writeKey(DOC_SYNC_KEY, JSON.stringify({ ...sentMarks(), [database === "" ? key : `${key}|${database}`]: markOf(text) }));
}

/**
 * A store that exists but holds nothing — `{"v":1,"batches":[]}`, `{"v":1,"history":{}}` — is as good as none:
 * a new browser must take the database's copy, never overwrite it with its own emptiness.
 */
function holdsNothing(text: string): boolean {
  if (text === "") return true;
  try {
    const raw: unknown = JSON.parse(text);
    if (raw === null || typeof raw !== "object") return true;
    return Object.entries(raw as Record<string, unknown>).every(([k, v]) => k === "v" || v === null || (typeof v === "object" && Object.keys(v as object).length === 0));
  } catch {
    return true;
  }
}

/** Sends the store's text when it differs from what was last sent. True when it was sent. */
export async function pushLibraryDoc(key: string): Promise<boolean> {
  const text = readKey(key);
  if (libraryMode() !== "database" || text === null || holdsNothing(text) || sentMark(key) === markOf(text)) return false;
  const out = await putDocuments([{ key, text }], loadBridgeConfig().url);
  if (out.ok) { database = out.value.path ?? ""; rememberSent(key, text); }
  return out.ok;
}

/** Each store: the database's copy when this browser's is unchanged since the last send (or empty); else this browser's is sent. */
export async function pullLibraryDocs(): Promise<void> {
  if (libraryMode() !== "database") return;
  const got = await getDocuments(SYNCED_STORES.map((s) => s.key), loadBridgeConfig().url);
  if (!got.ok) return;
  database = got.value.path ?? "";
  for (const store of SYNCED_STORES) await reconcile(store, got.value.documents[store.key]);
}

/** This browser never exchanged the store with the database that answered (an older helper does not say which one it is). */
const neverMet = (mark: string | undefined): boolean => database !== "" && mark === undefined;

/** One store against the database's copy (`remote`: undefined = the database has none). */
async function reconcile(store: SyncedStore, remote: string | undefined): Promise<void> {
  const local = readKey(store.key) ?? "";
  if (remote === local) return;
  const mark = sentMark(store.key), untouched = holdsNothing(local) || mark === markOf(local);
  if (remote !== undefined && !untouched && neverMet(mark)) store.merge(remote); // joined, then sent
  if (remote === undefined || !untouched) { await pushLibraryDoc(store.key); return; }
  store.adopt(remote);
  rememberSent(store.key, readKey(store.key) ?? remote);
}

/** Mounted once with the switch: takes the database's copies on Database, then sends every change. */
export function useLibraryDocSync(): void {
  const mode = useLibraryMode();
  useEffect(() => {
    if (mode !== "database") return undefined;
    void pullLibraryDocs();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const offs = SYNCED_STORES.map((store) => store.subscribe(() => {
      clearTimeout(timers.get(store.key));
      timers.set(store.key, setTimeout(() => { void pushLibraryDoc(store.key); }, PUSH_PAUSE_MS));
    }));
    return () => { for (const off of offs) off(); for (const t of timers.values()) clearTimeout(t); };
  }, [mode]);
}
