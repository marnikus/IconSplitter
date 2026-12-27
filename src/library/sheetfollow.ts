// sheetfollow.ts — finished sheets whose files follow their icons by themselves: what the screens say about it, Stop and Go
// on (2026-12-27, docs/current/sor/library-sheets-follow.md; user: "it is already in the DB and all icons are linked, why
// does it not do so automatically?"). The work is done by svgBuilder/sheetfollower.ts; nothing
// here is kept: after a restart the database says again which files are older than a drawing.
import { useSyncExternalStore } from "react";
import { problemMark, type FileProblem } from "../lib/library/filelinks";

export interface SheetFollow {
  /** 🗄 Database: the files of finished sheets are made again by themselves. */
  on: boolean;
  /** The user pressed Stop. */
  stopped: boolean;
  /** Sheet id → which problem was tried, and why its files could not be made. Another change of an icon is another problem. */
  failed: ReadonlyMap<string, { mark: string; reason: string }>;
}

const NONE: SheetFollow = { on: false, stopped: false, failed: new Map() };
let now = NONE;
const listeners = new Set<() => void>(), goers = new Set<() => void>();

export const followState = (): SheetFollow => now;
export const useSheetFollow = (): SheetFollow => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, followState, () => NONE);

export function setFollow(patch: Partial<SheetFollow>): void {
  now = { ...now, ...patch };
  for (const fn of [...listeners]) fn();
}
export const resetSheetFollow = (): void => setFollow(NONE);

export function noteFailed(problem: FileProblem, reason: string | null): void {
  if (reason === null && !now.failed.has(problem.id)) return;
  const failed = new Map(now.failed);
  if (reason === null) failed.delete(problem.id); else failed.set(problem.id, { mark: problemMark(problem), reason });
  setFollow({ failed });
}

export const stopFollowing = (): void => setFollow({ stopped: true });
export function goOnFollowing(): void {
  setFollow({ stopped: false });
  for (const fn of [...goers]) fn();
}
export function onGoOn(fn: () => void): () => void {
  goers.add(fn);
  return () => { goers.delete(fn); };
}

/** A sheet with a changed icon that was not tried yet: nobody has to be asked about it. */
export const isFollowed = (p: FileProblem, follow: SheetFollow): boolean =>
  follow.on && p.kind === "sheetOlder" && follow.failed.get(p.id)?.mark !== problemMark(p);
