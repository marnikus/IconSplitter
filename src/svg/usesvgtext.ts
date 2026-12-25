// usesvgtext.ts — reads one relative SVG file out of the picked root for its
// row's preview and the editor modal, with per-path revision subscriptions and
// per-DirHandleLike text caching so opening the editor on an already-loaded SVG
// needs zero disk reads and bumping 1 file wakes only listeners of that file.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { DirHandleLike } from "../lib/fs";
import { readSvgText } from "./svgfiles";
import { trackPreviewRead } from "../lib/previewload";
import { createLimiter } from "../lib/limiter";
import type { Gather } from "../lib/gather";

const revisions = new Map<string, number>();
const listenersByPath = new Map<string, Set<() => void>>();

/** The small preview (svg/sheet) shows hundreds at once; an icon is 1–4 KB. */
const TEXT_CACHE_MAX = 4096;
/**
 * So many files are read at a time, in the order they were asked for: hundreds at once give no picture before nearly
 * all are read (the user's disk, 200 files: the first after 143 ms, 16 at a time after 10, the whole not slower).
 * One scrolled away before its turn is not read at all.
 */
const inTurn = createLimiter(16);
const exactByRoot = new WeakMap<DirHandleLike, Map<string, string | null>>();
const latestByRoot = new WeakMap<DirHandleLike, Map<string, string | null>>();

function getBucket(store: WeakMap<DirHandleLike, Map<string, string | null>>, root: DirHandleLike): Map<string, string | null> {
  let map = store.get(root);
  if (map === undefined) {
    map = new Map();
    store.set(root, map);
  }
  return map;
}

function lruGet(map: Map<string, string | null>, key: string): string | null | undefined {
  if (!map.has(key)) return undefined;
  const val = map.get(key)!;
  map.delete(key);
  map.set(key, val);
  return val;
}

function lruSet(map: Map<string, string | null>, key: string, val: string | null): void {
  if (map.has(key)) map.delete(key);
  else if (map.size >= TEXT_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
}

/** Shown as soon as it is read. */
const AT_ONCE: Gather = (give) => give();

/** Told of every written SVG file (svg/svgstamps.ts). */
const fileListeners = new Set<() => void>();
export function onSvgFileChange(fn: () => void): () => void {
  fileListeners.add(fn);
  return () => { fileListeners.delete(fn); };
}
/** How often this file was written since the page opened. */
export const svgFileRevision = (relPath: string): number => revisions.get(relPath) ?? 0;

/** Tells only the preview(s) showing `relPath` to read the file again. */
export function bumpSvgFile(relPath: string): void {
  revisions.set(relPath, (revisions.get(relPath) ?? 0) + 1);
  const subs = listenersByPath.get(relPath);
  if (subs !== undefined) subs.forEach((fn) => fn());
  fileListeners.forEach((fn) => fn());
}

/**
 * After a scan (2026-12-25): the previews of `changed` files, and of files that could not be read, are read again — no
 * others. Every scan that found any difference used to throw away all of them (1,500 icons: 1,500 files).
 */
export function rereadChanged(root: DirHandleLike, changed: (relPath: string) => boolean): void {
  const paths = new Set(listenersByPath.keys()), unread = new Set<string>();
  for (const [key, text] of getBucket(latestByRoot, root)) {
    const path = key.slice(key.indexOf("\0") + 1);
    paths.add(path);
    if (text === null) unread.add(path);
  }
  for (const path of paths) if (unread.has(path) || changed(path)) bumpSvgFile(path);
}

function usePathRevision(relPath: string): number {
  return useSyncExternalStore(
    (onChange) => {
      if (relPath === "") return () => {};
      let subs = listenersByPath.get(relPath);
      if (subs === undefined) {
        subs = new Set();
        listenersByPath.set(relPath, subs);
      }
      subs.add(onChange);
      return () => {
        subs!.delete(onChange);
        if (subs!.size === 0) listenersByPath.delete(relPath);
      };
    },
    () => (relPath === "" ? 0 : revisions.get(relPath) ?? 0),
  );
}

function readCachedExact(root: DirHandleLike | null, token: number, relPath: string, rev: number): string | null | undefined {
  if (root === null || relPath === "") return null;
  return lruGet(getBucket(exactByRoot, root), `${token}\0${relPath}\0${rev}`);
}

function readCachedFallback(root: DirHandleLike | null, token: number, relPath: string, rev: number): string | null {
  const exact = readCachedExact(root, token, relPath, rev);
  if (exact !== undefined) return exact;
  return root === null ? null : lruGet(getBucket(latestByRoot, root), `${token}\0${relPath}`) ?? null;
}

function useLoadMissingSvg(
  rootRef: { current: DirHandleLike | null },
  key: { token: number; relPath: string; rev: number },
  onLoaded: (exactKey: string, text: string | null) => void,
  gather: Gather,
): void {
  useEffect(() => {
    const r = rootRef.current;
    if (r === null || key.relPath === "") return;
    const exactKey = `${key.token}\0${key.relPath}\0${key.rev}`;
    // known by now, though not yet when this was drawn: an earlier read of the same file ended in between
    const known = lruGet(getBucket(exactByRoot, r), exactKey);
    if (known !== undefined) return onLoaded(exactKey, known);
    let cancelled = false;
    const show = (text: string | null) => gather(() => { if (!cancelled) onLoaded(exactKey, text); });
    void trackPreviewRead(inTurn(async () => (cancelled ? undefined : readSvgText(r, key.relPath)))).then((next) => {
      if (next === undefined) return;
      lruSet(getBucket(exactByRoot, r), exactKey, next);
      lruSet(getBucket(latestByRoot, r), `${key.token}\0${key.relPath}`, next);
      if (!cancelled) show(next);
    }, () => {
      lruSet(getBucket(exactByRoot, r), exactKey, null);
      lruSet(getBucket(latestByRoot, r), `${key.token}\0${key.relPath}`, null);
      if (!cancelled) show(null);
    });
    return () => { cancelled = true; };
  }, [rootRef, key.token, key.relPath, key.rev, onLoaded, gather]);
}

/** `gather`: how a text just read is handed over — a sheet of hundreds takes them in groups (lib/gather). */
export function useSvgText(
  rootRef: { current: DirHandleLike | null },
  rootToken: number,
  relPath: string,
  gather: Gather = AT_ONCE,
): string | null {
  const rev = usePathRevision(relPath);
  const root = rootRef.current;
  const exactKey = `${rootToken}\0${relPath}\0${rev}`;
  const cachedExact = readCachedExact(root, rootToken, relPath, rev);
  const [state, setState] = useState<{ key: string; text: string | null }>(() => ({
    key: exactKey,
    text: readCachedFallback(root, rootToken, relPath, rev),
  }));
  const onLoaded = useMemo(() => (k: string, text: string | null) => setState((s) => (s.key === k && s.text === text ? s : { key: k, text })), []);
  useLoadMissingSvg(rootRef, { token: rootToken, relPath, rev }, onLoaded, gather);
  if (relPath === "") return null;
  if (cachedExact !== undefined) return cachedExact;
  return state.key === exactKey ? state.text : readCachedFallback(root, rootToken, relPath, rev);
}
