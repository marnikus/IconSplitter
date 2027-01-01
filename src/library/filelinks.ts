// library/filelinks.ts — which finished files are not of the icon as it is now (2026-12-26,
// docs/current/sor/library-file-links.md; user: "after changes … show me which single artboards in SVG to upload and in
// Upload was updated or deleted, to automatically ask me"). One answer for both tabs. The database is asked when such a tab
// is shown and after every change of an icon or of finished files; on Folders not at all.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { askFileLinks, problemMark, problemOf, type FileLink, type FileProblem } from "../lib/library/filelinks";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { readKey, writeKey } from "../state/safestorage";
import { loadBridgeConfig } from "../upload/configstore";
import { onLibraryChanged } from "./approvalsync";
import { followState, isFollowed, onGoOn, useFileFollow } from "./filefollow";
import { onPackagesChanged } from "./packagenotes";

export interface KnownFileLinks { links: ReadonlyMap<string, FileLink>; current: number }
export const NOT_NOW_KEY = "iconSplitter.library.fileLinksNotNow.v1";

/** Changes this close together are one question. */
const GATHER_MS = 300;

let known: KnownFileLinks | null = null, text = "", asking = 0, turn = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => { for (const fn of [...listeners]) fn(); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function resetFileLinks(): void {
  if (timer !== null) clearTimeout(timer);
  known = null; text = ""; timer = null; asking += 1;
}

/** An answer that says the same changes nothing: no list is drawn again. */
export async function refreshFileLinks(): Promise<void> {
  const mine = ++asking, got = await askFileLinks(loadBridgeConfig().url);
  if (mine !== asking) return;
  const now = got.ok ? JSON.stringify(got.value) : "";
  if (now === text) return;
  text = now;
  known = got.ok && typeof got.value.links === "object" ? { links: new Map(Object.entries(got.value.links)), current: got.value.current } : null;
  turn += 1;
  tell();
}

function refreshSoon(): void {
  timer ??= setTimeout(() => { timer = null; void refreshFileLinks(); }, GATHER_MS);
}

const nobody = (): boolean => false;
/** null = nothing is known. `on`: the tab is the one shown; `also`: it needs the answer though it is hidden (⏱ Auto upload). */
export function useFileLinks(on: boolean, also: () => boolean = nobody): KnownFileLinks | null {
  const mode = useLibraryMode(), now = useSyncExternalStore(subscribe, () => known, () => null);
  const wanted = useRef(() => on), ready = mode === "database";
  wanted.current = () => on || also();
  useEffect(() => { if (on && ready) void refreshFileLinks(); }, [on, ready]);
  useEffect(() => {
    if (!ready) return undefined;
    const ask = () => { if (wanted.current()) refreshSoon(); };
    const offs = [onLibraryChanged(ask), onPackagesChanged(ask), onGoOn(ask)]; // onGoOn: a repaired sheet reaches the database after its files (2026-12-29)
    return () => { for (const off of offs) off(); };
  }, [ready]);
  return ready ? now : null;
}

/** One item's finished files: of the icons as they are now ("current"), being made again by themselves ("itself"), or waiting for the user ("other"). */
export type FilesNow = "current" | "itself" | "other";
/** null = the database has not answered (or the app is on Folders): nothing is known. Of an item without files it says "current". */
export function filesNow(id: string): FilesNow | null {
  if (known === null || libraryMode() !== "database") return null;
  const link = known.links.get(id), kind = link === undefined ? null : problemOf(link), follow = followState();
  if (link === undefined || kind === null) return "current";
  return !follow.stopped && isFollowed({ id, kind, link }, follow) ? "itself" : "other";
}
/** A row asks for nothing the app is doing itself (2027-01-01). */
export function useFilesNow(id: string): FilesNow | null {
  useFileFollow();
  return useSyncExternalStore(subscribe, () => filesNow(id), () => null);
}
/** A list that filters by it is made again when an answer changed. */
export const useLinksTurn = (): string => { const { failed, stopped } = useFileFollow(); return `${useSyncExternalStore(subscribe, () => turn, () => 0)} ${stopped} ${failed.size}`; };

const notNow = (): ReadonlySet<string> => {
  try { const kept: unknown = JSON.parse(readKey(NOT_NOW_KEY) ?? "[]"); return new Set(Array.isArray(kept) ? kept.filter((m): m is string => typeof m === "string") : []); } catch { return new Set(); }
};
/** "Not now" for exactly these problems; none = they are asked about again. */
export function putOff(problems: readonly FileProblem[]): void {
  writeKey(NOT_NOW_KEY, JSON.stringify(problems.map(problemMark)));
  tell();
}
/** Every one of them was put off: nothing new since. */
export function allPutOff(problems: readonly FileProblem[]): boolean {
  const kept = notNow();
  return problems.every((p) => kept.has(problemMark(p)));
}
/** Drawn again when the choice changes. */
export const useNotNow = (): string => useSyncExternalStore(subscribe, () => readKey(NOT_NOW_KEY) ?? "", () => "");
