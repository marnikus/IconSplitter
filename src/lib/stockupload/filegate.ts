// filegate.ts — a stock gets ALL the files chosen for it in Stocks, or nothing of that icon (2026-12-25, user: "it
// never upload without having all parts … if something missing give error for this row … uploaded only that full only").
// 123RF had got ten artboards as an EPS alone and refused each. Like a row without metadata (metadatagate.ts) such a
// row is left out for that stock — by ⇪ Upload, the factory and Auto upload alike, they share one plan — and named in
// the confirmation; its row in the list says what is missing (stockupload/MissingFilesNote.tsx). Pure.
// A JPG counts as there when the package has an SVG: it is drawn from it for the upload, with the metadata, and kept
// nowhere (2026-12-25, user: "if EPS exists or SVG, you are able to create this JPG …, upload it, than delete it").

import { losesParts } from "../upload/damagedexports";
import type { SkippedFormat } from "./plan";
import type { ExportedItem, StockFormatFlags, StockFtpPreset, StockPresetState, UploadFormatKey } from "./types";

export const FORMAT_ORDER: readonly UploadFormatKey[] = ["raster", "svg", "eps", "zip"];
export const FILE_NAMES: Record<UploadFormatKey, string> = { raster: "JPG", svg: "SVG", eps: "EPS", zip: "ZIP" };
/** Stocks that take no PNG: one in the JPG's place is as good as none. */
const JPG_ONLY: ReadonlySet<string> = new Set(["123rf", "getty-images", "getty-web"]);

/** `drawnFrom`: the SVG a JPG is drawn from (stockupload/transferpayload.ts). */
export interface FormatFile { fileName: string; relPath: string | null; bytes: number; drawnFrom?: string }
/** What a drawn JPG is counted as before it exists: an artboard of 16 MP. */
const DRAWN_BYTES = 2_000_000;

function zipOf(item: ExportedItem): FormatFile | null {
  const { zip, raster, svg, eps } = item.files;
  if (zip !== null) return zip;
  const packed = [raster, svg, eps].filter((f) => f !== null);
  return packed.length === 0 ? null : { fileName: `${item.stem}.zip`, relPath: null, bytes: packed.reduce((sum, f) => sum + f.bytes, 0) };
}

function jpgOf({ files: { raster, svg }, stem }: ExportedItem, stock: Pick<StockFtpPreset, "template">): FormatFile | null {
  if (raster !== null && !(raster.ext === "png" && JPG_ONLY.has(stock.template))) return raster;
  return svg === null ? null : { fileName: `${stem}.jpg`, relPath: null, bytes: DRAWN_BYTES, drawnFrom: svg.relPath };
}

/** The file this stock would get in this format; null = the item has none — or only one that lost parts of the drawing
 *  (damagedexports.ts, 2026-12-26). A ZIP is packed from whatever there is. */
export function fileFor(item: ExportedItem, format: UploadFormatKey, stock: Pick<StockFtpPreset, "template">): FormatFile | null {
  if (losesParts(item.record)) return null;
  if (format === "zip") return zipOf(item);
  return format === "raster" ? jpgOf(item, stock) : item.files[format];
}

/** What the stock would miss of this item: [] = everything chosen for it is there. */
export function missingFormats(item: ExportedItem, formats: StockFormatFlags, stock: Pick<StockFtpPreset, "template">): UploadFormatKey[] {
  return FORMAT_ORDER.filter((format) => formats[format] && fileFor(item, format, stock) === null);
}

/** The formats chosen for one stock: its own, else the ones for all. */
export const formatsOf = (state: Pick<StockPresetState, "formats" | "targetOptions">, stockId: string): StockFormatFlags =>
  state.targetOptions?.[stockId]?.formats ?? state.formats;

/** "JPG", "JPG and EPS". */
export const fileNames = (formats: readonly UploadFormatKey[]): string => FORMAT_ORDER.filter((f) => formats.includes(f)).map((f) => FILE_NAMES[f]).join(" and ");

export interface IncompleteRows { stock: string; stems: string[]; lacks: UploadFormatKey[] }

/** The left-out rows of a plan, per stock. */
export function incompleteRows(skipped: readonly SkippedFormat[]): IncompleteRows[] {
  const byStock = new Map<string, { stems: Map<string, string>; lacks: Set<UploadFormatKey> }>();
  for (const s of skipped) {
    const of = byStock.get(s.targetName) ?? { stems: new Map<string, string>(), lacks: new Set<UploadFormatKey>() };
    of.stems.set(s.itemId, s.stem);
    of.lacks.add(s.format);
    byStock.set(s.targetName, of);
  }
  return [...byStock].map(([stock, of]) => ({ stock, stems: [...of.stems.values()], lacks: FORMAT_ORDER.filter((f) => of.lacks.has(f)) }));
}

/** Why a run of only such rows does not start. */
export const nothingComplete = (skipped: readonly SkippedFormat[]): string =>
  `Nothing can be sent — a stock gets all files of an icon or none: ${incompleteRows(skipped).map((r) => `${r.stock} would miss the ${fileNames(r.lacks)} of ${r.stems.length} row${r.stems.length === 1 ? "" : "s"}`).join("; ")}.`;
