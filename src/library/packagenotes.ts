// packagenotes.ts — which finished files (SVG + EPS) the library database has (2026-12-25,
// docs/current/sor/library-save-to-db.md; user: "if file in DB should be also visible in SVG to Upload and SVG builder on
// artboards rows"). The database is asked once when a tab is opened, and after a save only for what was saved. Each row
// reads its own answer here, so only rows whose answer changes are drawn again. Whether the files are still the row's
// own is decided by the tab (upload/dbstate.ts, svgBuilder/artboarddbstate.ts).
import { useSyncExternalStore } from "react";
import { savedPackages, type SavedPackage } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";

export type { SavedPackage };
/** What a row's save is doing: on its way, or why it was not saved. */
export interface SaveWork { busy: boolean; failed: string | null }

/** Saves this close together are asked for in one question. */
const GATHER_MS = 250;
/** No new package for this long: a run of saves is over. */
const QUIET_MS = 1500;

let saved: ReadonlyMap<string, SavedPackage> | null = null;
let work: ReadonlyMap<string, SaveWork> = new Map();
let asking = 0, saves = 0;
let gathered = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null, arrivalTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>(), arrivals = new Set<() => void>();
const tell = () => { for (const fn of [...listeners]) fn(); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** undefined = the database has not answered (nothing is said); null = it does not have this item's files. */
export const savedPackageOf = (id: string): SavedPackage | null | undefined => (saved === null ? undefined : saved.get(id) ?? null);
export const saveWorkOf = (id: string): SaveWork | null => work.get(id) ?? null;
export const useSavedPackage = (id: string): SavedPackage | null | undefined => useSyncExternalStore(subscribe, () => savedPackageOf(id), () => undefined);
export const useSaveWork = (id: string): SaveWork | null => useSyncExternalStore(subscribe, () => saveWorkOf(id), () => null);
/** The whole answer; a new object whenever something in it changed. */
export const useSavedPackages = (): ReadonlyMap<string, SavedPackage> | null => useSyncExternalStore(subscribe, () => saved, () => null);

export function resetPackageNotes(): void {
  for (const t of [timer, arrivalTimer]) if (t !== null) clearTimeout(t);
  saved = null; work = new Map(); gathered = new Set(); timer = null; arrivalTimer = null; asking += 1;
}

export function setSaveWork(id: string, now: SaveWork | null): void {
  const next = new Map(work);
  if (now === null) next.delete(id); else next.set(id, now);
  work = next;
  tell();
}

/** An unchanged answer keeps its object, so its row is not drawn again. */
const kept = (id: string, now: SavedPackage): SavedPackage => { const had = saved?.get(id); return had !== undefined && had.at === now.at && had.sheetMark === now.sheetMark ? had : now; };

/** Asks for everything. An answer older than a newer question, or than a save made meanwhile, does not count. */
export async function refreshPackages(): Promise<void> {
  const mine = ++asking, before = saves;
  const got = await savedPackages(null, loadBridgeConfig().url);
  if (mine !== asking) return undefined;
  if (before !== saves) return refreshPackages();
  saved = got.ok ? new Map([...got.value].map(([id, p]) => [id, kept(id, p)])) : null;
  return tell();
}

async function askSaved(): Promise<void> {
  const ids = [...gathered];
  gathered = new Set(); timer = null;
  const got = await savedPackages(ids, loadBridgeConfig().url);
  if (saved !== null && got.ok) {
    const next = new Map(saved);
    for (const id of ids) { const now = got.value.get(id); if (now === undefined) next.delete(id); else next.set(id, now); }
    saved = next;
  }
  work = new Map([...work].filter(([id, w]) => !(w.busy && ids.includes(id))));
  tell();
}

/** Finished files were saved (their ids) or taken out: the links to their icons are asked for again (filelinks.ts), and a list drops what left. */
export interface PackageNews { saved: readonly string[]; removed: readonly string[] }
const changes = new Set<(news: PackageNews) => void>();
export function onPackagesChanged(fn: (news: PackageNews) => void): () => void {
  changes.add(fn);
  return () => { changes.delete(fn); };
}
const tellChanges = (news: PackageNews): void => { for (const fn of [...changes]) fn(news); };

/** These items' files just left the database: nothing has to be asked. */
export function packagesRemoved(ids: readonly string[]): void {
  if (ids.length > 0) tellChanges({ saved: [], removed: ids });
  if (saved === null || !ids.some((id) => saved!.has(id))) return;
  saves += 1;
  const gone = new Set(ids);
  saved = new Map([...saved].filter(([id]) => !gone.has(id)));
  tell();
}

/** The Upload tab lists the packages again once, when no more arrive: its list is every package's whole record. */
function tellArrivals(): void {
  if (arrivalTimer !== null) clearTimeout(arrivalTimer);
  arrivalTimer = setTimeout(() => { arrivalTimer = null; for (const fn of [...arrivals]) fn(); }, QUIET_MS);
}

/** These items' files were just written to the database: their notes follow, and the Upload tab is told. */
export function packagesSaved(ids: readonly string[]): void {
  if (ids.length === 0) return;
  saves += 1;
  for (const id of ids) gathered.add(id);
  timer ??= setTimeout(() => { void askSaved(); }, GATHER_MS);
  tellArrivals();
  tellChanges({ saved: ids, removed: [] });
}

export function onPackagesArrived(fn: () => void): () => void {
  arrivals.add(fn);
  return () => { arrivals.delete(fn); };
}
