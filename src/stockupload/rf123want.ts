// rf123want.ts — what a 123RF submit run is asked for, by its window and by ⏱ Auto upload: the
// files the upload history says went to 123RF lately (or to a copy of it in Stocks).

import { rf123SentOf, type Rf123Want } from "../lib/stockupload/rf123submit";
import { getStockUploadBatches } from "./batchhistorystore";
import type { StockUploadApi } from "./useStockUpload";

export function rf123WantOf({ presetState }: StockUploadApi, stopBeforeSubmit: boolean): Rf123Want {
  const stocks = new Set(presetState.presets.filter((p) => p.template === "123rf").map((p) => p.id));
  return { sent: rf123SentOf(getStockUploadBatches(), stocks, Date.now()), stopBeforeSubmit };
}
