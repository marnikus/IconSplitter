// discovery.ts — strict exported-only discovery for the "Upload" tab.
// Rule: ONLY directories named "export" are inspected, and ONLY files that are
// both recorded as exported outputs in that folder's `export.json` AND present
// inside that `export` folder on disk are included.
// 2026-11-06: an export is also hidden when its source item's pair file is
// found under the folder and is no longer approved in Generate SVG (Remove in
// SVG to upload / Upload declines it there). The pair-file reader is injected
// (`sourcePairs`) — this module stays pure.

import { newWalkHandles, readDirTree, readsAtOnce, readTextAt, type DirHandleLike, type FileHandleLike, type WalkHandles } from "../fs";
import { mapLimited } from "../limiter";
import { extOfFile, safeRecordedFileName } from "./recordfiles";
import { compareNames, walkTree, type FileEntry } from "../scan";
import { parseExportRecord, stemOf, type ExportRecord } from "../upload/export";
import type { ExportedFileRef, ExportedFiles, ExportedItem } from "./types";
import { isSheetItem, sheetFactsOf } from "./itemstyle";
import { breather } from "../yield";

export interface StockDiscoveryAudit {
  exportFolders: number;
  items: number;
  uncommittedRecords: number;
  unrecordedFiles: number;
  missingRecordedFiles: number;
  duplicateIds: number;
  /** Exports hidden because their source item is no longer approved. */
  declinedSources: number;
}

/** A pair file found by the walk: id, path, approved; `created` (2026-12-29): version → when its SVG was created (lib/createdtime). */
export interface SourcePair { id: string; metaPath: string; approved: boolean; created?: Readonly<Record<number, number>> }

/** Reads the walk's pair files; keyed by `sourcePairKey`. */
export type SourcePairLookup = (root: DirHandleLike, entries: readonly FileEntry[], handles?: ReadonlyMap<string, FileHandleLike>) => Promise<Map<string, SourcePair>>;

export interface StockDiscoveryOptions {
  sourcePairs?: SourcePairLookup;
}

/** One key for a pair, from its folder (relative to the scanned root), base and suffix. */
export function sourcePairKey(dir: string, base: string, suffix: string): string {
  return `${dir}
${base}
${suffix}`;
}

/** The folder holding the pair an export folder belongs to; null = above the scanned root. */
export function pairDirOf(exportDir: string): string | null {
  if (exportDir === "") return null;
  const at = exportDir.lastIndexOf("/");
  return at < 0 ? "" : exportDir.slice(0, at);
}

export interface StockDiscovery {
  items: ExportedItem[];
  corruptRecords: string[];
  unreadable: string[];
  audit: StockDiscoveryAudit;
}

interface ExportFolderBucket {
  exportDir: string;
  entries: Map<string, FileEntry>;
}

function isExportDir(dirPath: string, rootName: string): boolean {
  if (dirPath === "") return rootName.toLowerCase() === "export";
  const last = dirPath.slice(dirPath.lastIndexOf("/") + 1);
  return last.toLowerCase() === "export";
}

function groupExportDirs(entries: readonly FileEntry[], rootName: string): ExportFolderBucket[] {
  const map = new Map<string, Map<string, FileEntry>>();
  for (const entry of entries) {
    if (!isExportDir(entry.dirPath, rootName)) continue;
    const bucket = map.get(entry.dirPath) ?? new Map<string, FileEntry>();
    bucket.set(entry.name, entry);
    map.set(entry.dirPath, bucket);
  }
  return [...map.entries()]
    .sort((a, b) => compareNames(a[0], b[0]))
    .map(([exportDir, mapEntries]) => ({ exportDir, entries: mapEntries }));
}

function resolveSlot(
  bucket: ExportFolderBucket,
  rawOut: unknown,
  claimed: Set<string>,
  missing: string[],
): ExportedFileRef | null {
  const fileName = safeRecordedFileName(rawOut);
  if (fileName === null) return null;
  claimed.add(fileName);
  const ext = extOfFile(fileName);
  const entry = bucket.entries.get(fileName);
  if (!entry || entry.error !== null || entry.size <= 0 || ext === null) {
    missing.push(fileName);
    return null;
  }
  return { relPath: entry.relPath, fileName: entry.name, bytes: entry.size, mtime: entry.mtime, ext };
}

function resolveOutputs(bucket: ExportFolderBucket, record: ExportRecord): {
  files: ExportedFiles;
  claimed: Set<string>;
  missing: string[];
} {
  const outs = record.outputs as unknown as Record<string, unknown>;
  const claimed = new Set<string>(["export.json"]);
  const missing: string[] = [];
  const jpg = resolveSlot(bucket, outs.jpg, claimed, missing);
  const png = jpg === null ? resolveSlot(bucket, outs.png, claimed, missing) : null;
  const svg = resolveSlot(bucket, outs.svg, claimed, missing);
  const eps = resolveSlot(bucket, outs.eps, claimed, missing);
  const zip = resolveSlot(bucket, outs.zip, claimed, missing);
  return { files: { raster: jpg ?? png, svg, eps, zip }, claimed, missing };
}

