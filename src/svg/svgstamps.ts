// svgstamps.ts — size and time of the SVG files Generate SVG shows (2026-12-24): what tells whether the library
// database still has the file as it is. A scan has them for every file already — also a scan that found nothing else
// new; a file made or written since then is looked at when it is asked for.
import { useSyncExternalStore } from "react";
import type { DirHandleLike } from "../lib/fs";
import { resolveFile } from "../selection/handles";
import { onSvgFileChange, svgFileRevision } from "./usesvgtext";

let scanned: ReadonlyMap<string, string> = new Map();
/** Looked at since the scan: path + revision → "size:time". */
let looked = new Map<string, string>();
let turn = 0;
const listeners = new Set<() => void>();
const moved = () => { turn += 1; for (const fn of [...listeners]) fn(); };
onSvgFileChange(moved);

/** A finished scan's files (relPath → "size:time"). */
export function setScannedStamps(files: ReadonlyMap<string, string>): void {
  scanned = files;
  looked = new Map();
  moved();
}

/** What the scan knows; null = made or written since, so the file has to be looked at. */
export const scannedStamp = (path: string): string | null => (svgFileRevision(path) > 0 ? null : scanned.get(path) ?? null);

/** The file's size and time now; null when it is gone or cannot be read. */
export async function stampNow(root: DirHandleLike, path: string): Promise<string | null> {
  const key = `${path}\0${svgFileRevision(path)}`;
  const known = looked.get(key);
  if (known !== undefined) return known;
  const into = looked;
  try {
    const file = await (await resolveFile(root, path))?.getFile();
    if (file === undefined) return null;
    const stamp = `${file.size}:${file.lastModified}`;
    into.set(key, stamp);
    return stamp;
  } catch {
    return null;
  }
}

/** Changes with every scan and every written SVG. */
export function useStampTurn(): number {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => turn, () => turn);
}
