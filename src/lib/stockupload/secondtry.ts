// secondtry.ts — files a stock's own page called "Upload unsuccessful" after they had arrived there (123RF; user, 2026-12-30:
// "marks as files for second attempt to upload next time and do not include them to the uploaded files"). Pure: they are set
// aside in the record of their upload, so nothing counts them as uploaded, and are put back when the stock took them after all.
// The mark lives in the upload history: it is saved with it, and the next upload to that stock ends it.

import type { SecondTryFile, StockUploadBatch, StockUploadHistoryFile } from "./batchhistory";
import { realNameOf } from "./shufflenames";

/** One file as the stock names it, and its words. */
export interface UnsuccessfulFile { name: string; why: string }
interface OnStock { itemId: string; stockId: string }
export interface AsideItem extends OnStock { stockName: string; why: string }
/** An icon that waits for its next upload; `times` = how often this stock called it unsuccessful in a row. */
export interface SecondTry extends AsideItem { at: string; times: number }

/** 123RF shows a name without its ending, so only a real one is cut off ("St._Valentine" has none). */
const nameKey = (name: string): string => realNameOf(name.trim()).replace(/\.(eps|ai|svg|jpe?g|png|zip)$/i, "").toLowerCase();

/** The history is oldest first, so the last run is looked for from its end; -1 = there is none. */
export function lastRun(batches: readonly StockUploadBatch[], isIt: (batch: StockUploadBatch) => boolean): number {
  let at = batches.length - 1;
  while (at >= 0 && !isIt(batches[at])) at -= 1;
  return at;
}

/** The last run that sent this name there: its place, and the icon it belongs to. */
function lastUpload(batches: readonly StockUploadBatch[], stockIds: ReadonlySet<string>, name: string): { at: number; itemId: string } | null {
  const key = nameKey(name);
  const fileIn = ({ files, secondTry = [] }: StockUploadBatch) => [...files, ...secondTry].find((f) => nameKey(f.fileName) === key);
  const at = lastRun(batches, (b) => stockIds.has(b.stockId) && fileIn(b) !== undefined);
  return at === -1 ? null : { at, itemId: fileIn(batches[at])!.itemId };
}

/** All files of the icon leave the uploaded ones: a stock gets every file of an icon, or none. Already aside: the same run comes back. */
function without(batch: StockUploadBatch, itemId: string, mark: { why: string; at: string }): StockUploadBatch {
  const gone = batch.files.filter((f) => f.itemId === itemId);
  if (gone.length === 0) return batch;
  const files = batch.files.filter((f) => f.itemId !== itemId);
  return { ...batch, files, uploadedCount: files.length, secondTry: [...(batch.secondTry ?? []), ...gone.map((f) => ({ ...f, ...mark }))] };
}

export function setAside(
  batches: readonly StockUploadBatch[], stockIds: ReadonlySet<string>, files: readonly UnsuccessfulFile[], at: string,
): { batches: readonly StockUploadBatch[]; items: AsideItem[]; missing: string[] } {
  const next = [...batches], items = new Map<string, AsideItem>(), missing: string[] = [];
  for (const { name, why } of files) {
    const hit = lastUpload(next, stockIds, name);
    if (hit === null) { missing.push(name); continue; }
    const { stockId, stockName } = next[hit.at];
    next[hit.at] = without(next[hit.at], hit.itemId, { why, at });
    items.set(`${stockId}/${hit.itemId}`, { itemId: hit.itemId, stockId, stockName, why });
  }
  return { batches: next.some((b, i) => b !== batches[i]) ? next : batches, items: [...items.values()], missing };
}

/**
 * Files of earlier uploads that the stock's list still names: `named` = their icons, `untold` = those that were never set aside. One that
 * was, and went there again since, is the first copy of a file whose second one counts: nothing is said of it.
 */
export function leftoversOf(batches: readonly StockUploadBatch[], stockIds: ReadonlySet<string>, files: readonly UnsuccessfulFile[]): { named: string[]; untold: UnsuccessfulFile[] } {
  const told = new Set(batches.filter((b) => stockIds.has(b.stockId)).flatMap((b) => (b.secondTry ?? []).map((f) => f.itemId)));
  const known = files.flatMap((file) => { const hit = lastUpload(batches, stockIds, file.name); return hit === null ? [] : [{ file, itemId: hit.itemId }]; });
  return { named: known.map((k) => k.itemId), untold: known.filter((k) => !told.has(k.itemId)).map((k) => k.file) };
}

const plain = ({ why: _why, at: _at, ...file }: SecondTryFile): StockUploadHistoryFile => file;

/** They came after all: uploaded files again, in the last run that has them aside. */
export function putBack(batches: readonly StockUploadBatch[], items: readonly OnStock[]): readonly StockUploadBatch[] {
  const next = [...batches];
  for (const { itemId, stockId } of items) {
    const at = lastRun(next, (b) => b.stockId === stockId && b.secondTry?.some((f) => f.itemId === itemId) === true);
    if (at === -1) continue;
    const { secondTry = [], ...batch } = next[at];
    const files = [...batch.files, ...secondTry.filter((f) => f.itemId === itemId).map(plain)], rest = secondTry.filter((f) => f.itemId !== itemId);
    next[at] = { ...batch, files, uploadedCount: files.length, ...(rest.length > 0 ? { secondTry: rest } : {}) };
  }
  return next;
}

/** The icons that wait for a second attempt: aside, and not sent to that stock again since (the history is oldest first). */
export function secondTries(batches: readonly StockUploadBatch[]): SecondTry[] {
  const waiting = new Map<string, SecondTry>();
  for (const { stockId, stockName, files, secondTry = [] } of batches) {
    for (const { itemId } of files) waiting.delete(`${stockId}/${itemId}`);
    for (const [itemId, { why, at }] of new Map(secondTry.map((f) => [f.itemId, f]))) {
      const key = `${stockId}/${itemId}`;
      waiting.set(key, { itemId, stockId, stockName, why, at, times: (waiting.get(key)?.times ?? 0) + 1 });
    }
  }
  return [...waiting.values()];
}

/** What a submit run counted; `due` = icons uploaded from here that it had to find, the marked ones not among them. */
export interface CountedRun { submitted: number; inNew: number | null; due?: number | null; stuck: ReadonlyArray<{ away?: boolean }> }

/**
 * Which of the marked icons (`before` the run) 123RF finished by itself. Its tab Draft shows no names, so it goes by numbers: those the
 * list does not name again (`named` among the `stuck` ones, `older` apart from them) came when exactly so many more files were there than
 * the new uploads explain. Else nobody can tell.
 */
export function cameLater({ submitted, inNew, due, stuck }: CountedRun, before: readonly SecondTry[], named: ReadonlySet<string>, older: ReadonlySet<string> = new Set()): SecondTry[] {
  if (due === null || due === undefined || inNew === null) return [];
  const back = before.filter((t) => !named.has(t.itemId) && !older.has(t.itemId));
  const newAway = stuck.filter((file) => file.away === true).length - before.filter((t) => named.has(t.itemId)).length;
  return back.length > 0 && submitted + inNew + newAway === due + back.length ? back : [];
}
