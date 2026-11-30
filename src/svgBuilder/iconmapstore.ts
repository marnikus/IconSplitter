// iconmapstore.ts — writes `icon-map.json` in the scanned root after each scan
// (2026-11-13). App-owned index data like `<svg>.index.json`: only rewritten
// when its content changed, never touching any icon file.
import { boundRootPathInfo } from "../lib/knownroots";
import { readTextAt, writeFileOverwrite, type DirHandleLike } from "../lib/fs";
import { isCombinedRoot, memberHolding, membersOf } from "../lib/combinedroot";
import { OUTPUT_DIR } from "../lib/batchlayout";
import { joinPath } from "../lib/rootpath";
import { ICON_MAP_FILE, iconMapOf, iconMapPath, iconMapText } from "../lib/svgBuilder/iconmap";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";

/** What the folder bar says about the map. */
export interface IconMapState {
  /** The file's full path when the root's path is known, else its name. */
  path: string;
  count: number;
  error: string | null;
}

/**
 * Combined folders (lib/combinedroot.ts, 2026-11-30): each member folder gets its OWN icon-map.json, listing only the
 * icons it holds with its own full path — every map stays true when its folder is opened alone.
 */
export async function refreshIconMap(root: DirHandleLike, assets: readonly BuilderIconAsset[]): Promise<IconMapState> {
  if (!isCombinedRoot(root)) return refreshOne(root, assets);
  const members = membersOf(root);
  const home = await homesOf(root, assets);
  const states = await Promise.all(members.map((m) => refreshOne(m, assets.filter((_, k) => home[k] === m))));
  const count = states.reduce((n, s) => n + s.count, 0);
  return { path: `${ICON_MAP_FILE} inside each combined folder's ${OUTPUT_DIR}`, count, error: states.find((s) => s.error !== null)?.error ?? null };
}

const PROBES = 24;

/** The member folder holding each asset's SVG (null when none does), a few at a time. */
async function homesOf(root: DirHandleLike, assets: readonly BuilderIconAsset[]): Promise<(DirHandleLike | null)[]> {
  const out: (DirHandleLike | null)[] = [];
  for (let i = 0; i < assets.length; i += PROBES) {
    out.push(...await Promise.all(assets.slice(i, i + PROBES).map((a) => memberHolding(root, a.svgPath))));
  }
  return out;
}

/** Shown when the opened folder has no `_split_output`: no map is written anywhere else (user rule, 2026-11-30). */
export const NO_MAP_HERE = `not written — ${ICON_MAP_FILE} lives only inside a ${OUTPUT_DIR} folder`;

const under = (path: string): string => path.slice(OUTPUT_DIR.length + 1);
const isUnder = (path: string): boolean => path.startsWith(`${OUTPUT_DIR}/`);

/** An asset as `_split_output` sees it: its paths relative to that folder. */
function inOutput(a: BuilderIconAsset): BuilderIconAsset {
  return { ...a, svgPath: under(a.svgPath), metaPath: isUnder(a.metaPath) ? under(a.metaPath) : a.metaPath,
    ...(typeof a.aiPath === "string" && isUnder(a.aiPath) ? { aiPath: under(a.aiPath) } : {}) };
}

/**
 * The ONE place a folder's map goes (2026-11-30): the folder itself when it is `_split_output`, else the
 * `_split_output` inside it (only the icons under it, their paths relative to it) — and nowhere when there is none.
 */
async function refreshOne(root: DirHandleLike, assets: readonly BuilderIconAsset[]): Promise<IconMapState> {
  const rootPath = boundRootPathInfo(root).path;
  if (root.name === OUTPUT_DIR) return writeMap(root, assets, rootPath);
  const out = await root.getDirectoryHandle(OUTPUT_DIR).catch(() => null);
  if (out === null) return { path: NO_MAP_HERE, count: 0, error: null };
  return writeMap(out, assets.filter((a) => isUnder(a.svgPath)).map(inOutput), rootPath === "" ? "" : joinPath(rootPath, [OUTPUT_DIR]));
}

async function writeMap(root: DirHandleLike, assets: readonly BuilderIconAsset[], rootPath: string): Promise<IconMapState> {
  const map = iconMapOf(assets, rootPath);
  const text = iconMapText(map);
  const path = iconMapPath(rootPath);
  try {
    const before = await readTextAt(root, ICON_MAP_FILE).catch(() => null);
    if (before !== text) await writeFileOverwrite(root, ICON_MAP_FILE, new Blob([text], { type: "application/json" }));
    return { path, count: map.count, error: null };
  } catch (err) {
    return { path, count: map.count, error: `icon-map.json could not be written (${(err as Error).message})` };
  }
}
