// autosave.ts — an approved icon that is changed is saved to the database again by itself (2026-12-26,
// docs/current/sor/library-db-note.md; user: "if changed icon was approved then changed it should be updated in DB
// automatically and make some indicator to the user"). Another version, an edit, a cut tail or an Undo: the row says
// "saving", a moment later the icon is saved, then the row says "updated".
//
// Only a change SEEN here is followed: the database had this very SVG, and then the file or the chosen version became
// another one. An icon that differs from the start (a copy of the folder with older files, another database, a change
// taken back in the history window) is never written over by itself; its row keeps the button.
import { useSyncExternalStore } from "react";
import type { DirHandleLike } from "../lib/fs";
import { libraryMode } from "../state/librarymode";
import { onLibraryChanged, saveApprovedIcons } from "./approvalsync";
import { dbNoteOf } from "./dbnotes";
import { svgFileRevision } from "../svg/usesvgtext";

/** Several changes one after another are one save; a refused save is tried again after a while. */
export const autoSaveTiming = { quietMs: 1200, againMs: 30_000 };

export type AutoSave = { state: "saving" } | { state: "updated" } | { state: "failed"; reason: string };
/** An approved icon that may have to be saved; `path`: the SVG it shows. */
export interface FollowedRow { id: string; path: string; metaPath: string; approved: boolean }
/** `file`: which writing of which file, so a change made while a save is under way is not lost. */
interface Place { root: DirHandleLike; metaPath: string; handleKey: string; file: string }

let states: ReadonlyMap<string, AutoSave> = new Map();
const queue = new Map<string, Place>();
/** Icons the database had exactly as they were shown, in `seenRoot`. */
const seen = new Set<string>();
/** Being saved or just saved, until the database's list says so too. */
const settled = new Map<string, string>();
let seenRoot: DirHandleLike | null = null, seenTurn = 0, staleTurn = 0;
let timer: ReturnType<typeof setTimeout> | null = null, busy = false;
const listeners = new Set<() => void>();

function set(changes: ReadonlyMap<string, AutoSave | null>): void {
  if ([...changes].every(([id, s]) => (states.get(id)?.state ?? null) === (s?.state ?? null) && s?.state !== "failed")) return;
  const next = new Map(states);
  for (const [id, s] of changes) if (s === null) next.delete(id); else next.set(id, s);
  states = next;
  for (const fn of [...listeners]) fn();
}

export const useAutoSave = (id: string): AutoSave | null =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => states.get(id) ?? null, () => null);

/** Another folder, another database, a change taken back: what was seen before says nothing about it. */
function forget(): void {
  seen.clear();
  settled.clear();
  if (states.size > 0) set(new Map([...states.keys()].map((id) => [id, null])));
}

onLibraryChanged((news) => { if (news === "all") { staleTurn = seenTurn; queue.clear(); forget(); } }); // what waited was meant for the database as it was

/** Tests: nothing seen, nothing waiting. */
export function resetAutoSave(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null; busy = false; seenRoot = null; seenTurn = 0; staleTurn = 0;
  queue.clear();
  forget();
}

function wake(ms = autoSaveTiming.quietMs): void {
  if (timer !== null || busy || queue.size === 0) return;
  timer = setTimeout(() => { timer = null; void saveQueue(); }, ms);
}

/** What a save did to its icons: updated, or why not — a refused one waits in the queue for the next try. */
function settle(taken: ReadonlyMap<string, Place>, out: { saved: ReadonlySet<string>; failed: string | null }): void {
  const next = new Map<string, AutoSave>();
  for (const [id, place] of taken) {
    const again = queue.has(id); // changed once more while it was being saved
    if (out.saved.has(id)) { if (!again) next.set(id, { state: "updated" }); continue; }
    settled.delete(id);
    if (out.failed !== null && !again) queue.set(id, place);
    next.set(id, { state: "failed", reason: out.failed ?? "its approved SVG was not found in the folder" });
  }
  set(next);
}

/** The queue's icons, saved together (one request per group of folders). */
async function saveQueue(): Promise<void> {
  if (busy || queue.size === 0 || libraryMode() !== "database") return;
  busy = true;
  const taken = new Map(queue);
  queue.clear();
  for (const [id, p] of taken) settled.set(id, p.file);
  const recs = [...taken].map(([id, p]) => ({ id, review: "approved" as const, at: { handleKey: p.handleKey, metaPath: p.metaPath } }));
  const out = await saveApprovedIcons(recs, { placeOf: async (rec) => taken.get(rec.id) ?? null });
  busy = false;
  settle(taken, out);
  wake(out.failed !== null ? autoSaveTiming.againMs : undefined);
}

const fileOf = (path: string) => `${path}\0${svgFileRevision(path)}`;

function isDue(row: FollowedRow): boolean {
  return row.approved && row.path !== "" && seen.has(row.id) && settled.get(row.id) !== fileOf(row.path) && dbNoteOf(row.id)?.state === "changed";
}

/** Nothing to save (any more): a change taken back leaves the queue. What another folder or an artboard put there stays. */
function letGo(root: DirHandleLike, id: string): null | undefined {
  const waiting = queue.get(id);
  if (waiting === undefined) return states.get(id)?.state === "saving" && !settled.has(id) ? null : undefined;
  if (waiting.handleKey === "builder" || waiting.root !== root) return undefined;
  queue.delete(id);
  return null;
}

/** What the row's change means for the queue; undefined = the row's state stays. */
function follow(root: DirHandleLike, row: FollowedRow): AutoSave | null | undefined {
  if (dbNoteOf(row.id)?.state === "in") { seen.add(row.id); settled.delete(row.id); }
  if (libraryMode() !== "database" || !isDue(row)) return letGo(root, row.id);
  queue.set(row.id, { root, metaPath: row.metaPath, handleKey: "svg", file: fileOf(row.path) });
  return states.get(row.id)?.state === "failed" ? undefined : { state: "saving" };
}

/** The rows as their notes are now (`turn`: which answer of the database they rest on). */
export function followRows(root: DirHandleLike, rows: readonly FollowedRow[], turn: number): void {
  if (root !== seenRoot) { forget(); seenRoot = root; }
  seenTurn = turn;
  if (turn <= staleTurn) return; // still the answer from before the database became another one
  const changes = new Map<string, AutoSave | null>();
  for (const row of rows) { const state = follow(root, row); if (state !== undefined) changes.set(row.id, state); }
  set(changes);
  wake();
}

/** An icon whose file was just written from the builder's artboard: it is approved, or the save leaves it out. */
export function followWritten(root: DirHandleLike, icon: { id: string; metaPath: string; svgPath: string }): void {
  if (libraryMode() !== "database") return;
  queue.set(icon.id, { root, metaPath: icon.metaPath, handleKey: "builder", file: fileOf(icon.svgPath) });
  set(new Map([[icon.id, { state: "saving" }]]));
  wake();
}
