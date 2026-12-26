// scancache.ts — what a builder scan keeps between scans of this session
// (2026-12-01, scan speed). Every folder / file call of the browser crosses a
// process boundary, so a scan's cost is their number. Two things are kept per
// root: (1) a small JSON file's parsed content with the size and time it was
// read at — a rescan asks the file for those (one call) and reads the text only
// when they changed; (2) the handle of each pair's `export/export.json`, so it is
// not looked up again. Nothing here outlives the page, and a file that is gone
// or changed is always noticed (its handle answers, or fails).
import type { DirHandleLike, FileHandleLike } from "../lib/fs";

interface Kept { key: string; value: unknown }

const json = new WeakMap<DirHandleLike, Map<string, Kept>>();
const exportFiles = new WeakMap<DirHandleLike, Map<string, FileHandleLike>>();
let generation = 0;
const roots = new Map<DirHandleLike, number>();

function mapOf<V>(store: WeakMap<DirHandleLike, Map<string, V>>, root: DirHandleLike): Map<string, V> {
  if (roots.get(root) !== generation) { roots.set(root, generation); json.delete(root); exportFiles.delete(root); }
  let map = store.get(root);
  if (map === undefined) { map = new Map(); store.set(root, map); }
  return map;
}

const svgTexts = new WeakMap<DirHandleLike, Map<string, { key: string; code: string }>>();

/** A validated SVG text read earlier in this session, while the file's fingerprint (size:time) is still the one it was read at. */
export function keptSvgText(root: DirHandleLike, path: string, fingerprint: string): string | null {
  const hit = svgTexts.get(root)?.get(path);
  return hit !== undefined && hit.key === fingerprint ? hit.code : null;
}

export function keepSvgText(root: DirHandleLike, path: string, fingerprint: string, code: string): void {
  let map = svgTexts.get(root);
  if (map === undefined) { map = new Map(); svgTexts.set(root, map); textRoots.add(root); }
  map.set(path, { key: fingerprint, code });
}

/** An icon written by the app (the artboard icon editor): its kept text is dropped. */
export function dropSvgText(root: DirHandleLike, path: string): void { svgTexts.get(root)?.delete(path); }

/** Tests only: every cache starts empty again. */
export function clearScanCaches(): void { generation += 1; roots.clear(); for (const r of textRoots) svgTexts.delete(r); textRoots.clear(); }
const textRoots = new Set<DirHandleLike>();

/**
 * The file's parsed JSON: from the cache when its size and time are the ones it was read at, else read now.
 * `undefined` when the file is gone or unreadable; `null` when it is not JSON.
 */
export async function cachedJson(root: DirHandleLike, path: string, handle: FileHandleLike): Promise<unknown> {
  const kept = mapOf(json, root), listed = handle.stamp?.() ?? null, before = kept.get(path);
  if (listed !== null && before?.key === `${listed.size}:${listed.mtime}`) return before.value; // a listing told it: no file call
  let file: File;
  try { file = await handle.getFile(); } catch { kept.delete(path); return undefined; }
  const key = `${file.size}:${file.lastModified}`;
  if (before?.key === key) return before.value;
  let value: unknown;
  try { value = JSON.parse(await file.text()) as unknown; } catch { value = null; }
  kept.set(path, { key, value });
  return value;
}

/** The handle of `<dir>/export.json`, looked up once per root and path (null when there is none). */
export async function exportFileOf(root: DirHandleLike, path: string, dir: DirHandleLike): Promise<FileHandleLike | null> {
  const kept = mapOf(exportFiles, root);
  const hit = kept.get(path);
  if (hit !== undefined) return hit;
  const handle = await dir.getFileHandle("export.json").catch(() => null);
  if (handle !== null) kept.set(path, handle);
  return handle;
}

/** A kept export handle that no longer answers is forgotten (the next scan looks it up again). */
export function forgetExportFile(root: DirHandleLike, path: string): void {
  mapOf(exportFiles, root).delete(path);
}
