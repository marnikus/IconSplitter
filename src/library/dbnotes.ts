// dbnotes.ts — is an icon in the library database as it is now (2026-12-24, docs/current/sor/library-db-note.md; user:
// "it should say clear in row … if it in DB now or it not. Or it was updated and need to be resaved")? The database
// says briefly which icons it has, each with its SVG file's size and time. The same size and time = the same file.
// Otherwise the two texts decide: a copied folder or an edit taken back is not a change. Nothing is said while the
// database does not answer. One answer per row is kept here, so only rows whose answer changes are drawn again.
import { useSyncExternalStore } from "react";
import { iconSvgs, savedIcons, type SavedIcon } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";

export type DbState = "in" | "out" | "changed";
/** The notes' words, in every tab. */
export const DB_WORDS: Record<DbState, string> = { in: "✓ In DB", out: "Not in DB", changed: "↻ Changed" };
export interface DbNote { state: DbState; /** The version the database has, and when it was saved. */ version: number | null; at: string }

/** The SVG a row shows; `path` "" = none, `stamp` null = not known, look at the file. */
export interface ShownSvg { id: string; path: string; stamp: string | null }
type TextOf = (path: string) => Promise<string | null>;
/** `together` (2026-12-26): asked once for all files that have to be compared, so they are read in one look, not one by one. */
export interface NoteIo { stampOf: (path: string) => Promise<string | null>; textOf: TextOf; together?: (paths: readonly string[]) => Promise<{ textOf: TextOf; close: () => void }> }

/** Texts compared per request. */
const GROUP = 50;
const OUT: DbNote = { state: "out", version: null, at: "" };

let saved: ReadonlyMap<string, SavedIcon> | null = null;
let savedTurn = 0, asking = 0, judging = 0;
/** What the next question covers: the icons changed since the last answer; null = everything. */
let due: Set<string> | null = null;
let notes: ReadonlyMap<string, DbNote> = new Map();
/** Compared texts: this file against this saved icon → the same? */
const verdicts = new Map<string, boolean>();
const listeners = new Set<() => void>();
const tell = () => { for (const fn of [...listeners]) fn(); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const dbNoteOf = (id: string): DbNote | null => notes.get(id) ?? null;
export const useDbNote = (id: string): DbNote | null => useSyncExternalStore(subscribe, () => dbNoteOf(id), () => null);
/** Changes when the database's list was asked for again. */
export const useSavedTurn = (): number => useSyncExternalStore(subscribe, () => savedTurn, () => 0);

export function resetDbNotes(): void {
  saved = null; due = null; notes = new Map(); verdicts.clear(); asking += 1; judging += 1;
}

/** What was known, with the asked icons as they are now (one not answered is not there any more). */
function withAnswers(had: ReadonlyMap<string, SavedIcon>, asked: ReadonlySet<string>, got: ReadonlyMap<string, SavedIcon>): Map<string, SavedIcon> {
  const next = new Map(had);
  for (const id of asked) { const now = got.get(id); if (now === undefined) next.delete(id); else next.set(id, now); }
  return next;
}

/**
 * Asks the database what it has: everything, or only the icons a decision changed (2026-12-25). Only the newest question's
 * answer counts, so a question covers what the ones before it asked for too.
 */
export async function refreshSaved(ids?: readonly string[]): Promise<void> {
  if (ids === undefined || saved === null) due = null;
  else for (const id of ids) due?.add(id);
  const mine = ++asking, asked = due, had = saved;
  const got = await savedIcons(asked === null ? null : [...asked], loadBridgeConfig().url);
  if (mine !== asking) return;
  saved = !got.ok ? null : asked === null || had === null ? got.value : withAnswers(had, asked, got.value);
  due = new Set();
  savedTurn += 1;
  tell();
}

function publish(next: Map<string, DbNote>): void {
  for (const [id, note] of next) {
    const old = notes.get(id);
    if (old !== undefined && old.state === note.state && old.version === note.version && old.at === note.at) next.set(id, old);
  }
  notes = next;
  tell();
}

const noteFor = (state: DbState, had: SavedIcon | undefined): DbNote => (had === undefined ? OUT : { state, version: had.version, at: had.at });
const verdictKey = (row: ShownSvg, had: SavedIcon, stamp: string) => [row.id, had.at, had.fingerprint, row.path, stamp].join("\0");

/** What is known without opening a file; null = it has to be compared. */
function known(row: ShownSvg, had: SavedIcon | undefined, stamp: string | null): DbState | null {
  if (had === undefined) return "out";
  if (row.path === "") return "changed";
  if (stamp === null) return null;
  if (stamp === had.fingerprint) return "in";
  const same = verdicts.get(verdictKey(row, had, stamp));
  return same === undefined ? null : same ? "in" : "changed";
}

/** One group's answers: first the files' size and time, then the texts of those that differ. */
async function compare(rows: readonly ShownSvg[], have: ReadonlyMap<string, SavedIcon>, io: NoteIo): Promise<Map<string, DbNote>> {
  const out = new Map<string, DbNote>();
  const stamped = await Promise.all(rows.map(async (row) => ({ row, had: have.get(row.id)!, stamp: row.stamp ?? await io.stampOf(row.path) })));
  const differ = stamped.filter(({ row, had, stamp }) => {
    const state = stamp === null ? "changed" : known(row, had, stamp);
    if (state !== null) out.set(row.id, noteFor(state, had));
    return state === null;
  });
  if (differ.length === 0) return out;
  const got = await iconSvgs(differ.map((d) => d.row.id), loadBridgeConfig().url);
  if (!got.ok) return out;
  await Promise.all(differ.map(async ({ row, had, stamp }) => {
    const same = await io.textOf(row.path) === got.value.svgs[row.id];
    verdicts.set(verdictKey(row, had, stamp!), same);
    out.set(row.id, noteFor(same ? "in" : "changed", had));
  }));
  return out;
}

/** The rows whose texts decide, group by group; false = a newer call has ended this one. */
async function compareAll(open: readonly ShownSvg[], have: ReadonlyMap<string, SavedIcon>, io: NoteIo, mine: number): Promise<boolean> {
  const look = open.length === 0 ? undefined : await io.together?.(open.map((row) => row.path));
  try {
    for (let i = 0; i < open.length; i += GROUP) {
      if (mine !== judging) return false;
      const found = await compare(open.slice(i, i + GROUP), have, look === undefined ? io : { ...io, textOf: look.textOf });
      if (mine !== judging) return false;
      publish(new Map([...notes, ...found]));
    }
    return true;
  } finally { look?.close(); }
}

/** Answers every row: at once where size and time say it, the rest by their texts. A newer call ends an older one (false). */
export async function noteRows(rows: readonly ShownSvg[], io: NoteIo): Promise<boolean> {
  const mine = ++judging, have = saved;
  if (have === null) { if (notes.size > 0) publish(new Map()); return false; }
  const next = new Map<string, DbNote>(), open: ShownSvg[] = [];
  for (const row of rows) {
    const had = have.get(row.id), state = known(row, had, row.stamp), old = notes.get(row.id);
    if (state !== null) next.set(row.id, noteFor(state, had));
    else { open.push(row); if (old !== undefined) next.set(row.id, old); } // the last answer stays until the new one is there
  }
  publish(next);
  return compareAll(open, have, io, mine);
}