function countUnrecorded(bucket: ExportFolderBucket, claimed: ReadonlySet<string>): number {
  let count = 0;
  for (const name of bucket.entries.keys()) {
    if (!claimed.has(name) && !name.endsWith(".tmp")) count += 1;
  }
  return count;
}

function hasAnyFile(files: ExportedFiles): boolean {
  return files.raster !== null || files.svg !== null || files.eps !== null || files.zip !== null;
}

function workNameFromRecord(record: ExportRecord): string {
  if (typeof record.workName === "string" && record.workName !== "") return record.workName;
  if (record.pair.base !== "") return stemOf(record.pair.base);
  const srcName = record.source.svgPath.slice(record.source.svgPath.lastIndexOf("/") + 1);
  return stemOf(srcName);
}

function stemFromItem(record: ExportRecord, files: ExportedFiles): string {
  const first = files.raster ?? files.svg ?? files.eps ?? files.zip;
  if (first !== null) return first.fileName.replace(/\.[^.]+$/, "");
  if (typeof record.uploadName === "string" && record.uploadName !== "") return record.uploadName;
  return workNameFromRecord(record);
}

function isCommittedExport(record: ExportRecord): boolean {
  return record.timestamps.committedAt !== null;
}

type FolderRecord = { kind: "ok"; record: ExportRecord; recordPath: string } | { kind: "corrupt" | "unreadable"; path: string } | { kind: "none" };

/** A file's text through the walk's own handle (no path walk); a file the walk never met is not there. */
async function walkedText(root: DirHandleLike, path: string, walk: WalkHandles): Promise<string | null> {
  const handle = walk.files.get(path);
  if (handle === undefined) return null;
  try { return await (await handle.getFile()).text(); } catch { return readTextAt(root, path).catch(() => null); }
}

async function readFolderRecord(root: DirHandleLike, bucket: ExportFolderBucket, walk: WalkHandles): Promise<FolderRecord> {
  const jsonEntry = bucket.entries.get("export.json");
  if (!jsonEntry) return { kind: "none" };
  if (jsonEntry.error !== null) return { kind: "unreadable", path: jsonEntry.relPath };
  const text = await walkedText(root, jsonEntry.relPath, walk);
  if (text === null) return { kind: "unreadable", path: jsonEntry.relPath };
  try {
    const parsed = parseExportRecord(JSON.parse(text));
    return parsed === null
      ? { kind: "corrupt", path: jsonEntry.relPath }
      : { kind: "ok", record: parsed, recordPath: jsonEntry.relPath };
  } catch {
    return { kind: "corrupt", path: jsonEntry.relPath };
  }
}

/** How many packages' files are read at once (the walk's own bound). */
const RECORD_READS = 24;

/**
 * Only what this scan lists is asked for its size and date (2026-12-16, first-scan speed): the files inside an
 * `export` folder and the pair files. Every other file — the working images, the SVGs, the index files — is only named.
 */
function needsStat(name: string, path: string, rootName: string): boolean {
  if (name.toLowerCase().endsWith(".svg.json")) return true;
  const at = path.lastIndexOf("/");
  return isExportDir(at < 0 ? "" : path.slice(0, at), rootName);
}

/** One export folder's record and, for a sheet package, its styles and number of icons — read ahead, many folders at once. */
interface Prepared { loaded: FolderRecord; sheet: ReturnType<typeof sheetFactsOf> | null }

async function prepareBucket(root: DirHandleLike, bucket: ExportFolderBucket, walk: WalkHandles): Promise<Prepared> {
  const loaded = await readFolderRecord(root, bucket, walk);
  return { loaded, sheet: loaded.kind === "ok" ? await sheetFactsAt(root, bucket, loaded, walk) : null };
}

