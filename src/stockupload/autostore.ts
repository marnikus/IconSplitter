// autostore.ts — the settings of ⏱ Auto upload and how far it is, one record per
// stock, kept in this browser: a reload goes on with the same clock. Every open window
// of the app shows the same state; only one of them does the work (useAutoUpload.ts).

import { readKey, removeKey, writeKey } from "../state/safestorage";
import { AUTO_STOCKS, isOn, parseAuto, type AutoDoc, type AutoState, type AutoStockId } from "./automodel";

/** Adobe's is the record of 2026-12-23, when it was the only stock. */
export const AUTO_UPLOAD_KEYS: Record<AutoStockId, string> = {
  "adobe-stock": "iconSplitter.stockUpload.autoUpload.v1",
  shutterstock: "iconSplitter.stockUpload.autoUpload.shutterstock.v1",
  "123rf": "iconSplitter.stockUpload.autoUpload.123rf.v1",
  "creative-market": "iconSplitter.stockUpload.autoUpload.creativeMarket.v1",
};

const stored = (stock: AutoStockId): AutoDoc => parseAuto(stock, readKey(AUTO_UPLOAD_KEYS[stock]));

let current: readonly AutoDoc[] = AUTO_STOCKS.map(stored);
const listeners = new Set<() => void>();

function show(docs: readonly AutoDoc[]): void {
  current = docs;
  for (const listener of [...listeners]) listener();
}

/** All stocks, in their order; the same array until something changes. */
export const autoDocs = (): readonly AutoDoc[] => current;
export const getAuto = (stock: AutoStockId): AutoDoc => current.find((doc) => doc.stock === stock)!;
export const autoUploadIsOn = (): boolean => current.some(isOn);

export function setAuto(next: AutoDoc): void {
  const { stock, settings, state } = next;
  writeKey(AUTO_UPLOAD_KEYS[stock], JSON.stringify({ v: 1, settings, state }));
  show(current.map((doc) => (doc.stock === stock ? next : doc)));
}

export const setAutoState = (stock: AutoStockId, state: AutoState): void => setAuto({ ...getAuto(stock), state });

/** Another window of the app changed one of them. */
function onStorage(e: StorageEvent): void {
  const stock = AUTO_STOCKS.find((s) => AUTO_UPLOAD_KEYS[s] === e.key);
  if (stock !== undefined) show(current.map((doc) => (doc.stock === stock ? stored(stock) : doc)));
}

export function subscribeAuto(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** For tests; `forget` false forgets only this page's memory, as a reload does. */
export function resetAuto(forget = true): void {
  if (forget) for (const stock of AUTO_STOCKS) removeKey(AUTO_UPLOAD_KEYS[stock]);
  show(AUTO_STOCKS.map(stored));
}
