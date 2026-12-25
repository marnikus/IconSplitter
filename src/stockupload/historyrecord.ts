// historyrecord.ts — collect task outcomes and commit one history record per target.

import { fullStockFilePath, type StockUploadBatch, type StockUploadHistoryFile } from "../lib/stockupload/batchhistory";
import type { PlannedTransfer, StockUploadPlan } from "../lib/stockupload/plan";
import { appendStockUploadBatch } from "./batchhistorystore";

interface TargetHistoryDraft { files: StockUploadHistoryFile[]; failedCount: number }
export interface UploadRunHistoryDrafts { rootPath: string; byTarget: Map<string, TargetHistoryDraft> }

export function newUploadRunHistory(rootPath: string): UploadRunHistoryDrafts {
  return { rootPath, byTarget: new Map() };
}

export function recordUploadTaskResult(
  history: UploadRunHistoryDrafts, task: PlannedTransfer, result: { ok: true } | { ok: false; reason: string },
): void {
  const draft = history.byTarget.get(task.targetId) ?? { files: [], failedCount: 0 };
  const relPath = task.relPath ?? task.drawnFrom ?? null; // a drawn JPG is kept nowhere: the SVG it came from is its picture
  if (result.ok) draft.files.push({ itemId: task.itemId, fileName: task.fileName, format: task.format, relPath, fullPath: fullStockFilePath(history.rootPath, relPath) });
  else draft.failedCount += 1;
  history.byTarget.set(task.targetId, draft);
}

export function saveUploadRunHistory(
  plan: StockUploadPlan, history: UploadRunHistoryDrafts, run: { runId: string; cancelled: boolean }, note?: string,
): void {
  const uploadedAt = new Date().toISOString();
  const savedNote = note?.trim().slice(0, 1000) || undefined;
  for (const target of plan.targets) {
    const draft = history.byTarget.get(target.id) ?? { files: [], failedCount: 0 };
    const batch: StockUploadBatch = { id: `${run.runId}-${target.id}`, stockId: target.id, stockName: target.name,
      uploadedAt, uploadedCount: draft.files.length, failedCount: draft.failedCount, cancelled: run.cancelled,
      ...(savedNote === undefined ? {} : { note: savedNote }), rootPath: history.rootPath, files: draft.files };
    appendStockUploadBatch(batch);
  }
}
