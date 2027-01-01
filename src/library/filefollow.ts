// filefollow.ts — finished files that follow their icons by themselves: what the screens say about it, Stop and Go on
// (2026-12-27 for sheets, 2026-12-28 for single icons too, docs/current/sor/library-sheets-follow.md; user: "it is already in
// the DB and all icons are linked, why does it not do so automatically?"). The work is done by filefollower.ts; nothing here
// is kept: after a restart the database says again which files are older than a drawing.
import { useSyncExternalStore } from "react";
import { canUpdate, isEdited, isOldSheet, problemMark, type FileProblem } from "../lib/library/filelinks";

export interface FileFollow {
  /** 🗄 Database: finished files are made again by themselves. */
  on: boolean;
  /** The user pressed Stop. */
  stopped: boolean;
  /** Package id → which problem was tried, and why its files could not be made. Another change of an icon is another problem. */
  failed: ReadonlyMap<string, { mark: string; reason: string }>;
  /** What the tabs say was changed by the user since its files were made, as it was last looked at. */
  edited: readonly FileProblem[];
}

const NONE: FileFollow = { on: false, stopped: false, failed: new Map(), edited: [] };
let now = NONE;
const listeners = new Set<() => void>(), goers = new Set<() => void>();

export const followState = (): FileFollow => now;
export const useFileFollow = (): FileFollow => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, followState, () => NONE);

export function setFollow(patch: Partial<FileFollow>): void {
  now = { ...now, ...patch };
  for (const fn of [...listeners]) fn();
}
export function resetFileFollow(): void {
  if (editTimer !== null) clearTimeout(editTimer);
  editTimer = null;
  setFollow(NONE);
}

/** So long after the user's last change its files are made: not at every word of a banner. */
export const editTiming = { quietMs: 2000 };
let editTimer: ReturnType<typeof setTimeout> | null = null;
const editors = new Set<() => void>();
/** Something that finished files are made from was changed in a tab (docs/current/sor/library-saves-itself.md). */
export function filesEdited(): void {
  if (editTimer !== null) clearTimeout(editTimer);
  editTimer = setTimeout(() => { editTimer = null; for (const fn of [...editors]) fn(); }, editTiming.quietMs);
}
export function onFilesEdited(fn: () => void): () => void {
  editors.add(fn);
  return () => { editors.delete(fn); };
}
const marks = (list: readonly FileProblem[]): string => list.map(problemMark).join(" ");
export function noteEdited(edited: readonly FileProblem[]): void {
  if (marks(edited) !== marks(now.edited)) setFollow({ edited });
}

export const noteFailed = (problem: FileProblem, reason: string): void => setFollow({ failed: new Map(now.failed).set(problem.id, { mark: problemMark(problem), reason }) });
/** They have new files, whoever made them. */
export function forgetFailed(ids: readonly string[]): void {
  if (ids.some((id) => now.failed.has(id))) setFollow({ failed: new Map([...now.failed].filter(([id]) => !ids.includes(id))) });
}

export const stopFollowing = (): void => setFollow({ stopped: true });
export function goOnFollowing(): void {
  setFollow({ stopped: false });
  for (const fn of [...goers]) fn();
}
/** These sheets were changed: files that could not be made of them may be possible now. */
export function sheetsChanged(ids: readonly string[]): void {
  if (ids.length === 0) return;
  forgetFailed(ids);
  for (const fn of [...goers]) fn();
}
export function onGoOn(fn: () => void): () => void {
  goers.add(fn);
  return () => { goers.delete(fn); };
}

/** What the user changed (2027-01-01), files of a changed icon, the first ones of an approved icon (2027-01-01), or files of a sheet with one, or of a sheet that has another icon in place of a declined one, that were not tried yet: nobody has to be asked about them. */
export const isFollowed = (p: FileProblem, follow: FileFollow): boolean =>
  follow.on && (canUpdate(p) || isOldSheet(p) || isEdited(p)) && follow.failed.get(p.id)?.mark !== problemMark(p);
