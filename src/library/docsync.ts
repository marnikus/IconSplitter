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
//   * the upload FACTORIES (`always`, 2026-12-22, user: "save it in database and
//     memory") go to the database ON FOLDERS TOO, and are always joined when
//     both sides changed: they are the user's own work, not a trail of runs.
// "What was last sent" is remembered per database and key as a short fingerprint. The stores
// validate what they adopt (RULE 13). Nothing else is sent or taken on Folders.
//
// Since 2026-12-24 the database normally holds ALL of the app's state (state/dbstate.ts,
// docs/current/sor/state-database.md): these stores then live there like every other one, and what is left to do
// here is to JOIN two copies — of a browser that moved in, or of two windows. The exchange described above is only
// for an app whose state is still in the browser (a helper that came later than the page).
import { useEffect } from "react";
import { getDocuments, putDocuments, type LibraryAnswer } from "../lib/library/client";
import { takePendingJoins } from "../state/dbattach";
import { currentDatabase, flushState, onStateConflict, pullState, saveStatus } from "../state/dbstate";
import { readKey, writeKey } from "../state/safestorage";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { adoptStockUploadBatches, mergeStockUploadBatches, STOCK_UPLOAD_BATCH_HISTORY_KEY, subscribeStockUploadBatches } from "../stockupload/batchhistorystore";
import { adoptStockFactories, mergeStockFactories, STOCK_FACTORIES_KEY, subscribeStockFactories } from "../stockupload/factorystore";
import { adoptStockHistory, mergeStockHistory, STOCK_HISTORY_KEY, subscribeStockHistory } from "../stockupload/historystore";
import { loadBridgeConfig } from "../upload/configstore";
import { DOC_SYNC_KEY, markKey, markOf, parseMarks } from "./docmarks";

export { DOC_SYNC_KEY };
const PUSH_PAUSE_MS = 500;

/** `always`: on Folders too, and joined — never one side over the other — when both changed. */
export interface SyncedStore { key: string; adopt: (text: string) => void; merge: (text: string) => void; subscribe: (fn: () => void) => () => void; always?: true }

export const SYNCED_STORES: readonly SyncedStore[] = [
  { key: STOCK_UPLOAD_BATCH_HISTORY_KEY, adopt: adoptStockUploadBatches, merge: mergeStockUploadBatches, subscribe: subscribeStockUploadBatches },
  { key: STOCK_HISTORY_KEY, adopt: adoptStockHistory, merge: mergeStockHistory, subscribe: subscribeStockHistory },
  { key: STOCK_FACTORIES_KEY, adopt: adoptStockFactories, merge: mergeStockFactories, subscribe: subscribeStockFactories, always: true },
];
/** The stores that go to and from the database now. */
const activeStores = (): SyncedStore[] => SYNCED_STORES.filter((s) => s.always === true || libraryMode() === "database");

const sentMarks = (): Record<string, string> => parseMarks(readKey(DOC_SYNC_KEY));

/** The database that answered last ("" = an older helper that does not say). */
let database = "";
const sentMark = (key: string): string | undefined => sentMarks()[markKey(key, database)];

