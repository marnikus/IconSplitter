// library/filelinks.ts — which finished files are not of the icon as it is now (2026-12-26,
// docs/current/sor/library-file-links.md; user: "after changes … show me which single artboards in SVG to upload and in
// Upload was updated or deleted, to automatically ask me"). One answer for both tabs. The database is asked when such a tab
// is shown and after every change of an icon or of finished files; on Folders not at all.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { askFileLinks, problemMark, type FileLink, type FileProblem } from "../lib/library/filelinks";
import { useLibraryMode } from "../state/librarymode";
import { readKey, writeKey } from "../state/safestorage";
import { loadBridgeConfig } from "../upload/configstore";
import { onLibraryChanged } from "./approvalsync";
import { onGoOn } from "./filefollow";
import { onPackagesChanged } from "./packagenotes";

export interface KnownFileLinks { links: ReadonlyMap<string, FileLink>; current: number }
export const NOT_NOW_KEY = "iconSplitter.library.fileLinksNotNow.v1";

/** Changes this close together are one question. */
const GATHER_MS = 300;

let known: KnownFileLinks | null = null, text = "", asking = 0;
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
