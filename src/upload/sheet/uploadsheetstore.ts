// uploadsheetstore.ts — SVG to upload's grid (2026-12-26): whole artboards, so larger than the icons of Generate SVG,
// and framed from the start: a white artboard on a white ground has no edge.
import { createSheetStore } from "../../ui/sheet/sheetstore";
import { EXPORT_SHEET_SIZES } from "../../ui/sheet/exportsizes";

export const UPLOAD_SHEET = createSheetStore({ key: "iconSplitter.upload.sheet.v1", guides: true, sizes: EXPORT_SHEET_SIZES });