function rememberSent(key: string, text: string): void {
  writeKey(DOC_SYNC_KEY, JSON.stringify({ ...sentMarks(), [markKey(key, database)]: markOf(text) }));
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

/** Sends the store's text when it holds something and differs from what was last sent. Null = there was nothing to send. */
async function send(key: string): Promise<LibraryAnswer<unknown> | null> {
  const text = readKey(key);
  if (text === null || holdsNothing(text) || sentMark(key) === markOf(text)) return null;
  const out = await putDocuments([{ key, text }], loadBridgeConfig().url);
  if (out.ok) { database = out.value.path ?? ""; rememberSent(key, text); }
  return out;
}

/** A changed store on its way to the database; a joined one is first compared with what is there. True when it was sent (or is there). */
export async function pushLibraryDoc(key: string): Promise<boolean> {
  if (currentDatabase() !== null) return flushState();
  const store = activeStores().find((s) => s.key === key);
  if (store === undefined) return false;
  return store.always === true ? (await syncLibraryStore(key)).ok : (await send(key))?.ok === true;
}

/** Each store: the database's copy when this browser's is unchanged since the last send (or empty); else this browser's is sent. */
export async function pullLibraryDocs(): Promise<void> {
  if (currentDatabase() !== null) return pullState();
  const stores = activeStores();
  const got = await getDocuments(stores.map((s) => s.key), loadBridgeConfig().url);
  if (!got.ok) return;
  database = got.value.path ?? "";
  for (const store of stores) await reconcile(store, got.value.documents?.[store.key]);
}

/** One store in step with the database now; the answer names the database, or says why it is not there. */
export async function syncLibraryStore(key: string): Promise<LibraryAnswer<{ path: string }>> {
  const store = SYNCED_STORES.find((s) => s.key === key);
  if (store === undefined) return { ok: false, reason: "not a store of the library database" };
  const path = currentDatabase();
  if (path !== null) return await flushState() ? { ok: true, value: { path } } : { ok: false, reason: saveStatus()?.problem ?? "it is not saved yet" };
  const got = await getDocuments([key], loadBridgeConfig().url);
  if (!got.ok) return got;
  database = got.value.path ?? "";
  const failed = await reconcile(store, got.value.documents?.[key]);
  return failed === null ? { ok: true, value: { path: database } } : { ok: false, reason: failed };
}

/** This browser never exchanged the store with the database that answered (an older helper does not say which one it is). */
const neverMet = (mark: string | undefined): boolean => database !== "" && mark === undefined;

/** This browser's changed copy: joined with the database's when it has to be, then sent. Null = done, else why not. */
async function sendChanged(store: SyncedStore, remote: string | undefined): Promise<string | null> {
  if (remote !== undefined && (store.always === true || neverMet(sentMark(store.key)))) store.merge(remote);
  const out = await send(store.key);
  return out === null || out.ok ? null : out.reason;
}

/** One store against the database's copy (`remote`: undefined = the database has none). Null = in step, else why not. */
async function reconcile(store: SyncedStore, remote: string | undefined): Promise<string | null> {
  const local = readKey(store.key) ?? "";
  if (remote === local) return null;
  const untouched = holdsNothing(local) || sentMark(store.key) === markOf(local);
  if (remote === undefined || !untouched) return sendChanged(store, remote);
  store.adopt(remote);
  rememberSent(store.key, readKey(store.key) ?? remote);
  return null;
}

/**
 * Once, before the app is shown (start.tsx): the records a browser brought along are joined with the database's, and
 * from now on so are the copies of two windows. The browser's own copy goes only when the joined one is saved.
 */
export function joinLibraryStores(): void {
  if (currentDatabase() === null) return;
  for (const store of SYNCED_STORES) onStateConflict(store.key, store.merge);
  window.addEventListener("storage", (e) => { if (e.newValue !== null) SYNCED_STORES.find((s) => s.key === e.key)?.adopt(e.newValue); });
  const brought = takePendingJoins();
  for (const { key, text } of brought) SYNCED_STORES.find((s) => s.key === key)?.merge(text);
  if (brought.length > 0) void flushState(60_000).then((saved) => { if (saved) for (const { key } of brought) localStorage.removeItem(key); });
}

/** Mounted once with the switch: takes the database's copies on Database, then sends every change (on Folders: the `always` stores'). */
export function useLibraryDocSync(): void {
  const mode = useLibraryMode();
  useEffect(() => {
    if (currentDatabase() !== null) return undefined; // the stores are in the database already
    if (mode === "database") void pullLibraryDocs(); // on Folders the Factory window asks when it opens
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const offs = activeStores().map((store) => store.subscribe(() => {
      clearTimeout(timers.get(store.key));
      timers.set(store.key, setTimeout(() => { void pushLibraryDoc(store.key); }, PUSH_PAUSE_MS));
    }));
    return () => { for (const off of offs) off(); for (const t of timers.values()) clearTimeout(t); };
  }, [mode]);
}
