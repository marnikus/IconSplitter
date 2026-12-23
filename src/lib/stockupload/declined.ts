// declined.ts — files a stock did not accept, and the uploads they belong to
// (2026-12-23). Pure: finds the upload in the history by name, puts a mark on it,
// and counts. The mark is a part of the history record, so it is kept, and follows
// the history into the library database.

import { isRecord } from "../isrecord";
import type { StockUploadBatch, StockUploadHistoryFile } from "./batchhistory";
import { declineWords } from "./declinereasons";
import { stemKey } from "./rejectedfiles";
import { realNameOf } from "./shufflenames";

/** `id` = the stock's own number of the file; `cause` = its number of the reason, `label` its words; `at` = when it was read. */
export interface DeclinedMark { id: string; cause: number | null; label: string; at: string }
/** One file as the stock names it; `date` = when it arrived there. */
export interface DeclinedFile { id: string; name: string; date: string | null; cause: number | null; label: string }
export interface DeclinedMatch { found: number; missing: string[] }
export interface DeclineStats { uploaded: number; declined: number; reasons: Array<{ label: string; count: number }> }

const LABEL_MAX = 200;

/** A stored mark; a damaged one is no mark. */
export function parseDeclinedMark(raw: unknown): DeclinedMark | undefined {
  if (!isRecord(raw) || typeof raw.id !== "string" || raw.id.length > 40 || typeof raw.label !== "string") return undefined;
  if (raw.cause !== null && !Number.isInteger(raw.cause)) return undefined;
  if (typeof raw.at !== "string" || !Number.isFinite(Date.parse(raw.at))) return undefined;
  return { id: raw.id, cause: raw.cause as number | null, label: raw.label.slice(0, LABEL_MAX), at: raw.at };
}

interface Upload { file: StockUploadHistoryFile; time: number }
type Index = Map<string, Upload[]>;

const nameKey = (name: string): string => realNameOf(name.trim()).toLowerCase();

/** This stock's uploads by full name, and by name without its ending (`star.jpg` went up as `star.eps`). */
function indexOf(batches: readonly StockUploadBatch[], stockId: string): { full: Index; stem: Index } {
  const full: Index = new Map(), stem: Index = new Map();
  const add = (to: Index, key: string, upload: Upload) => { const list = to.get(key); if (list) list.push(upload); else to.set(key, [upload]); };
  for (const batch of batches) {
    if (batch.stockId !== stockId) continue;
    const time = Date.parse(batch.uploadedAt);
    for (const file of batch.files) {
      const key = nameKey(file.fileName);
      add(full, key, { file, time });
      add(stem, stemKey(key), { file, time });
    }
  }
  return { full, stem };
}

/** The same name may have gone up more than once: the upload nearest in time is meant; without a date, the last one. */
function nearest(uploads: readonly Upload[], date: string | null): StockUploadHistoryFile {
  const at = date === null ? Number.POSITIVE_INFINITY : Date.parse(date);
  const far = (u: Upload) => (Number.isFinite(at) ? Math.abs(u.time - at) : -u.time);
  return uploads.reduce((best, u) => (far(u) <= far(best) ? u : best)).file;
}

const sameMark = (mark: DeclinedMark | undefined, file: DeclinedFile): boolean =>
  mark !== undefined && mark.id === file.id && mark.cause === file.cause && mark.label === file.label.slice(0, LABEL_MAX);

/** Marks the uploads these files belong to. Nothing new to say: the same array comes back. */
export function markDeclined(
  batches: readonly StockUploadBatch[], stockId: string, files: readonly DeclinedFile[], at: string,
): DeclinedMatch & { batches: readonly StockUploadBatch[] } {
  const { full, stem } = indexOf(batches, stockId);
  const marks = new Map<StockUploadHistoryFile, DeclinedMark>();
  const missing: string[] = [];
  for (const file of files) {
    const uploads = full.get(nameKey(file.name)) ?? stem.get(stemKey(nameKey(file.name)));
    if (uploads === undefined) { missing.push(file.name); continue; }
    const upload = nearest(uploads, file.date);
    if (!sameMark(upload.declined, file)) marks.set(upload, { id: file.id, cause: file.cause, label: file.label.slice(0, LABEL_MAX), at });
  }
  const withMark = (file: StockUploadHistoryFile) => { const declined = marks.get(file); return declined === undefined ? file : { ...file, declined }; };
  const next = marks.size === 0 ? batches : batches.map((b) => (b.files.some((f) => marks.has(f)) ? { ...b, files: b.files.map(withMark) } : b));
  return { batches: next, found: files.length - missing.length, missing };
}

/** Uploaded and declined files of one stock in the history, the most frequent reason first. */
export function declineStats(batches: readonly StockUploadBatch[], stockId: string): DeclineStats {
  const files = batches.filter((b) => b.stockId === stockId).flatMap((b) => b.files);
  const counts = new Map<string, number>();
  for (const { declined } of files) {
    if (declined !== undefined) counts.set(declineWords(declined), (counts.get(declineWords(declined)) ?? 0) + 1);
  }
  const reasons = [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { uploaded: files.length, declined: reasons.reduce((n, r) => n + r.count, 0), reasons };
}

export interface DeclinedItem { stockId: string; stockName: string; mark: DeclinedMark }

/** Item → its mark, unless it went up to that stock again since (the history is oldest first). */
export function declinedByItem(batches: readonly StockUploadBatch[]): Map<string, DeclinedItem> {
  const byStock = new Map<string, Map<string, DeclinedItem>>();
  for (const { stockId, stockName, files } of batches) {
    const items = byStock.get(stockId) ?? new Map<string, DeclinedItem>();
    byStock.set(stockId, items);
    for (const file of files) items.delete(file.itemId);
    for (const file of files) if (file.declined !== undefined) items.set(file.itemId, { stockId, stockName, mark: file.declined });
  }
  return new Map([...byStock.values()].flatMap((items) => [...items]));
}
