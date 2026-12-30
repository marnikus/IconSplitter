// discovery.ts — the builder's all-folder approved asset discovery. It reuses
// the upload tab's improved parallel walk, pair cache, preferred-version gate
// and audit, but turns OFF split-scope hiding and ignores its own output folder.
import { readUsage } from "./usagestore";
import type { UsageRecord } from "../lib/svgBuilder/usage";
import { cleanName } from "../lib/upload/meta";
import { newWalkHandles, readsAtOnce, readTextAt, type DirHandleLike, type WalkHandles } from "../lib/fs";
import { cachedJson, exportFileOf, forgetExportFile } from "./scancache";
import { isRecord } from "../lib/isrecord";
import { countedLabel } from "../lib/fileload";
import { assetsFromRows } from "../lib/svgBuilder/assets";
import type { BuilderIconAsset, ExportMeta } from "../lib/svgBuilder/types";
import { exportDirOf, parseExportRecord } from "../lib/upload/export";
import type { IconIndexRecord } from "../lib/iconIndex/record";
import { readIconIndex } from "./indexer/indexstore";
import {
  discoverUploadSources, type UploadDiscovery, type UploadExclusion, type UploadRowSource,
} from "../upload/discovery";

export const BUILDER_IGNORE = ["export", "svg-builder"] as const;

export interface BuilderDiscovery {
  assets: readonly BuilderIconAsset[];
  rows: readonly UploadRowSource[];
  excluded: readonly UploadExclusion[];
  audit: UploadDiscovery["audit"];
  corruptFiles: readonly string[];
  unreadable: UploadDiscovery["unreadable"];
  /** Icons named from their `export/export.json` metadata. */
  withMetadata: number;
  /** The vector index read from each icon's `<svg>.index.json` (fresh or stale; freshness is derived). */
  index: ReadonlyMap<string, IconIndexRecord>;
  /** Saved use from each icon's `<svg>.usage.json`: exported artboards that held it (2026-11-13). */
  usage: ReadonlyMap<string, UsageRecord>;
}

const READ_BATCH = 24;
/** The walk itself: how many folders there are is not known before it ends. */
export const SCANNING_FOLDERS = "Scanning folders for approved SVGs…";

/** `progress` (RULE 28, 2026-12-15): what is being read now and how many files — the scan's busy text. */
export async function discoverBuilderAssets(root: DirHandleLike, progress?: (text: string) => void): Promise<BuilderDiscovery> {
  const counted = (label: string, total: number) => (progress === undefined ? undefined : countedLabel(label, total, progress));
  progress?.(SCANNING_FOLDERS);
  // 2026-12-01 (scan speed): the walk hands over every handle it met, so the per-icon files below are read
  // through them — no path is walked twice, a file that is not there costs nothing, unchanged ones are not re-read
  const walk = newWalkHandles();
  const found = await discoverUploadSources(root, { hideOutside: false, ignoreDirs: BUILDER_IGNORE, walk });
  const meta = await readExportMeta(root, found.rows, walk, counted("Reading icon details", found.rows.length));
  const assets = assetsFromRows(found.rows, meta);
  const both = counted("Reading icon index and usage", assets.length * 2);
  const [index, usage] = await Promise.all([readIconIndex(root, assets, walk, both), readUsage(root, assets, walk, both)]);
  return {
    assets, rows: found.rows, excluded: found.excluded, index, usage,
    audit: found.audit, corruptFiles: found.corruptFiles, unreadable: found.unreadable, withMetadata: meta.size,
  };
}

/**
 * Each pair's `<pair-folder>/export/export.json` metadata (title, description, tags),
 * used only when the record names THIS pair and has a title. A missing, corrupt or
 * foreign record simply leaves the file-name fallback (never guessed).
 */
export async function readExportMeta(root: DirHandleLike, rows: readonly UploadRowSource[], walk?: WalkHandles, tick?: (n: number) => void): Promise<Map<string, ExportMeta>> {
  const out = new Map<string, ExportMeta>();
  const size = readsAtOnce(root, READ_BATCH);
  for (let i = 0; i < rows.length; i += size) {
    const batch = rows.slice(i, i + size);
    const metas = await Promise.all(batch.map((row) => (walk === undefined ? exportMetaOf(root, row) : walkedExportMeta(root, row, walk))));
    metas.forEach((m, k) => { if (m !== null) out.set(batch[k].id, m); });
    tick?.(batch.length);
  }
  return out;
}

/** The same answer through the walk's handles: no export folder = nothing to read; an unchanged record is not read again. */
async function walkedExportMeta(root: DirHandleLike, row: UploadRowSource, walk: WalkHandles): Promise<ExportMeta | null> {
  const dirPath = exportDirOf(row.dirPath);
  const dir = walk.dirs.get(dirPath);
  if (dir === undefined) return null;
  const path = `${dirPath}/export.json`;
  const handle = await exportFileOf(root, path, dir);
  if (handle === null) return null;
  const raw = await cachedJson(root, path, handle);
  if (raw === undefined) { forgetExportFile(root, path); return null; }
  try {
    const record = raw === null ? null : parseExportRecord(raw);
    return record?.pair.id === row.id ? cleanExportMeta(record.metadata) : null;
  } catch {
    return null;
  }
}

async function exportMetaOf(root: DirHandleLike, row: UploadRowSource): Promise<ExportMeta | null> {
  try {
    const text = await readTextAt(root, `${exportDirOf(row.dirPath)}/export.json`);
    const record = text === null ? null : parseExportRecord(JSON.parse(text));
    return record?.pair.id === row.id ? cleanExportMeta(record.metadata) : null;
  } catch {
    return null;
  }
}

/** The record's metadata block, validated field by field (RULE 13); no title → none. */
function cleanExportMeta(m: unknown): ExportMeta | null {
  if (!isRecord(m) || typeof m.title !== "string" || m.title.trim() === "") return null;
  const name = typeof m.name === "string" ? cleanName(m.name) : "";
  return { title: m.title, description: typeof m.description === "string" ? m.description : "",
    tags: Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === "string") : [],
    ...(name !== "" ? { name } : {}) };
}

/** 🗄 Database (`database`): its icons, no files (2026-12-30). */
export function builderAuditLine(found: BuilderDiscovery, database = false): string {
  if (database) return `${found.assets.length} approved icon(s) from the database · ${found.withMetadata} with a title and tags`;
  return `${found.assets.length} approved SVG asset(s) · ${found.audit.svgFiles} SVG file(s) · `
    + `${found.withMetadata} with export metadata · ${found.excluded.length} pair(s) not listed · ${found.corruptFiles.length} corrupt pair file(s)`;
}
