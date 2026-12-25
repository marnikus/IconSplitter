// sheetpicture.ts — an artboard's picture, promised but not stored (2026-12-25, docs/current/sor/library-save-to-db.md;
// user: "PNG is not saving and generation on fly from DB file if required"). An artboard's own record says "no JPG": the
// builder writes a PNG beside it. The database keeps neither, so its record says instead how big the picture is, and the
// Upload tab draws it from the SVG when a stock site wants one (packagejpeg.ts) — a JPG, the kind every stock takes.
import { jpegTargetSize } from "../lib/exportformats";
import type { ExportRecord } from "../lib/upload/export";

const sideOf = (svg: string, name: "width" | "height"): number => Number(new RegExp(`<svg\\b[^>]*?\\s${name}=["'](\\d+(?:\\.\\d+)?)`).exec(svg)?.[1] ?? 0);

/** Its own size, else its viewBox: an exported icon carries no size (stock review, 2026-10-08). */
function sizeOf(svg: string): { w: number; h: number } {
  const own = { w: sideOf(svg, "width"), h: sideOf(svg, "height") };
  if (own.w > 0 && own.h > 0) return own;
  const box = /<svg\b[^>]*?\sviewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
  return { w: Math.floor(Number(box?.[1] ?? 0)), h: Math.floor(Number(box?.[2] ?? 0)) };
}

export function withDrawnPicture(record: ExportRecord, svg: string, stem: string): ExportRecord {
  const { w, h } = sizeOf(svg);
  if (record.outputs.jpg !== null || w <= 0 || h <= 0) return record;
  const { width, height } = jpegTargetSize(w, h, record.settings.effective);
  return { ...record, jpeg: { ...record.jpeg, width, height, megapixels: Number((width * height / 1_000_000).toFixed(2)) }, outputs: { ...record.outputs, jpg: { path: `${stem}.jpg`, bytes: 0, hash: "" } } };
}
