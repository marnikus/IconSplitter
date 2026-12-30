// itemstyle.ts — what the Upload tab's TYPE and STYLES filters sort an exported
// package into. 2026-12-04 (user): "filter by the styles, as a checkbox list";
// 2026-12-08 (user): "easily filter sheets only or single only, then between
// these types also filter the style it belongs to" — so the type is its own
// filter now, and a style applies to sheets as well as to single icons.
// A package is a SHEET (an SVG builder artboard) when it lives under
// `_artboard_sheets`, or when its source SVG is in its own `export/` folder —
// that is how the builder records a sheet; a single object's source is the
// approved SVG beside its AI image. A single object's style is in its pair id
// (`<id>~<style>`; none = the line stroke), as in SVG to upload. A sheet's
// styles are those of the icons on it, read from its sheet.json by the scan
// (`ExportedItem.sheetStyles`); when that file was not found they are unknown —
// the sheet then shows under All styles only, never guessed into one. Pure.

import { anyOf, pickedOf, type Multi } from "../multifilter";
import { ALL_STYLES, styleLabel, styleOfId, BASE_STYLE } from "../svgBuilder/iconstyles";
import { SHEETS_DIR } from "../svgBuilder/sheetfolders";
import type { ExportedItem } from "./types";

/** The Sheets entry the Styles list had before the Type filter (2026-12-04 … 2026-12-08); only read from stored views now. */
export const LEGACY_SHEETS_KEY = ":sheets";

export type StockKind = "all" | "sheets" | "single";
export const STOCK_KINDS: readonly StockKind[] = ["all", "sheets", "single"];
export const STOCK_KIND_OPTIONS: ReadonlyArray<readonly [StockKind, string]> = [["all", "All types"], ["sheets", "Sheets"], ["single", "Single icons"]];

type Item = Pick<ExportedItem, "recordPath" | "record" | "sheetStyles">;

const segments = (path: string): string[] => path.split("/");

/** Is the package an SVG builder sheet? */
export function isSheetItem(item: Pick<ExportedItem, "recordPath" | "record">): boolean {
  if (segments(item.recordPath).includes(SHEETS_DIR)) return true;
  const dir = item.record.pair?.dir ?? "";
  const svgPath = item.record.source?.svgPath ?? "";
  return svgPath.startsWith(dir === "" ? "export/" : `${dir}/export/`);
}

/** The icons a sheet.json lists, without its empty cells (null: also the three cells under a big icon); null when it cannot be read. */
function iconsListed(sheetJson: string): unknown[] | null {
  let raw: unknown;
  try { raw = JSON.parse(sheetJson); } catch { return null; }
  const icons = typeof raw === "object" && raw !== null ? (raw as { icons?: unknown }).icons : null;
  return Array.isArray(icons) ? icons.filter((i: unknown) => i !== null && i !== undefined) : null;
}

function stylesIn(icons: readonly unknown[]): string[] {
  const ids = icons.map((i) => (typeof i === "object" && i !== null ? (i as { id?: unknown }).id : null)).filter((id): id is string => typeof id === "string" && id !== "");
  return [...new Set(ids.map(styleOfId))].sort((a, b) => a.localeCompare(b));
}

/** The styles of the icons a sheet.json lists, each once, by name; none when it cannot be read. */
export const sheetStylesOf = (sheetJson: string): string[] => stylesIn(iconsListed(sheetJson) ?? []);

/** What the lists sort a sheet by: its styles and how many icons it shows (the number absent when it cannot be read). */
export function sheetFactsOf(sheetJson: string): Required<Pick<ExportedItem, "sheetStyles">> & Pick<ExportedItem, "sheetIcons"> {
  const icons = iconsListed(sheetJson);
  return { sheetStyles: stylesIn(icons ?? []), ...(icons === null ? {} : { sheetIcons: icons.length }) };
}

/** How many icons the package shows: a sheet's own number, 1 for a single icon, null for a sheet of unknown number. */
export const itemIconCount = (item: Pick<ExportedItem, "recordPath" | "record" | "sheetIcons">): number | null => (isSheetItem(item) ? item.sheetIcons ?? null : 1);

/** The styles a package answers to: its single object's one style, or the styles of its sheet's icons. */
export function itemStyles(item: Item): readonly string[] {
  return isSheetItem(item) ? item.sheetStyles ?? [] : [styleOfId(item.record.pair?.id ?? "")];
}

/** Made of line icons alone, so every line in its SVG and EPS is a live stroke? A style that cannot be told is a no. */
export function isLineStroke(item: Item): boolean {
  const styles = itemStyles(item), told = isSheetItem(item) || Boolean(item.record.pair?.id);
  return told && styles.length === 1 && styles[0] === BASE_STYLE;
}

/** Type: sheets only, single icons only, or both. */
export function inStockKind(item: Item, want: Multi<StockKind> | undefined): boolean {
  return anyOf(want ?? "all", "all", (k) => isSheetItem(item) === (k === "sheets"));
}

/** Styles (one or several; "all" = every package): any of the package's styles is picked. */
export function inStockStyle(item: Item, want: Multi<string> | undefined): boolean {
  return anyOf(want ?? ALL_STYLES, ALL_STYLES, (k) => itemStyles(item).includes(k));
}

const picked = (want: Multi<string>): readonly string[] => pickedOf(want, ALL_STYLES);

/** The checkbox list: All styles, Line stroke, then each style by name — found on single icons and on sheets, plus any picked one the list lost. */
export function stockStyleOptions(items: readonly Item[], want: Multi<string>): Array<[string, string]> {
  const found = new Set(items.flatMap(itemStyles));
  for (const k of picked(want)) found.add(k);
  const named = [...found].filter((k) => k !== BASE_STYLE).sort((a, b) => a.localeCompare(b));
  return [[ALL_STYLES, "All styles"], ...[...(found.has(BASE_STYLE) ? [BASE_STYLE] : []), ...named].map((k): [string, string] => [k, styleLabel(k)])];
}
