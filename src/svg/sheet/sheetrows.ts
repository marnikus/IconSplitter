// sheetrows.ts — which rows the small preview shows (2026-12-24, user: "only final preselected, in any status, only
// declined not here; not all versions"): one icon per row, the version that row shows, unless it was declined.
import { previewTargetOf } from "../rowmodel";
import type { SvgRow } from "../types";

const onSheet = (row: SvgRow): boolean => row.review !== "declined" && previewTargetOf(row) !== null;

/** The same list when nothing has to go. */
export function sheetRows(rows: SvgRow[]): SvgRow[] {
  return rows.every(onSheet) ? rows : rows.filter(onSheet);
}

/**
 * What the list has and the sheet leaves out, in words; "" when nothing. A tick set before the sheet was opened stays,
 * as with a filter of the list, and "… selected" buttons act on it: so it is said.
 */
export function hiddenWords(listed: readonly SvgRow[], checked: readonly string[]): string {
  const ticked = new Set(checked);
  const selected = listed.filter((r) => ticked.has(r.source.id) && !onSheet(r)).length;
  const declined = listed.filter((r) => r.review === "declined").length;
  const without = listed.filter((r) => r.review !== "declined" && previewTargetOf(r) === null).length;
  const parts = [declined > 0 ? `${declined} declined` : "", without > 0 ? `${without} without an SVG` : ""].filter((p) => p !== "");
  return parts.length === 0 ? "" : `not shown: ${parts.join(" · ")}${selected > 0 ? ` — ${selected} of them selected` : ""}`;
}
