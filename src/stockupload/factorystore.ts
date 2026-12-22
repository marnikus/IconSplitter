// factorystore.ts — the saved upload factories in this browser (2026-12-22,
// docs/current/sor/stock-upload-factory.md). One entry for all stocks. Every
// change starts from what is STORED, not from this page's memory: another open
// tab of the app may have saved a factory since. The library database keeps the
// same text, on Folders too (library/docsync.ts), through `adopt` and `merge`.

import { readKey, removeKey, writeKeyChecked, type WriteOutcome } from "../state/safestorage";
import { EMPTY_FACTORIES, mergeFactories, parseFactories, withFactory, withoutFactory, type FactoryState, type UploadFactory } from "./factorymodel";

export const STOCK_FACTORIES_KEY = "iconSplitter.stockUpload.factories.v1";

let current: FactoryState = parseFactories(readKey(STOCK_FACTORIES_KEY));
/** The last write did not reach the storage: this page's memory then holds more than it. */
let onlyInMemory = false;
const listeners = new Set<() => void>();

function fresh(): FactoryState {
  const stored = readKey(STOCK_FACTORIES_KEY);
  if (stored === null) return current;
  return onlyInMemory ? mergeFactories(parseFactories(stored), current) : parseFactories(stored);
}

function persist(next: FactoryState): WriteOutcome {
  current = next;
  const outcome = writeKeyChecked(STOCK_FACTORIES_KEY, JSON.stringify(next));
  onlyInMemory = outcome !== "ok";
  for (const listener of [...listeners]) listener();
  return outcome;
}

/** Now — but always after `than`: a save or removal is later than what it replaces, also within one millisecond. */
function after(than: string | undefined): string {
  const last = Date.parse(than ?? "");
  return new Date(Number.isFinite(last) ? Math.max(Date.now(), last + 1) : Date.now()).toISOString();
}

export const getStockFactories = (): FactoryState => current;

export function loadStockFactories(): FactoryState {
  current = fresh();
  return current;
}

export function putStockFactory(factory: UploadFactory): WriteOutcome {
  const state = fresh();
  const known = state.factories.find((f) => f.id === factory.id)?.updatedAt ?? state.removed[factory.id];
  return persist(withFactory(state, { ...factory, updatedAt: after(known) }));
}

export function removeStockFactory(id: string): WriteOutcome {
  const state = fresh();
  return persist(withoutFactory(state, id, after(state.factories.find((f) => f.id === id)?.updatedAt)));
}

/** The database's copy instead of this one (nothing was changed here since the last exchange). */
export function adoptStockFactories(text: string): void {
  persist(parseFactories(text));
}

/** The database's copy joined with this one: of each factory the later edit; a removal stays a removal. */
export function mergeStockFactories(text: string): void {
  persist(mergeFactories(fresh(), parseFactories(text)));
}

export function subscribeStockFactories(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** For tests; `stored` false forgets only this page's memory, as a reload does. */
export function resetStockFactories(stored = true): void {
  current = EMPTY_FACTORIES;
  onlyInMemory = false;
  if (stored) removeKey(STOCK_FACTORIES_KEY);
  for (const listener of [...listeners]) listener();
}
