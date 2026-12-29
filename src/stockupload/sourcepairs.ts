// sourcepairs.ts — the pair files an Upload scan finds (2026-11-06), so an
// export whose source item is no longer approved in Generate SVG is hidden and
// Remove knows which pair file to decline. Reads through the shared parallel,
// session-cached loader, so an unchanged folder costs no extra reads.

import type { DirHandleLike, FileHandleLike } from "../lib/fs";
import type { FileEntry } from "../lib/scan";
import { sourcePairKey, type SourcePair } from "../lib/stockupload/discovery";
import { loadPairFiles } from "../selection/pairstore";
import { svgCreatedAtOf } from "../lib/createdtime";
import type { SvgVersion } from "../lib/svgmodel";

/** When each version's SVG was created (version → epoch ms); a version with no known time is left out. */
function createdTimes(versions: readonly SvgVersion[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const v of versions) {
    const at = svgCreatedAtOf(v);
    if (at !== null) out[v.version] = at;
  }
  return out;
}

/** Every readable pair file of the walk, by its folder/base/suffix (first in path order wins). */
/** `handles` (2026-12-16): the walk's file handles — each pair file is read through its own, with no path walk. */
export async function sourcePairsOf(root: DirHandleLike, entries: readonly FileEntry[], handles?: ReadonlyMap<string, FileHandleLike>): Promise<Map<string, SourcePair>> {
  const out = new Map<string, SourcePair>();
  for (const [metaPath, read] of await loadPairFiles(root, entries, handles)) {
    const meta = read.meta;
    if (meta === null || read.corrupt) continue;
    const key = sourcePairKey(meta.dirPath, meta.base, meta.suffix);
    if (!out.has(key)) out.set(key, { id: meta.id, metaPath, approved: meta.review === "approved", created: createdTimes(meta.versions) });
  }
  return out;
}
