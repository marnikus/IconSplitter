// svgsheetstore.ts — Generate SVG's small preview (2026-12-24): icons at the size they will be used in.
import { createSheetStore } from "../../ui/sheet/sheetstore";

export const SVG_SHEET_KEY = "iconSplitter.svg.sheet.v1";
export const SVG_SHEET = createSheetStore({
  key: SVG_SHEET_KEY, guides: false,
  sizes: { quick: [16, 24, 32, 48, 64, 96, 128], min: 8, max: 256, start: 48 },
});
