// factoryactions.ts — saving and removing an upload factory as one undo step
// each (RULE 12: one global timeline), and the apply path of those steps.
// A step holds the factory itself before and after; null = there was none.

import { isRecord } from "../lib/isrecord";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import type { WriteOutcome } from "../state/safestorage";
import { parseFactory, type UploadFactory } from "./factorymodel";
import { getStockFactories, putStockFactory, removeStockFactory } from "./factorystore";

const factoryById = (id: string): UploadFactory | null => getStockFactories().factories.find((f) => f.id === id) ?? null;

/** Null = stored; else what the user has to know. */
function storeNote(outcome: WriteOutcome): string | null {
  if (outcome === "ok") return null;
  return outcome === "quota" ? "this browser's storage is full — the change is kept only until the page is reloaded"
    : "this browser blocks its storage — the change is kept only until the page is reloaded";
}

function record(hist: HistoryActions, label: string, id: string, before: UploadFactory | null): void {
  hist.push({ type: "stockFactories", label, origin: getAppState().tab, ids: [id], before: { id, factory: before }, after: { id, factory: factoryById(id) } });
}

export function saveUploadFactory(factory: UploadFactory, hist: HistoryActions): string | null {
  const before = factoryById(factory.id);
  const name = factory.name.trim();
  const outcome = putStockFactory({ ...factory, name });
  record(hist, `Save upload factory “${name}”`, factory.id, before);
  return storeNote(outcome);
}

export function removeUploadFactory(factory: UploadFactory, hist: HistoryActions): string | null {
  const before = factoryById(factory.id);
  const outcome = removeStockFactory(factory.id);
  record(hist, `Remove upload factory “${factory.name}”`, factory.id, before);
  return storeNote(outcome);
}

/** Undo / redo of one step; false = nothing usable in it, so the cursor stays. */
export function applyFactoryEntry(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== "string") return false;
  if (value.factory === null) {
    if (factoryById(value.id) === null) return false;
    removeStockFactory(value.id);
    return true;
  }
  const [factory] = parseFactory(value.factory);
  if (factory === undefined || factory.id !== value.id) return false;
  putStockFactory(factory);
  return true;
}
