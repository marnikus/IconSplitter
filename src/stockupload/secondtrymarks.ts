// secondtrymarks.ts — "↻ Second attempt" in the app (2026-12-30): after ✔ 123RF submit the icons that 123RF lists under "Upload
// unsuccessful" lose its badge and leave the uploaded files; so the next upload, factory or ⏱ Auto upload takes them again,
// and before the others. Looked up by the list, the draws and the windows.

import { useSyncExternalStore } from "react";
import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import type { StockUploadBatch } from "../lib/stockupload/batchhistory";
import { RF123_PRESET } from "../lib/stockupload/rf123";
import { cameLater, lastRun, leftoversOf, putBack, secondTries, setAside, type AsideItem, type SecondTry } from "../lib/stockupload/secondtry";
import { assignNamedBadge, badgesOf, ensureHardcodedBadges, findNamedBadge, removeBadgeFromIds, type RowBadgeState } from "../lib/upload/rowbadge";
import { getRowBadgeState, setRowBadgeState } from "../upload/rowbadgestore";
import { getStockUploadBatches, replaceStockUploadBatches, subscribeStockUploadBatches } from "./batchhistorystore";
import { markSitesRejected, recordSiteUploadStatus } from "./historystore";
import { getStockPresetState } from "./presetstore";

/** `queued`: 123RF still works on so many of the marked ones; `missing`: names that were not uploaded from here. */
export interface SecondTryResult { marked: number; back: number; missing: string[]; queued: number }

/** 123RF and copies of it in Stocks. */
const rf123Ids = (): ReadonlySet<string> => new Set([RF123_PRESET.id, ...getStockPresetState().presets.filter((p) => p.template === RF123_PRESET.template).map((p) => p.id)]);

function withoutBadge(state: RowBadgeState, { itemId, stockId, stockName }: AsideItem): RowBadgeState {
  const badge = findNamedBadge(state, stockName, stockId);
  return badge === null ? state : removeBadgeFromIds(state, [itemId], badge.id);
}

/** The badges and the saved status of each stock follow the history. */
function tellRows(aside: readonly AsideItem[], back: readonly SecondTry[], batches: readonly StockUploadBatch[]): void {
  let badges = aside.reduce(withoutBadge, ensureHardcodedBadges(getRowBadgeState()));
  for (const t of aside) markSitesRejected([t.itemId], t.stockId, t.why);
  for (const { itemId, stockId, stockName } of back) {
    badges = assignNamedBadge(badges, itemId, stockName, stockId);
    const run = batches[lastRun(batches, (b) => b.stockId === stockId && b.files.some((f) => f.itemId === itemId))];
    recordSiteUploadStatus(itemId, stockId, { status: "uploaded", formats: run.files.filter((f) => f.itemId === itemId).map((f) => f.format), uploadedAt: run.uploadedAt, error: null });
  }
  setRowBadgeState(badges);
}

/** After a real submit run; null when it had nothing to mark or to take back. A test run marks nothing: it waits for no slow file. */
export function applySecondTry(end: AdobeEnd): SecondTryResult | null {
  if (end.trial) return null;
  const ids = rf123Ids(), was = getStockUploadBatches(), older = end.leftover ?? [], { named, untold } = leftoversOf(was, ids, older);
  const now = end.stuck.filter((file) => file.unsuccessful !== undefined), bad = [...now.map((file) => ({ ...file, why: file.reason })), ...older.filter((file) => untold.includes(file))];
  const before = secondTries(was).filter((t) => ids.has(t.stockId));
  const aside = setAside(was, ids, bad, new Date().toISOString());
  const back = end.ok ? cameLater(end, before, new Set(leftoversOf(was, ids, bad.slice(0, now.length)).named), new Set(named)) : [];
  if (bad.length === 0 && back.length === 0) return null;
  const batches = putBack(aside.batches, back);
  replaceStockUploadBatches(batches);
  tellRows(aside.items, back, batches);
  return { marked: aside.items.length, back: back.length, missing: aside.missing, queued: bad.filter((file) => file.unsuccessful === "queue").length };
}

/** For the window at the end of the run; null = nothing to say. */
export function secondTryWords(got: SecondTryResult | null, name: string): string | null {
  if (got === null) return null;
  const { marked, back, missing, queued } = got, by = (n: number, one: string, more: string) => (n === 1 ? one : more);
  const told: Array<[boolean, string]> = [
    [marked > 0, `↻ ${by(marked, "1 icon is", `${marked} icons are`)} marked for a second attempt: ${by(marked, "it is", "they are")} not counted as uploaded to ${name}, and the next upload takes ${by(marked, "it", "them")} again.`],
    [marked > 0 && queued > 0, `${name} may still finish ${by(queued, "it", "them")} by itself: press ✔ ${name} submit once more before the next upload, so that nothing is there twice.`],
    [back > 0, `${by(back, "1 icon", `${back} icons`)} marked before came after all: uploaded again, with ${by(back, "its", "their")} badge.`],
    [missing.length > 0, `Not uploaded from here, so not marked: ${missing.join(", ")}.`],
  ];
  return told.filter(([isSo]) => isSo).map(([, words]) => words).join(" ") || null;
}

function byItem(tries: readonly SecondTry[]): Map<string, SecondTry[]> {
  const items = new Map<string, SecondTry[]>();
  for (const t of tries) items.set(t.itemId, [...(items.get(t.itemId) ?? []), t]);
  return items;
}

let known: { batches: readonly StockUploadBatch[]; items: Map<string, SecondTry[]> } | null = null;

/** Item → the stocks it waits for; worked out once per change of the history, whoever asks. */
export function secondTryItems(): Map<string, SecondTry[]> {
  const batches = getStockUploadBatches();
  if (known?.batches !== batches) known = { batches, items: byItem(secondTries(batches)) };
  return known.items;
}

/** What an image still waits for: a stock's badge put back on by hand ends it, the user knows better. */
export function openTry(tries: readonly SecondTry[] | undefined, badges: RowBadgeState): SecondTry | null {
  return tries?.find((t) => { const badge = findNamedBadge(badges, t.stockName, t.stockId); return badge === null || !badgesOf(badges, t.itemId).includes(badge.id); }) ?? null;
}

export const secondTryOf = (itemId: string, badges: RowBadgeState): SecondTry | null => openTry(secondTryItems().get(itemId), badges);

/** One item's marks: a row is drawn again only when the history changed. */
export const useSecondTry = (itemId: string, badges: RowBadgeState): SecondTry | null =>
  openTry(useSyncExternalStore(subscribeStockUploadBatches, () => secondTryItems().get(itemId)), badges);

/** The icons the next upload to these stocks takes first. Only once each: a file the stock always refuses must not stand before the others for ever. */
export const firstFor = (...stockIds: string[]): ReadonlySet<string> =>
  new Set([...secondTryItems().values()].flat().filter((t) => t.times === 1 && stockIds.includes(t.stockId)).map((t) => t.itemId));
