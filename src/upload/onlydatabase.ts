// onlydatabase.ts — on 🗄 Database, SVG to upload works from the library database alone (2026-12-26 as a choice, always
// since 2026-12-28; docs/current/sor/upload-only-database.md); on 📁 Folders from its folder. Here: what the tab reads now,
// and when it reads its list again.
import { useEffect, useRef } from "react";
import type { DirHandleLike } from "../lib/fs";
import { onLibraryChanged } from "../library/approvalsync";
import { openIconRoot } from "../library/iconroot";
import { onPackagesArrived } from "../library/packagenotes";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { ROOT_KEYS, workingRoot } from "../state/tabroot";
import { useAppSlice } from "../state/useAppState";

/** The tab works from the database, right now. */
export const onlyDatabase = (): boolean => libraryMode() === "database";

/** What the tab reads now: the database's icons, freshly listed, or its folder (null = none). A database that does not answer is a reason. */
export async function rootToRead(now: DirHandleLike | null): Promise<{ root: DirHandleLike | null; reason?: string }> {
  if (!onlyDatabase()) return { root: now ?? await workingRoot(ROOT_KEYS.upload) };
  const got = await openIconRoot();
  return got.ok ? { root: got.root } : { root: null, reason: got.reason };
}

/** News that come together (many icons approved) are one listing. */
const PAUSE_MS = 400;

/**
 * The switch turned: what the other side showed goes at once (`leave`), also in a hidden tab, and the list is read again.
 * On 🗄 Database it follows the database — an icon saved, finished files that arrived, another database. A hidden tab and a
 * running job wait: the list is read once, afterwards.
 */
export function useOnlyDatabase(idle: boolean, does: { load: () => void; leave: () => void }): void {
  const shown = useAppSlice("tab") === "upload", on = useLibraryMode() === "database";
  const was = useRef(false), due = useRef(false), free = useRef(false), again = useRef<() => void>(() => undefined), latest = useRef({ ...does, idle });
  free.current = idle && shown;
  latest.current = { ...does, idle };
  again.current = () => { if (!free.current) due.current = true; else { due.current = false; does.load(); } };
  useEffect(() => {
    if (on !== was.current && latest.current.idle) latest.current.leave();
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
