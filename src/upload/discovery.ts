// discovery.ts — approved-SVG discovery for the "SVG to upload" tab
// (design §3.2). Owns: the recursive walk (ignoring `export` so export
// outputs never feed discovery — no export loops), the pair sidecars, split
// scope, one row per approved item with ≥1 valid generated SVG version,
// exclusions with reasons, and audit counts. The item's review lives in its
// `.svg.json` (I-78); the export source is the accepted preferred version, else newest valid.
// Pure orchestration over lib/scan + lib/pairmeta + lib/svgfile.

import { readDirTree, type DirHandleLike, type WalkHandles } from "../lib/fs";
import { compareNames, walkTree, type FileEntry } from "../lib/scan";
import { collectOrphanSvgs, countOrphans, groupByStem, svgFilesOf, type LoadedSidecar, type SvgFile } from "./svgfiles";
import { directoryNames, inSplitScope, scopeOf } from "../lib/splitscope";
import { preferredVersion, svgStem } from "../lib/svgfile";
import type { PairMeta } from "../lib/pairmeta";
import { loadPairFiles } from "../selection/pairstore";
import type { SvgVersion } from "../lib/svgmodel";
import { svgCreatedAtOf } from "../lib/createdtime";

/** The export folder is never a discovery source (no export loops). */
export const EXPORT_IGNORE = ["export"];

/** One approved item with a valid, on-disk SVG — one row per pair. */
export interface UploadRowSource {
  id: string;
  base: string;
  suffix: string;
  dirPath: string;
  /** The export source: the selected version of the approved item, else newest valid. */
  version: number;
  svgPath: string;
  svgName: string;
  /** size:mtime fingerprint of the SVG file, captured at scan time. */
  fingerprint: string;
  aiPath: string;
  metaPath: string;
  /** How many generated versions of the approved item are valid + on disk. */
  approvedValid: number;
  /** The icon comes from the library database (library/iconroot.ts), and so do its finished files. */
  database?: true;
  /** From the database: its group (lib/library/groups, 0 = Ungrouped) and the group's name when listed. No folder is said. */
  groupId?: number;
  group?: string;
  /** From the database: the text the icon itself came with. Its finished files may have lost theirs, but not the name made from it (rownames.ts). */
  words?: { title: string; description: string };
  /** When the shown SVG was created (2026-12-29, lib/createdtime `svgCreatedAtOf`; on 🗄 Database its file time); null = not known. */
  createdAt?: number | null;
}

export type UploadExclusionKind =
  | "no-approved-svg" | "no-valid-svg" | "no-sidecar" | "outside-split" | "duplicate";

/** A pair that is NOT listed, with the reason (reported, never a row). */
export interface UploadExclusion {
  id: string;
  relPath: string | null;
  kind: UploadExclusionKind;
  reason: string;
}

export interface UploadAudit {
  files: number;
  svgFiles: number;
  sidecars: number;
  pairs: number;
  rows: number;
  excluded: number;
  unreadable: number;
}

export interface UploadDiscovery {
  rows: UploadRowSource[];
  excluded: UploadExclusion[];
  audit: UploadAudit;
  /** Pair files that exist but could not be parsed, by relative path. */
  corruptFiles: string[];
  /** Files that could not be read (locked or being written). */
  unreadable: { relPath: string; reason: string }[];
  /** The rows are the library database's icons, no folder was read (library/iconroot.ts); `stamp` changes with their finished files. */
  database?: { stamp: string };
}

/** Optional scope changes for another tab; defaults preserve upload behaviour. */
export interface DiscoveryOptions {
  /** Extra ignored directory names, e.g. the builder's own output folder. */
  ignoreDirs?: readonly string[];
  /** Override the split-scope rule; `undefined` keeps the folder's own rule. */
  hideOutside?: boolean;
  /** Filled with every handle the walk met (2026-12-01): the caller's later reads need no path walk. */
  walk?: WalkHandles;
}