export async function discoverExportedItems(root: DirHandleLike, opts: StockDiscoveryOptions = {}): Promise<StockDiscovery> {
  const walk = newWalkHandles();
  const tree = await readDirTree(root, [], { stat: (name, path) => needsStat(name, path, root.name), handles: walk });
  const entries = walkTree(tree, []);
  const buckets = groupExportDirs(entries, root.name);
  // the pair files and every folder's record are read side by side, a bounded number at once — then listed in path order.
  // Records that are in memory (the database's packages) are read without waiting: the page must still get its turns
  const breathe = breather();
  const [pairs, prepared] = await Promise.all([
    opts.sourcePairs ? opts.sourcePairs(root, entries, walk.files) : null,
    mapLimited(buckets, readsAtOnce(root, RECORD_READS), async (bucket) => { await breathe(); return prepareBucket(root, bucket, walk); }),
  ]);
  const items: ExportedItem[] = [];
  const corruptRecords: string[] = [];
  const unreadable: string[] = [];
  const seenIds = new Set<string>();
  const audit: StockDiscoveryAudit = {
    exportFolders: buckets.length, items: 0, uncommittedRecords: 0,
    unrecordedFiles: 0, missingRecordedFiles: 0, duplicateIds: 0, declinedSources: 0,
  };

  const state: CollectState = { items, corruptRecords, unreadable, seenIds, audit, pairs };
  buckets.forEach((bucket, k) => collectBucket(bucket, prepared[k], state));
  items.sort((a, b) => compareNames(a.recordPath, b.recordPath) || compareNames(a.id, b.id));
  audit.items = items.length;
  return { items, corruptRecords, unreadable, audit };
}

interface CollectState {
  items: ExportedItem[];
  corruptRecords: string[];
  unreadable: string[];
  seenIds: Set<string>;
  audit: StockDiscoveryAudit;
  /** null = the scan did not look for source pairs. */
  pairs: Map<string, SourcePair> | null;
}

/** The export's source pair, when the scan looked and found it. */
function sourceOf(st: CollectState, bucket: ExportFolderBucket, record: ExportRecord): SourcePair | null {
  const dir = pairDirOf(bucket.exportDir);
  if (st.pairs === null || dir === null) return null;
  return st.pairs.get(sourcePairKey(dir, record.pair.base, record.pair.suffix)) ?? null;
}

/** A folder whose export.json could not be used: counted or named, never guessed. */
function noteUnusable(bucket: ExportFolderBucket, loaded: { kind: "corrupt" | "unreadable"; path: string } | { kind: "none" }, st: CollectState): void {
  if (loaded.kind === "none") st.audit.unrecordedFiles += countUnrecorded(bucket, new Set());
  else if (loaded.kind === "unreadable") st.unreadable.push(loaded.path);
  else st.corruptRecords.push(loaded.path);
}

/** Why a readable record is not listed (counted in the audit), or false when it may be. */
function skipRecord(st: CollectState, record: ExportRecord, source: SourcePair | null): boolean {
  if (!isCommittedExport(record)) { st.audit.uncommittedRecords += 1; return true; }
  if (st.seenIds.has(record.pair.id)) { st.audit.duplicateIds += 1; return true; }
  if (source !== null && !source.approved) { st.audit.declinedSources += 1; return true; }
  return false;
}

function collectBucket(bucket: ExportFolderBucket, { loaded, sheet }: Prepared, st: CollectState): void {
  if (loaded.kind !== "ok") { noteUnusable(bucket, loaded, st); return; }
  const source = sourceOf(st, bucket, loaded.record);
  if (skipRecord(st, loaded.record, source)) return;

  const resolved = resolveOutputs(bucket, loaded.record);
  st.audit.unrecordedFiles += countUnrecorded(bucket, resolved.claimed);
  st.audit.missingRecordedFiles += resolved.missing.length;
  if (!hasAnyFile(resolved.files)) return;

  st.seenIds.add(loaded.record.pair.id);
  st.items.push({
    id: loaded.record.pair.id,
    stem: stemFromItem(loaded.record, resolved.files),
    workName: workNameFromRecord(loaded.record),
    exportDir: bucket.exportDir,
    recordPath: loaded.recordPath,
    record: loaded.record,
    files: resolved.files,
    missingRecorded: resolved.missing,
    ...(st.pairs === null ? {} : { source: source === null ? null : { id: source.id, metaPath: source.metaPath } }),
    ...createdOf(source, loaded.record),
    ...sheet,
  });
}

/** When the package's source SVG version was created, from its pair file (2026-12-29); nothing when it is not known. */
function createdOf(source: SourcePair | null, record: ExportRecord): Pick<ExportedItem, "createdAt"> {
  const at = source?.created?.[record.source.version];
  return at === undefined ? {} : { createdAt: at };
}

/**
 * A sheet package's icon styles and number of icons (2026-12-08, the Styles filter covers sheets too): read from the sheet.json in the
 * folder above its export folder. Null for a single icon's package — no file is read for those — and for a sheet
 * whose sheet.json is not there (its styles stay unknown, never guessed).
 */
async function sheetFactsAt(root: DirHandleLike, bucket: ExportFolderBucket, loaded: { record: ExportRecord; recordPath: string }, walk: WalkHandles): Promise<Prepared["sheet"]> {
  if (!isSheetItem(loaded)) return null;
  const dir = pairDirOf(bucket.exportDir);
  const text = dir === null ? null : await walkedText(root, dir === "" ? "sheet.json" : `${dir}/sheet.json`, walk);
  return text === null ? null : sheetFactsOf(text);
}
