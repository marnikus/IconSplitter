// creativepriceactions.ts — adding, moving and removing a price row of Creative Market as one undo step each
// (RULE 12: one global timeline), and the apply path of those steps. A step holds all rows before and after.

import { isRecord } from "../lib/isrecord";
import { inOrder, nextPriceRow, priceRowsOf, type PriceRow } from "../lib/stockupload/creativeprices";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { loadCreativeSettings, saveCreativeSettings } from "./creativesettings";

/** Null = a page without a timeline (a test). */
type Hist = HistoryActions | null;

function change(hist: Hist, label: string, rows: readonly PriceRow[]): void {
  const settings = loadCreativeSettings(), before = settings.priceRows, after = inOrder(rows);
  saveCreativeSettings({ ...settings, priceRows: after });
  hist?.push({ type: "creativePrices", label, origin: getAppState().tab, ids: [], before: { rows: before }, after: { rows: after } });
}

export function addPriceRow(hist: Hist): void {
  const settings = loadCreativeSettings(), row = nextPriceRow(settings);
  if (row !== null) change(hist, `Add a price from ${row.from} icons`, [...settings.priceRows, row]);
}

export const removePriceRow = (hist: Hist, from: number): void => change(hist, `Remove the price from ${from} icons`, loadCreativeSettings().priceRows.filter((row) => row.from !== from));

/** Another number for a row; one that another row has is not taken. */
export function movePriceRow(hist: Hist, from: number, to: number): void {
  const rows = loadCreativeSettings().priceRows;
  if (from === to || rows.some((row) => row.from === to)) return;
  change(hist, `Price from ${to} icons, not ${from}`, rows.map((row) => (row.from === from ? { ...row, from: to } : row)));
}

/** Undo / redo of one step; false = nothing usable in it, so the cursor stays. */
export function applyCreativePrices(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value.rows)) return false;
  const rows = priceRowsOf(value.rows);
  if (rows.length !== value.rows.length) return false;
  saveCreativeSettings({ ...loadCreativeSettings(), priceRows: rows });
  return true;
}
