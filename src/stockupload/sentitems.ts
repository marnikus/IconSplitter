// sentitems.ts — did an item ever reach a stock (2027-01-01)? Its files' name is then known there: to the stock's page, and to
// the submit robots, which look for it. Asked before a name is changed by itself (lib/upload/textname.ts).
import type { StockUploadBatch } from "../lib/stockupload/batchhistory";
import { getStockUploadBatches } from "./batchhistorystore";
import { getStockHistory } from "./historystore";

let last: { batches: readonly StockUploadBatch[]; ids: ReadonlySet<string> } | null = null;

/** A batch lists only the files that arrived. */
function inBatches(): ReadonlySet<string> {
  const batches = getStockUploadBatches();
  if (last?.batches !== batches) last = { batches, ids: new Set(batches.flatMap((b) => b.files.map((f) => f.itemId))) };
  return last.ids;
}

export const wasSent = (id: string): boolean => Object.values(getStockHistory()[id] ?? {}).some((site) => site.status !== "failed") || inBatches().has(id);