/** The only files discovery needs a size and time of: SVGs (their fingerprint) and pair files (their cache key). */
const NEEDS_STAT = /\.svg(\.json)?$/i;

/** Scans the root: every approved item with a valid SVG, in deterministic order. */
export async function discoverUploadSources(root: DirHandleLike, options: DiscoveryOptions = {}): Promise<UploadDiscovery> {
  const ignore = [...new Set([...EXPORT_IGNORE, ...(options.ignoreDirs ?? [])])];
  // 2026-12-01: two thirds of a library's files are PNGs nothing here measures — they are listed, not opened
  const tree = await readDirTree(root, ignore, { stat: (name) => NEEDS_STAT.test(name), ...(options.walk ? { handles: options.walk } : {}) });
  const entries = walkTree(tree, ignore);
  const rule = scopeOf(directoryNames(tree), root.name);
  const hideOutside = options.hideOutside ?? rule.hideOutside;
  const loaded = await loadSidecars(root, entries, options.walk);
  const svgs = svgFilesOf(entries);
  const byStem = groupByStem(svgs);
  const collected = collectAll(loaded, byStem, hideOutside);
  return {
    rows: sortRows(collected.rows),
    excluded: sortExclusions(collected.excluded),
    audit: auditOf(entries, svgs, { loaded, byStem, collected }),
    corruptFiles: loaded.filter((l) => l.corrupt).map((l) => l.path),
    unreadable: unreadableOf(entries),
  };
}

/** Every sidecar pair → a row or an exclusion; then the orphan SVG files. */
function collectAll(
  loaded: readonly LoadedSidecar[], byStem: Map<string, Map<number, SvgFile>>, hideOutside: boolean,
): { rows: UploadRowSource[]; excluded: UploadExclusion[] } {
  const rows: UploadRowSource[] = [];
  const excluded: UploadExclusion[] = [];
  const seen = new Set<string>();
  const ctx: PairCtx = { byStem, byPath: pathIndex(byStem), hideOutside, rows, excluded };
  for (const { meta, path, corrupt } of loaded) {
    if (corrupt) continue; // reported via corruptFiles, never guessed
    if (seen.has(meta.id)) {
      excluded.push({ id: meta.id, relPath: path, kind: "duplicate", reason: "a pair file for this pair was already read" });
      continue;
    }
    seen.add(meta.id);
    collectPair(meta, path, ctx);
  }
  collectOrphanSvgs(byStem, loaded, excluded);
  return { rows, excluded };
}

/** Every SVG file by its root-relative path. */
function pathIndex(byStem: Map<string, Map<number, SvgFile>>): Map<string, SvgFile> {
  const out = new Map<string, SvgFile>();
  for (const group of byStem.values()) for (const svg of group.values()) out.set(svg.relPath, svg);
  return out;
}

function auditOf(
  entries: readonly FileEntry[], svgs: readonly SvgFile[], ctx: { loaded: readonly LoadedSidecar[]; byStem: Map<string, Map<number, SvgFile>>; collected: { rows: UploadRowSource[]; excluded: UploadExclusion[] } },
): UploadAudit {
  return {
    files: entries.length,
    svgFiles: svgs.length,
    sidecars: ctx.loaded.length,
    pairs: ctx.loaded.length + countOrphans(ctx.byStem, ctx.loaded),
    rows: ctx.collected.rows.length,
    excluded: ctx.collected.excluded.length,
    unreadable: entries.filter((e) => e.error !== null).length,
  };
}

function unreadableOf(entries: readonly FileEntry[]): { relPath: string; reason: string }[] {
  return entries
    .filter((e) => e.error !== null)
    .map((e) => ({ relPath: e.relPath, reason: "unreadable" }))
    .sort((a, b) => compareNames(a.relPath, b.relPath));
}

/** Every `.svg.json` the walk found, read and rebased onto this root (I-49). */
/** Every pair file, through the shared parallel + session-cached loader (2026-11-06). */
async function loadSidecars(root: DirHandleLike, entries: readonly FileEntry[], walk?: WalkHandles): Promise<LoadedSidecar[]> {
  const reads = await loadPairFiles(root, entries, walk?.files);
  return [...reads].map(([path, read]) => ({ meta: read.meta as PairMeta, path, corrupt: read.corrupt || read.meta === null }));
}

