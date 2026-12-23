// declinedmarks.ts — the declined marks in the app: written into the upload
// history after a check on Adobe Stock, looked up by the list and the windows.

import { useSyncExternalStore } from "react";
import { declinedByItem, markDeclined, type DeclinedFile, type DeclinedItem, type DeclinedMatch } from "../lib/stockupload/declined";
import type { StockUploadBatch } from "../lib/stockupload/batchhistory";
import { getStockUploadBatches, replaceStockUploadBatches, subscribeStockUploadBatches } from "./batchhistorystore";

export const ADOBE_STOCK_ID = "adobe-stock";

/** Marks what was read on Adobe; doing it twice changes nothing. */
export function applyDeclined(files: readonly DeclinedFile[]): DeclinedMatch {
  const { batches, found, missing } = markDeclined(getStockUploadBatches(), ADOBE_STOCK_ID, files, new Date().toISOString());
  replaceStockUploadBatches(batches);
  return { found, missing };
}

let known: { batches: readonly StockUploadBatch[]; items: Map<string, DeclinedItem> } | null = null;

/** Item → mark; worked out once per change of the history, whoever asks. */
export function declinedItems(): Map<string, DeclinedItem> {
  const batches = getStockUploadBatches();
  if (known?.batches !== batches) known = { batches, items: declinedByItem(batches) };
  return known.items;
}

/** One item's mark: a row is drawn again only when its own mark changed. */
export const useDeclined = (itemId: string): DeclinedItem | null =>
  useSyncExternalStore(subscribeStockUploadBatches, () => declinedItems().get(itemId) ?? null);
