// svgfiles.ts — the SVG files a discovery walk found (2026-11-30, out of
// discovery.ts): versioned names grouped by stem, and the files no pair file
// owns — reported as "no pair file", never listed. An SVG a pair file RECORDS
// (a style's `…_05.svg`) belongs to that pair, whatever its name.

import type { PairMeta } from "../lib/pairmeta";
import { pairId } from "../lib/pairing";
import { parseAiName } from "../lib/naming";
import { compareNames, type FileEntry } from "../lib/scan";
import type { UploadExclusion } from "./discovery";

export interface LoadedSidecar { meta: PairMeta; path: string; corrupt: boolean }

export interface SvgFile {
  name: string;
  relPath: string;
  dirPath: string;
  stem: string;
  version: number;
  size: number;
  mtime: number;
  error: string | null;
}

/** Versioned SVG files (`fog_AI.svg` = v1, `fog_AI_v2.svg` = v2). */
export function svgFilesOf(entries: readonly FileEntry[]): SvgFile[] {
  return entries.flatMap((e) => {
    const parsed = parseSvgFileName(e.name);
    return parsed === null ? [] : [{ ...parsed, name: e.name, relPath: e.relPath, dirPath: e.dirPath, size: e.size, mtime: e.mtime, error: e.error }];
  });
}

function parseSvgFileName(name: string): { stem: string; version: number } | null {
  if (!name.toLowerCase().endsWith(".svg")) return null;
  const versioned = /^(.*)_v(\d+)\.svg$/i.exec(name);
  if (versioned !== null) return { stem: versioned[1], version: Number(versioned[2]) };
  return { stem: name.slice(0, -".svg".length), version: 1 };
}

/** `${dirPath}/${stem}` → version → file (canonical walk order is kept). */
export function groupByStem(svgs: readonly SvgFile[]): Map<string, Map<number, SvgFile>> {
  const out = new Map<string, Map<number, SvgFile>>();
  for (const svg of svgs) {
    const key = `${svg.dirPath}/${svg.stem}`;
    const group = out.get(key) ?? new Map<number, SvgFile>();
    group.set(svg.version, svg);
    out.set(key, group);
  }
  return out;
}

/** The `${dir}/${stem}` key a sidecar path names (corrupt or not — the file exists). */
function sidecarStemKey(path: string): string {
  const at = path.lastIndexOf("/");
  const dir = at < 0 ? "" : path.slice(0, at);
  const file = path.slice(at + 1);
  return `${dir}/${file.slice(0, -".svg.json".length)}`;
}

/** Stem keys with a pair file, plus every SVG path a pair file records. */
function coveredBy(loaded: readonly LoadedSidecar[]): Set<string> {
  const out = new Set(loaded.map((l) => sidecarStemKey(l.path)));
  for (const l of loaded) if (!l.corrupt) for (const v of l.meta.versions) if (v.svgPath !== "") out.add(v.svgPath);
  return out;
}

const isRecorded = (group: Map<number, SvgFile>, covered: Set<string>): boolean => [...group.values()].every((f) => covered.has(f.relPath));

/** SVG files whose AI stem has no pair file: unapproved, reported not listed. */
export function collectOrphanSvgs(byStem: Map<string, Map<number, SvgFile>>, loaded: readonly LoadedSidecar[], excluded: UploadExclusion[]): void {
  const covered = coveredBy(loaded);
  for (const [key, group] of [...byStem.entries()].sort((a, b) => compareNames(a[0], b[0]))) {
    if (covered.has(key) || isRecorded(group, covered)) continue;
    const stem = key.split("/").pop() ?? key;
    const parsed = parseAiName(`${stem}.png`);
    if (parsed === null) continue; // not an AI-named SVG: not a pair, just a file
    const anyFile = [...group.values()][0];
    excluded.push({
      id: pairId(anyFile.dirPath, parsed.base, parsed.suffix),
      relPath: anyFile.relPath,
      kind: "no-sidecar",
      reason: "no pair file — the approval lives in the pair's .svg.json",
    });
  }
}

export function countOrphans(byStem: Map<string, Map<number, SvgFile>>, loaded: readonly LoadedSidecar[]): number {
  const covered = coveredBy(loaded);
  let count = 0;
  for (const [key, group] of byStem) {
    if (covered.has(key) || isRecorded(group, covered)) continue;
    const stem = key.split("/").pop() ?? key;
    if (parseAiName(`${stem}.png`) !== null) count++;
  }
  return count;
}
