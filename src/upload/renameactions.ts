// renameactions.ts — per-row and bulk upload file renaming for the "SVG to upload"
// tab. Keeps each pair's ID and working name (`workName`) unchanged; persists
// `uploadName` locally before export, atomically renames existing `export/`
// files + updates `export.json` when already exported, and publishes live
// ProcessProgressBar + per-row feedback.

import { useCallback, useRef } from "react";
import { withDirCache, type DirHandleLike } from "../lib/fs";
import { exportDirOf, stemOf, type ExportRecord } from "../lib/upload/export";
import { buildUploadName, effectiveExportStem, sanitizeUploadName } from "../lib/upload/uploadname";
import { isPackageRoot } from "../library/packageroot";
import type { Slice, UploadCtx } from "./actions";
import { renameExportPackage, type RenameExportResult } from "./renameexport";
import { announceItemRename, singleRenameMessage } from "./renamefeedback";
import { runRenameBatch } from "./renamebatch";
import { announceBatchRename, type RenameItemOutcome } from "./renameprogress";
import type { UploadRow } from "./types";
import { getUploadName, setUploadName, setUploadNamesBatch } from "./uploadnamestore";

/** A batch collects what the tab must remember and applies it ONCE at its end (renamebatch.ts) — not per item. */
interface RowBatch {
  root: DirHandleLike | null;
  names: Array<{ id: string; uploadName: string | null; workName: string }>;
  records: Map<string, ExportRecord>;
}

/** Where exported files can be renamed. The database's are not files: they get the new name when they are saved again. */
function exportRootOf(c: UploadCtx): DirHandleLike | null {
  const root = c.refs.root.current as DirHandleLike | null;
  return isPackageRoot(root) ? null : root;
}

function patchRowRecord(c: UploadCtx, id: string, record: ExportRecord): void {
  c.refs.scanKey.current = null;
  c.dispatch({
    type: "rows-fn",
    fn: (rows: UploadRow[]) => rows.map((r) => (r.source.id !== id ? r : { ...r, record })),
  });
}

function desiredRowStem(rawName: string | null): string | null {
  return rawName === null ? null : (sanitizeUploadName(rawName) || null);
}

async function renameRowOnDisk(root: DirHandleLike | null, dirPath: string, workName: string, desired: string | null): Promise<RenameExportResult> {
  if (root === null) {
    return { ok: true, diskRenamed: false, uploadName: effectiveExportStem(workName, desired), record: null };
  }
  return renameExportPackage({ root, exportDir: exportDirOf(dirPath), workName, nextUploadName: desired });
}

function classifyRowOutcome(diskRenamed: boolean, unchanged: boolean): RenameItemOutcome {
  if (diskRenamed) return { kind: "disk" };
  return unchanged ? { kind: "unchanged" } : { kind: "pending" };
}

function isAlreadySameName(diskRenamed: boolean, alreadyNamed: boolean | undefined, prev: string, next: string): boolean {
  return !diskRenamed && (alreadyNamed === true || prev === next);
}

function finalizeRowRename(
  c: UploadCtx,
  row: UploadRow,
  res: Extract<RenameExportResult, { ok: true }>,
  opts: { workName: string; prevEffective: string; desired: string | null; batch: RowBatch | null },
): RenameItemOutcome {
  const unchanged = isAlreadySameName(res.diskRenamed, res.alreadyNamed, opts.prevEffective, res.uploadName);
  const finalCustom = opts.desired === null || res.uploadName === opts.workName ? null : res.uploadName;
  if (opts.batch !== null) {
    opts.batch.names.push({ id: row.source.id, uploadName: finalCustom, workName: opts.workName });
    if (res.diskRenamed && res.record !== null) opts.batch.records.set(row.source.id, res.record);
  } else {
    const stored = setUploadName(row.source.id, finalCustom, opts.workName);
    if (res.diskRenamed && res.record !== null) patchRowRecord(c, row.source.id, res.record);
    const msg = singleRenameMessage({ stored, workName: opts.workName, target: res.uploadName, diskRenamed: res.diskRenamed, unchanged });
    announceItemRename(row.source.id, msg, c.say);
  }
  return classifyRowOutcome(res.diskRenamed, unchanged);
}

async function applyOneRowRename(c: UploadCtx, row: UploadRow, rawName: string | null, batch: RowBatch | null = null): Promise<RenameItemOutcome> {
  const workName = stemOf(row.source.svgName);
  const prevEffective = effectiveExportStem(workName, getUploadName(row.source.id) ?? row.record?.uploadName ?? null);
  const desired = desiredRowStem(rawName);
  const root = batch === null ? exportRootOf(c) : batch.root;
  const res = await renameRowOnDisk(root, row.source.dirPath, workName, desired);
  if (!res.ok) {
    if (batch === null) announceItemRename(row.source.id, `Could not rename exported files — ${res.reason}`, c.say, true);
    return { kind: "failed", reason: res.reason };
  }
  return finalizeRowRename(c, row, res, { workName, prevEffective, desired, batch });
}

/** The batch's end: every name stored in ONE write, every changed record put on its row in ONE table update. */
function flushRowBatch(c: UploadCtx, batch: RowBatch): void {
  setUploadNamesBatch(batch.names);
  if (batch.records.size === 0) return;
  c.refs.scanKey.current = null;
  c.dispatch({ type: "rows-fn", fn: (rows: UploadRow[]) => rows.map((r) => { const record = batch.records.get(r.source.id); return record === undefined ? r : { ...r, record }; }) });
}

async function renameBatch(c: UploadCtx, ids: readonly string[]): Promise<void> {
  const want = new Set(ids);
  const selected = c.rows.filter((r) => want.has(r.source.id));
  if (selected.length === 0) return c.say("Check the icons to rename first", true);
  const picked = exportRootOf(c);
  const batch: RowBatch = { root: picked === null ? null : withDirCache(picked), names: [], records: new Map() }; // folders resolve once per batch
  const summary = await runRenameBatch({
    source: "upload", items: selected, label: (row) => row.source.svgName,
    rename: async (row) => {
      const m = row.meta.metadata ?? row.record?.metadata ?? null;
      const gen = m ? buildUploadName({ title: m.title, description: m.description }) : "";
      return gen === "" ? { kind: "skipped" } : applyOneRowRename(c, row, gen, batch);
    },
    flush: () => flushRowBatch(c, batch),
  });
  announceBatchRename("upload", summary, c.say);
}

export function useRenameActions(ctx: UploadCtx): Slice<"setRowUploadName" | "renameSelectedForUpload"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const setRowUploadName = useCallback((id: string, next: string | null) => {
    const c = latest.current;
    const row = c.rows.find((r) => r.source.id === id);
    if (row) void applyOneRowRename(c, row, next);
  }, []);
  const renameSelectedForUpload = useCallback((ids: string[]) => {
    void renameBatch(latest.current, ids);
  }, []);
  return { setRowUploadName, renameSelectedForUpload };
}
