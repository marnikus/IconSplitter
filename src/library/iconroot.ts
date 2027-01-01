// iconroot.ts — the database's approved icons as the folder SVG to upload works in (2026-12-26,
// docs/current/sor/upload-only-database.md; user: "take and process only icons from database only"). The same in-memory
// tree the Upload tab has (packageroot.ts): each icon's drawing at its own path, its finished files and their record in
// the export folder beside it. So the tab's rows, previews, AI texts and saves need not know where a drawing comes from,
// and no folder is read or written. Nothing here throws: a helper that is down is a reason.
import type { DirHandleLike } from "../lib/fs";
import { iconSvgs, listIcons, listPackages, type LibraryIconSummary } from "../lib/library/client";
import { compareNames } from "../lib/scan";
import { fingerprintTime } from "../lib/createdtime";
import { fnv1a32 } from "../lib/pairing";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import { assetOfLibrary } from "../svgBuilder/librarysource";
import { loadBridgeConfig } from "../upload/configstore";
import type { UploadDiscovery, UploadRowSource } from "../upload/discovery";
import { addSourceFile } from "./packageroot";
import { packageRootOf } from "./packagestore";

/** Drawings in one request (about 4 KB each). */
const AT_ONCE = 200;

/** One drawing by its icon's id; those asked for while a request is on its way go together in the next one. null = not there. */
export function drawingReader(ask: (ids: string[]) => Promise<Record<string, string>>): (id: string) => Promise<string | null> {
  const waiting = new Map<string, { got: Promise<string | null>; give: (svg: string | null) => void }>();
  let busy = false;
  const work = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    while (waiting.size > 0) {
      const now = [...waiting].slice(0, AT_ONCE);
      for (const [id] of now) waiting.delete(id);
      const svgs = await ask(now.map(([id]) => id)).catch((): Record<string, string> => ({}));
      for (const [id, one] of now) one.give(svgs[id] ?? null);
    }
    busy = false;
  };
  return (id) => {
    const asked = waiting.get(id);
    if (asked !== undefined) return asked.got;
    let give: (svg: string | null) => void = () => undefined;
    const got = new Promise<string | null>((resolve) => { give = resolve; });
    waiting.set(id, { got, give });
    void work();
    return got;
  };
}

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

const wordsOf = ({ title, description }: LibraryIconSummary): Pick<UploadRowSource, "words"> => (title ? { words: { title, description } } : {});

/** What a folder scan would have said about this icon. */
function rowOf(icon: LibraryIconSummary): UploadRowSource {
  const asset: BuilderIconAsset = assetOfLibrary(icon);
  return {
    id: asset.id, base: asset.base, suffix: asset.suffix, dirPath: dirOf(asset.metaPath === "" ? asset.svgPath : asset.metaPath),
    version: asset.version, svgPath: asset.svgPath, svgName: asset.svgName, fingerprint: asset.fingerprint,
    aiPath: asset.aiPath ?? "", metaPath: asset.metaPath, approvedValid: 1, database: true, groupId: asset.groupId ?? 0, ...(asset.group === undefined ? {} : { group: asset.group }),
    createdAt: fingerprintTime(asset.fingerprint), // the drawing's file time: the database keeps no version runs
    ...wordsOf(icon),
  };
}

/** `stamp` changes when finished files do: the rows show their state. */
function discoveryOf(rows: UploadRowSource[], stamp: string): UploadDiscovery {
  const n = rows.length;
  return {
    rows: rows.sort((a, b) => compareNames(a.svgPath, b.svgPath) || compareNames(a.id, b.id)), excluded: [], corruptFiles: [], unreadable: [],
    audit: { files: n, svgFiles: n, sidecars: n, pairs: n, rows: n, excluded: 0, unreadable: 0 }, database: { stamp },
  };
}

const found = new WeakMap<DirHandleLike, UploadDiscovery>();
/** The rows of a tree made here; null = a real folder, which has to be scanned. */
export const iconsIn = (root: DirHandleLike): UploadDiscovery | null => found.get(root) ?? null;

/** What a listed icon's "size:time" says about its file. */
export const sizeOf = (fingerprint: string): { size: number; mtime: number } => {
  const [size, mtime] = fingerprint.split(":").map(Number);
  return { size: size > 0 ? size : 1, mtime: mtime > 0 ? mtime : 0 };
};

/** These icons' drawings alone, each at its own path, and their rows by id: for making finished files again (upload/filesupdate.ts). */
export async function openIconsRoot(ids: readonly string[]): Promise<{ ok: true; root: DirHandleLike; rows: Map<string, UploadRowSource> } | { ok: false; reason: string }> {
  const base = loadBridgeConfig().url, icons = await listIcons(base, ids);
  if (!icons.ok) return { ok: false, reason: icons.reason };
  const root = packageRootOf([], base), rows = icons.value.icons.map(rowOf);
  addDrawings(root, rows, base);
  return { ok: true, root, rows: new Map(rows.map((row) => [row.id, row])) };
}

/** The text an icon itself came with; null = none, a sheet, or no answer. */
export async function wordsOfIcon(id: string): Promise<UploadRowSource["words"] | null> {
  const got = await listIcons(loadBridgeConfig().url, [id]);
  return got.ok && got.value.icons.length === 1 ? wordsOf(got.value.icons[0]).words ?? null : null;
}

function addDrawings(root: DirHandleLike, rows: readonly UploadRowSource[], base: string): void {
  const drawing = drawingReader(async (ids) => { const got = await iconSvgs(ids, base); return got.ok ? got.value.svgs : {}; });
  for (const row of rows) addSourceFile(root, row.svgPath, sizeOf(row.fingerprint), { read: () => drawing(row.id) });
}

export async function openIconRoot(): Promise<{ ok: true; root: DirHandleLike } | { ok: false; reason: string }> {
  const base = loadBridgeConfig().url;
  const [icons, packages] = await Promise.all([listIcons(base), listPackages(base)]);
  if (!icons.ok) return { ok: false, reason: icons.reason };
  if (!packages.ok) return { ok: false, reason: packages.reason };
  const finished = packages.value.packages.filter((p) => p.kind === "icon"), root = packageRootOf(finished, base);
  const rows = icons.value.icons.map(rowOf);
  addDrawings(root, rows, base);
  found.set(root, discoveryOf(rows, fnv1a32(finished.map((p) => `${p.id} ${p.updatedAt}`).sort().join("\n")).toString(16)));
  return { ok: true, root };
}
