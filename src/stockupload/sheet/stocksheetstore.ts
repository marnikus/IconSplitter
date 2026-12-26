// stocksheetstore.ts — the Upload tab's grid (2026-12-26): whole pictures, framed from the start, as in SVG to upload.
import { EXPORT_SHEET_SIZES } from "../../ui/sheet/exportsizes";
import { createSheetStore } from "../../ui/sheet/sheetstore";

export const STOCK_SHEET = createSheetStore({ key: "iconSplitter.stockUpload.sheet.v1", guides: true, sizes: EXPORT_SHEET_SIZES });
