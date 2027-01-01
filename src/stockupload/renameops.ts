// renameops.ts — per-item and bulk upload file renaming on the "Upload"
// (stockUpload) tab. Renames exported files in `export/` atomically, updates
// `export.json` (`workName` + `uploadName` + `outputs.*.path`), syncs
// `uploadnamestore`, rescans while preserving `item.id` and `workName`, and
// publishes live ProcessProgressBar + per-item feedback.

import { useCallback, useRef } from "react";
import type { ExportedItem } from "../lib/stockupload/types";
import { itemWorkName } from "../lib/stockupload/namegate";
import { nameAfterText, type Words } from "../lib/upload/textname";
import { buildUploadName, sanitizeUploadName } from "../lib/upload/uploadname";
import { renameExportPackage, type RenameExportResult } from "../upload/renameexport";
import { announceItemRename, singleRenameMessage } from "../upload/renamefeedback";
import { withDirCache, type DirHandleLike } from "../lib/fs";
import { runRenameBatch } from "../upload/renamebatch";
import { announceBatchRename, type RenameItemOutcome } from "../upload/renameprogress";
import { wordsOfIcon } from "../library/iconroot";
import { libraryMode } from "../state/librarymode";
import { setUploadName, setUploadNamesBatch } from "../upload/uploadnamestore";
import { namesGiven } from "./giveback";
import { wasSent } from "./sentitems";

/** A batch collects the names and stores them ONCE at its end (upload/renamebatch.ts). */
interface StockBatch { root: DirHandleLike; names: Array<{ id: string; uploadName: string | null; workName: string }> }
import type { StockModelAction, StockRefs, StockUploadModel } from "./model";

export interface StockRenameOps {
  renameItem: (id: string, nextUploadName: string | null) => void;
  renameSelected: () => void;
}

interface RenameDeps {
  model: StockUploadModel;
  items: ExportedItem[];
  checked: string[];
  r: StockRefs;
  dispatch: (a: StockModelAction) => void;
  say: (msg: string, err?: boolean) => void;
  runScan: (audible?: boolean) => void;
}

export { itemWorkName }; // its one home is lib/stockupload/namegate.ts (the upload gate reads it too)

function desiredStem(rawName: string | null): string | null {
  return rawName === null ? null : (sanitizeUploadName(rawName) || null);
}

function classifyStockOutcome(diskRenamed: boolean, unchanged: boolean): RenameItemOutcome {
  if (diskRenamed) return { kind: "disk" };
  return unchanged ? { kind: "unchanged" } : { kind: "pending" };
}

function isSameStockStem(diskRenamed: boolean, alreadyNamed: boolean | undefined, prev: string, next: string): boolean {
  return !diskRenamed && (alreadyNamed === true || prev === next);
}

function finalizeStockRename(
  d: RenameDeps,
  item: ExportedItem,
  res: Extract<RenameExportResult, { ok: true }>,
  opts: { workName: string; desired: string | null; batch: StockBatch | null },
): RenameItemOutcome {
  const unchanged = isSameStockStem(res.diskRenamed, res.alreadyNamed, item.stem, res.uploadName);
  const finalCustom = opts.desired === null || res.uploadName === opts.workName ? null : res.uploadName;
  if (opts.batch !== null) opts.batch.names.push({ id: item.id, uploadName: finalCustom, workName: opts.workName });
  else {
    const stored = setUploadName(item.id, finalCustom, opts.workName);
    void namesGiven([item], [{ id: item.id, uploadName: stored }], d.say);
    if (res.diskRenamed) { d.r.scan.scanKey.current = null; d.runScan(false); }
    const msg = singleRenameMessage({ stored, workName: opts.workName, target: res.uploadName, diskRenamed: res.diskRenamed, unchanged });
    announceItemRename(item.id, msg, d.say);
  }
  return classifyStockOutcome(res.diskRenamed, unchanged);
}

async function renameOneItem(
  d: RenameDeps,
  item: ExportedItem,
  rawName: string | null,
  batch: StockBatch | null = null,
): Promise<RenameItemOutcome> {
  const silent = batch !== null;
  const root = batch?.root ?? d.r.root.current;
  if (!root) {
    if (!silent) announceItemRename(item.id, "Choose a workspace folder first", d.say, true);
    return { kind: "failed", reason: "no workspace folder selected" };
  }
  const workName = itemWorkName(item);
  const desired = desiredStem(rawName);
  const res = await renameExportPackage({ root, exportDir: item.exportDir, workName, nextUploadName: desired });
  if (!res.ok) {
    if (!silent) announceItemRename(item.id, `Could not rename ${item.stem} — ${res.reason}`, d.say, true);
    return { kind: "failed", reason: res.reason };
  }
  return finalizeStockRename(d, item, res, { workName, desired, batch });
}

/** The text it had until now: the files', else the one its icon came with. */
async function textHad(item: ExportedItem): Promise<Words[]> {
  const words = item.record.metadata ?? (libraryMode() === "database" ? await wordsOfIcon(item.id) : null);
  return words == null ? [] : [words];
}

/** The files take the name of the text just embedded — unless the user typed theirs, or a stock has them (lib/upload/textname.ts, 2027-01-01). */
export async function renameAfterText(d: RenameDeps, item: ExportedItem, text: Words): Promise<void> {
  if (d.model.uploading) return;
  const given = item.stem === itemWorkName(item) ? null : item.stem;
  const name = nameAfterText({ given, before: given === null ? [] : await textHad(item), text, sent: wasSent(item.id) });
  if (name !== null && name !== given) await renameOneItem(d, item, name);
}

function generatedNameOf(d: RenameDeps, item: ExportedItem): string {
  const meta = d.model.drafts[item.id]?.metadata ?? item.record.metadata;
  return meta ? buildUploadName({ title: meta.title, description: meta.description }) : "";
}

async function renameCheckedItems(d: RenameDeps): Promise<void> {
  if (d.model.uploading) return d.say("Wait for the active upload to finish before renaming files", true);
  const want = new Set(d.checked);
  const selected = d.items.filter((i) => want.has(i.id));
  if (selected.length === 0) return d.say("Select items to rename first", true);
  const picked = d.r.root.current;
  if (!picked) return d.say("Choose a workspace folder first", true);
  const batch: StockBatch = { root: withDirCache(picked), names: [] }; // folders resolve once per batch
  const summary = await runRenameBatch({
    source: "stockUpload", items: selected, label: (item) => item.stem,
    rename: async (item) => {
      const gen = generatedNameOf(d, item);
      return gen === "" ? { kind: "skipped" } : renameOneItem(d, item, gen, batch);
    },
    flush: () => { setUploadNamesBatch(batch.names); void namesGiven(selected, batch.names, d.say); },
  });
  if (summary.changed > 0) {
    d.r.scan.scanKey.current = null;
    d.runScan(false);
  }
  announceBatchRename("stockUpload", summary, d.say);
}

export function useStockRenameOps(deps: RenameDeps): StockRenameOps {
  const latest = useRef(deps);
  latest.current = deps;
  const renameItem = useCallback((id: string, nextUploadName: string | null) => {
    const d = latest.current;
    if (d.model.uploading) return d.say("Wait for the active upload to finish before renaming files", true);
    const item = d.items.find((i) => i.id === id);
    if (item) void renameOneItem(d, item, nextUploadName);
  }, []);
  const renameSelected = useCallback(() => {
    void renameCheckedItems(latest.current);
  }, []);
  return { renameItem, renameSelected };
}