/** The pair-collection context: shared maps plus the output lists. */
interface PairCtx {
  byStem: Map<string, Map<number, SvgFile>>;
  byPath: Map<string, SvgFile>;
  hideOutside: boolean;
  rows: UploadRowSource[];
  excluded: UploadExclusion[];
}

/** One sidecar pair: a row when the item is approved and has a valid on-disk SVG. */
function collectPair(meta: PairMeta, path: string, ctx: PairCtx): void {
  if (ctx.hideOutside && !inSplitScope(meta.ai.relPath)) {
    ctx.excluded.push({ id: meta.id, relPath: meta.ai.relPath, kind: "outside-split", reason: "outside the split output scope" });
    return;
  }
  const group = ctx.byStem.get(`${meta.dirPath}/${svgStem(meta.ai.name)}`);
  const fileOf = (v: SvgVersion) => recordedFile(ctx.byPath, v) ?? fileFor(group, v.version);
  const valid = approvedValid(meta).filter((v) => fileOf(v) !== null);
  if (valid.length === 0) {
    excludeUnusable(meta, ctx.excluded);
    return;
  }
  const selected = preferredVersion(approvedValid(meta), meta.preferred) ?? valid.reduce((a, b) => (b.version > a.version ? b : a));
  const file = fileOf(selected);
  if (file === null) {
    ctx.excluded.push({ id: meta.id, relPath: meta.ai.relPath, kind: "no-valid-svg", reason: `Selected SVG v${selected.version} is missing or unreadable — no other version was substituted` });
    return;
  }
  ctx.rows.push({
    id: meta.id, base: meta.base, suffix: meta.suffix, dirPath: meta.dirPath,
    version: selected.version, svgPath: file.relPath, svgName: file.name,
    fingerprint: `${file.size}:${file.mtime}`,
    aiPath: meta.ai.relPath, metaPath: path, approvedValid: valid.length, createdAt: svgCreatedAtOf(selected),
  });
}

/** No approved-and-valid SVG on disk: reported with the honest reason. */
function excludeUnusable(meta: PairMeta, excluded: UploadExclusion[]): void {
  const approved = meta.review === "approved";
  excluded.push({
    id: meta.id, relPath: meta.ai.relPath,
    kind: approved ? "no-valid-svg" : "no-approved-svg",
    reason: approved
      ? "the approved icon has no valid generated SVG on disk"
      : "the icon's SVG is not approved — approve it in Generate SVG first",
  });
}

/** Item approval gates all versions; select only generated, validation-ok artwork. */
function approvedValid(meta: PairMeta): SvgVersion[] {
  return meta.review === "approved"
    ? meta.versions.filter((v) => v.status === "generated" && v.validation.ok)
    : [];
}

/** The file the version itself records (2026-11-30): a style registered from
    existing files keeps its SVG under the variant's name (`…_05.svg`), which no
    stem guess finds. A missing or unreadable recorded file falls back to the guess. */
function recordedFile(byPath: Map<string, SvgFile>, v: SvgVersion): SvgFile | null {
  const file = v.svgPath === "" ? undefined : byPath.get(v.svgPath);
  return file === undefined || file.error !== null ? null : file;
}

function fileFor(group: Map<number, SvgFile> | undefined, version: number): SvgFile | null {
  const file = group?.get(version);
  return file === undefined || file.error !== null ? null : file;
}

function sortRows(rows: UploadRowSource[]): UploadRowSource[] {
  return [...rows].sort((a, b) => compareNames(a.svgPath, b.svgPath) || compareNames(a.id, b.id));
}

function sortExclusions(excluded: UploadExclusion[]): UploadExclusion[] {
  return [...excluded].sort((a, b) => compareNames(a.relPath ?? "", b.relPath ?? "") || compareNames(a.id, b.id));
}
