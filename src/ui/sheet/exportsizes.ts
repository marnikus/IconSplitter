// exportsizes.ts — how large a whole artboard is shown on a sheet: the same in SVG to upload and in Upload.
import { ZOOM_MAX } from "../../lib/zoom";
import type { SheetSizes } from "./sheetstore";

export const EXPORT_SHEET_SIZES: SheetSizes = { quick: [96, 128, 192, 256, 384, 512], min: 48, max: ZOOM_MAX, start: 256 };
