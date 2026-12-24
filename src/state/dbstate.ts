// dbstate.ts — which database the app's state is in, and whether everything is
// saved (2026-12-24, docs/current/sor/state-database.md). dbattach.ts connects it
// at the start; before that, and without a helper, there is none. `openWithout`:
// the app runs without a database — on the browser's own storage (`browser`), or
// on nothing at all because the user did not want to wait for it (`memory`).
import { useSyncExternalStore } from "react";
import { DbStorage, type Join, type SaveStatus, type StateLink } from "./dbstorage";
import { setKeyStorage } from "./safestorage";
import type { StateGot } from "../lib/library/state";

/** How the app runs when it runs without a database; null = it has one (or was not started by the page: tests). */
export interface Without { how: "browser" | "memory"; reason: string }

let db: DbStorage | null = null;
let helper = "";
let without: Without | null = null;
const listeners = new Set<() => void>();
const joins = new Map<string, Join>();
const told = (): void => { for (const listener of [...listeners]) listener(); };

const onHide = (): void => { db?.leave(true); };
const onShow = (): void => { db?.leave(false); };
const onLook = (): void => { if (document.visibilityState === "visible") void db?.pull(); };

/** From now on every store reads and writes the database. */
export function connectDatabase(start: StateGot, link: StateLink, url: string): void {
  db?.close();
  helper = url;
  without = null;
  db = new DbStorage(start, link, told);
  for (const [key, join] of joins) db.joins.set(key, join);
  setKeyStorage(db);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("pageshow", onShow);
  document.addEventListener("visibilitychange", onLook);
  told();
}

/** The app is opened without a database, and says so (ui/StorageStatus.tsx). */
export function openWithout(how: Without["how"], reason: string): void {
  const texts = new Map<string, string>();
  setKeyStorage(how === "browser" ? null : {
    get: (key) => texts.get(key) ?? null, set: (key, text) => { texts.set(key, text); }, remove: (key) => { texts.delete(key); }, keys: () => [...texts.keys()],
  });
  without = { how, reason };
  told();
}

/** Back to the browser's own storage (tests: also what a reload forgets). */
export function detachDatabase(): void {
  window.removeEventListener("pagehide", onHide);
  window.removeEventListener("pageshow", onShow);
  document.removeEventListener("visibilitychange", onLook);
  db?.close();
  db = null;
  without = null;
  setKeyStorage(null);
  told();
}

/** The database file the state is in; null = this browser's own storage. */
export const currentDatabase = (): string | null => db?.status().path ?? null;
/** The address of the helper that has the database. */
export const databaseUrl = (): string => helper;
/** Waits until everything is saved; false = it is not (yet). In the browser it always is. */
export const flushState = (ms?: number): Promise<boolean> => db?.flush(ms) ?? Promise.resolve(true);
/** Takes what other browsers saved, or what the history window put back. */
export const pullState = (): Promise<void> => db?.pull() ?? Promise.resolve();

/** A store whose two copies are joined when another window saved meanwhile (the upload records). */
export function onStateConflict(key: string, join: Join): void {
  joins.set(key, join);
  db?.joins.set(key, join);
}

export const saveStatus = (): SaveStatus | null => db?.status() ?? null;
export function subscribeSaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const useWithout = (): Without | null => useSyncExternalStore(subscribeSaves, () => without, () => without);
export const useSaveStatus = (): SaveStatus | null => useSyncExternalStore(subscribeSaves, saveStatus, saveStatus);
