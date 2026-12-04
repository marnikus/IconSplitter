// itemstyle.ts — what the Upload tab's STYLES filter sorts an exported package
// into (2026-12-04, user: "filter by the styles, as a checkbox list to combine
// sheets and single objects in different styles; styles added automatically").
// A package is a SHEET (an SVG builder artboard) when it lives under
// `_artboard_sheets`, or when its source SVG is in its own `export/` folder —
// that is how the builder records a sheet; a single object's source is the
// approved SVG beside its AI image. A single object's style is in its pair id
// (`<id>~<style>`; none = the line stroke), as in SVG to upload. Pure.

import { anyOf, type Multi } from "../multifilter";
import { ALL_STYLES, styleLabel, styleOfId, BASE_STYLE } from "../svgBuilder/iconstyles";
import { SHEETS_DIR } from "../svgBuilder/sheetfolders";
import type { ExportedItem } from "./types";

/** The Sheets option's key: a colon never appears in a style name, so it never meets a real style. */
export const SHEETS_KEY = ":sheets";

type Item = Pick<ExportedItem, "recordPath" | "record">;

const segments = (path: string): string[] => path.split("/");

/** Is the package an SVG builder sheet? */
export function isSheetItem(item: Item): boolean {
  if (segments(item.recordPath).includes(SHEETS_DIR)) return true;
  const dir = item.record.pair?.dir ?? "";
  const svgPath = item.record.source?.svgPath ?? "";
  return svgPath.startsWith(dir === "" ? "export/" : `${dir}/export/`);
}

/** The filter key a package answers to: Sheets, or its single object's style. */
export function itemStyleKey(item: Item): string {
  return isSheetItem(item) ? SHEETS_KEY : styleOfId(item.record.pair?.id ?? "");
}

/** Does the package pass the filter (one key or several; "all" = every package)? */
export function inStockStyle(item: Item, want: Multi<string> | undefined): boolean {
  return anyOf(want ?? ALL_STYLES, ALL_STYLES, (k) => itemStyleKey(item) === k);
}

const picked = (want: Multi<string>): string[] => (typeof want === "string" ? (want === ALL_STYLES ? [] : [want]) : [...want]);

/** The checkbox list: All styles, Sheets (when the list has any), Line stroke, then each style by name — plus any picked one the list lost. */
export function stockStyleOptions(items: readonly Item[], want: Multi<string>): Array<[string, string]> {
  const found = new Set(items.map(itemStyleKey));
  for (const k of picked(want)) found.add(k);
  const named = [...found].filter((k) => k !== SHEETS_KEY && k !== BASE_STYLE).sort((a, b) => a.localeCompare(b));
  const first = [SHEETS_KEY, BASE_STYLE].filter((k) => found.has(k));
  return [[ALL_STYLES, "All styles"], ...[...first, ...named].map((k): [string, string] => [k, k === SHEETS_KEY ? "Sheets" : styleLabel(k)])];
}
