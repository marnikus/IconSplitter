// exportsync.ts — an export reaches the library database by itself (2026-12-18,
// docs/current/sor/library-db-packages.md; user: "saving in DB… as it is
// approved or exported"). After SVG to upload commits a package, or the SVG
// builder exports artboards, the exported item's package — its export record,
// SVG and EPS, never its JPG — is saved to the database. The item is found by
// the Upload tab's own scan rules, run over ITS export folder only
// (lib/narrowroot), so a 1 280-package library is not walked for one export.
// Database mode only; nothing here throws, a refusal is logged with its reason.
import type { DirHandleLike } from "../lib/fs";
import { narrowRoot } from "../lib/narrowroot";
import { discoverExportedItems } from "../lib/stockupload/discovery";
import type { ExportedItem } from "../lib/stockupload/types";
import { exportDirOf } from "../lib/upload/export";
import { log } from "../log/logstore";
import { libraryMode } from "../state/librarymode";
import { importPackages, type PackageImport } from "./packagestore";

const NOTHING: PackageImport = { saved: 0, skipped: 0, failed: null };

/** Saves the committed packages of these export folders (paths from `root`). Answers what happened; never throws. */
export async function syncExportsToLibrary(root: DirHandleLike, exportDirs: readonly string[]): Promise<PackageImport> {
  if (libraryMode() !== "database") return NOTHING;
  const items: ExportedItem[] = [];
  for (const dir of new Set(exportDirs.filter((d) => d !== ""))) {
    const found = await discoverExportedItems(narrowRoot(root, dir)).catch(() => null);
    if (found !== null) items.push(...found.items);
  }
  if (items.length === 0) return NOTHING;
  try { return await importPackages(root, items); } catch (error) { return { ...NOTHING, failed: error instanceof Error ? error.message : "the export could not be read" }; }
}

/** SVG to upload: the item in `dirPath` was just exported (its package sits in that folder's export folder). */
export function followItemExport(root: DirHandleLike | null, dirPath: string): void {
  followExports(root, [exportDirOf(dirPath)]);
}

/** Fire and forget after an export: the result goes to the app's log. */
export function followExports(root: DirHandleLike | null, exportDirs: readonly string[]): void {
  if (root === null || libraryMode() !== "database" || exportDirs.length === 0) return;
  void syncExportsToLibrary(root, exportDirs).then((out) => {
    if (out.failed !== null) log({ level: "error", feature: "library", action: "export-sync-failed", detail: `The database did not get an export — ${out.failed}` });
    else if (out.saved > 0) log({ feature: "library", action: "export-sync", detail: `Database: ${out.saved} exported package(s) saved` });
  });
}
