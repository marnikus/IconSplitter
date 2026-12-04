// stockupload_style_filter.test.ts — the Upload tab's STYLES filter (2026-12-04,
// user: "in Upload also add filtering by the styles, as a checkbox list to
// combine: sheets, single objects in different styles; styles are added
// automatically"). One checkbox list: Sheets (SVG builder sheet packages) and
// every style the single-object packages have (Line stroke = the base, then
// each `~style` by name), found from the list itself. Several picked = all of them.
import { describe, expect, it } from "vitest";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { isSheetItem, SHEETS_KEY, stockStyleOptions } from "../src/lib/stockupload/itemstyle";
import { parseStockListView } from "../src/stockupload/listview";
import { ALL_STOCK_FILTER, filterAndSortItems, type StockListFilter } from "../src/stockupload/rowlist";

/** A package as the scan finds it: its record's pair id carries the style; a sheet's source SVG is in its own export folder. */
function item(id: string, pairId: string, dir: string, svgPath: string): ExportedItem {
  return {
    id, stem: id, exportDir: `${dir}/export`, recordPath: `${dir}/export/export.json`, files: {}, missingRecorded: [],
    record: { pair: { id: pairId, base: id, suffix: "", dir }, source: { svgPath, approval: "approved" }, metadata: null },
  } as unknown as ExportedItem;
}

const LINE = item("apple", "food/apple", "food", "food/apple_AI.svg");
const WIGGLE = item("pear", "food/pear~colored_wiggle", "food/_colored_wiggle", "food/_colored_wiggle/pear_AI.svg");
const FLAT = item("plum", "food/plum~flat_color", "food/_flat_color", "food/_flat_color/plum_AI.svg");
const SHEET = item("gifts", "ab-7", "Picked/_artboard_sheets/2026-11/2026-11-22/t1/artboard_02_gifts", "Picked/_artboard_sheets/2026-11/2026-11-22/t1/artboard_02_gifts/export/gifts.svg");
/** A sheet package whose folder was opened on its own (no _artboard_sheets above it): its source SVG is in its own export folder. */
const SHEET_ALONE = item("solo", "ab-9", "artboard_05_solo", "artboard_05_solo/export/solo.svg");

const shown = (style: StockListFilter["style"], items = [LINE, WIGGLE, FLAT, SHEET, SHEET_ALONE]) =>
  filterAndSortItems({ items, filter: { ...ALL_STOCK_FILTER, style }, sort: "name", rowBadges: { catalog: [], assigned: {} } as never, checked: [] }).map((i) => i.id);

describe("Upload STYLES filter", () => {
  it("tells a sheet package from a single object's", () => {
    expect([LINE, WIGGLE, SHEET, SHEET_ALONE].map(isSheetItem)).toEqual([false, false, true, true]);
  });

  it("offers All styles, Sheets, then Line stroke and each style found — from the list itself", () => {
    expect(stockStyleOptions([FLAT, SHEET, LINE, WIGGLE], "all")).toEqual([
      ["all", "All styles"], [SHEETS_KEY, "Sheets"], ["base", "Line stroke"], ["colored_wiggle", "Colored wiggle"], ["flat_color", "Flat color"],
    ]);
    expect(stockStyleOptions([LINE], "all")).toEqual([["all", "All styles"], ["base", "Line stroke"]]); // no sheets: no Sheets option
    expect(stockStyleOptions([LINE], ["gone_style"]).map(([k]) => k)).toContain("gone_style"); // a picked one stays so it can be unchecked
  });

  it("one pick or several combined; all by default", () => {
    expect(shown("all")).toHaveLength(5);
    expect(shown([SHEETS_KEY])).toEqual(["gifts", "solo"]);
    expect(shown(["colored_wiggle"])).toEqual(["pear"]);
    expect(shown([SHEETS_KEY, "base", "flat_color"]).sort()).toEqual(["apple", "gifts", "plum", "solo"]);
    expect(ALL_STOCK_FILTER.style).toBe("all");
  });

  it("is remembered and validated on read", () => {
    expect(parseStockListView({ filter: { style: [SHEETS_KEY, "base"] } }).filter.style).toEqual([SHEETS_KEY, "base"]);
    expect(parseStockListView({ filter: { style: 42 } }).filter.style).toBe("all");
    expect(parseStockListView({}).filter.style).toBe("all");
  });
});
