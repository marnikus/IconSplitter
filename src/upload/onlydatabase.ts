// onlydatabase.ts — ☑ Only from the database (2026-12-26, docs/current/sor/upload-only-database.md): the choice, and when
// SVG to upload reads its list again because of it. It counts in 🗄 Database mode only; on 📁 Folders the tab always works
// from its folder. The choice is remembered.
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { DirHandleLike } from "../lib/fs";
import { onLibraryChanged } from "../library/approvalsync";
import { openIconRoot } from "../library/iconroot";
import { onPackagesArrived } from "../library/packagenotes";
import { isPackageRoot } from "../library/packageroot";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { readKey, writeKey } from "../state/safestorage";
import { ROOT_KEYS, workingRoot } from "../state/tabroot";
import { useAppSlice } from "../state/useAppState";

export const ONLY_DATABASE_KEY = "iconSplitter.upload.onlyDatabase.v1";

const listeners = new Set<() => void>();
const ticked = (): boolean => readKey(ONLY_DATABASE_KEY) === "1";

export function setOnlyDatabase(on: boolean): void {
  writeKey(ONLY_DATABASE_KEY, on ? "1" : "0");
  for (const fn of [...listeners]) fn();
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useOnlyDatabaseTick = (): boolean => useSyncExternalStore(subscribe, ticked, ticked);

/** The tab works from the database alone, right now. */
export const onlyDatabase = (): boolean => libraryMode() === "database" && ticked();

/** The tab's real folder, also while its list comes from the database: for Location. */
export async function folderOf(root: DirHandleLike | null): Promise<DirHandleLike | null> {
  return isPackageRoot(root) ? workingRoot(ROOT_KEYS.upload) : root;
}

/** What the tab reads now: the database's icons, freshly listed, or its folder (null = none). A database that does not answer is a reason. */
export async function rootToRead(now: DirHandleLike | null): Promise<{ root: DirHandleLike | null; reason?: string }> {
  if (!onlyDatabase()) return { root: now === null ? await workingRoot(ROOT_KEYS.upload) : await folderOf(now) };
  const got = await openIconRoot();
  return got.ok ? { root: got.root } : { root: null, reason: got.reason };
}

/** News that come together (many icons approved) are one listing. */
const PAUSE_MS = 400;

/**
 * Ticked, unticked or switched: the list is read again. While ticked it follows the database — an icon saved, finished
 * files that arrived, another database. A hidden tab and a running job wait: the list is read once, afterwards.
 */
export function useOnlyDatabase(idle: boolean, load: () => void): void {
  const mode = useLibraryMode(), tick = useOnlyDatabaseTick(), shown = useAppSlice("tab") === "upload", on = tick && mode === "database";
  const was = useRef(false), due = useRef(false), free = useRef(false), again = useRef<() => void>(() => undefined);
  free.current = idle && shown;
  again.current = () => { if (!free.current) due.current = true; else { due.current = false; load(); } };
  useEffect(() => {
    if (on || was.current) again.current();
    was.current = on;
  }, [on]);
  useEffect(() => {
    if (!on) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (timer !== null) clearTimeout(timer); timer = setTimeout(() => again.current(), PAUSE_MS); };
    const offs = [onPackagesArrived(soon), onLibraryChanged((news) => { if (news === "all" || news.saved.length > 0) soon(); })];
    return () => { if (timer !== null) clearTimeout(timer); for (const off of offs) off(); };
  }, [on]);
  useEffect(() => { if (idle && shown && due.current) again.current(); }, [idle, shown]);
}
