// packagejpeg.ts — the JPG a stock site gets, drawn again from a package's
// stored SVG (2026-12-18, stage 4 of docs/current/sor/library-db.md; user: "do
// not store images — if images are missing the app should re-render them from
// the stored SVG and add all metadata as the required process"). The export
// record says how the original was made — its pixel size, quality, background —
// and carries the accepted metadata, which is embedded exactly as an export
// embeds it. Nothing is written anywhere: the bytes live in memory for the
// upload and are gone with the session.
import { isRecord } from "../lib/isrecord";
import { embedXmpMetadata } from "../lib/upload/jpeg";
import type { IconMetadata } from "../lib/upload/meta";
import { rasterizeJpeg, type RasterDeps } from "../lib/upload/raster";
import { flattenColor } from "../lib/upload/settings";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The record's size, quality and background; null when it does not say how big the JPG is. */
function targetOf(record: unknown): { width: number; height: number; quality: number; background: string } | null {
  if (!isRecord(record) || !isRecord(record.jpeg)) return null;
  const width = num(record.jpeg.width), height = num(record.jpeg.height);
  if (width === null || height === null) return null;
  const settings = isRecord(record.settings) && isRecord(record.settings.effective) ? record.settings.effective : {};
  return { width, height, quality: num(record.jpeg.quality) ?? 0.92, background: flattenColor(str(settings.background)) };
}

/** The accepted metadata of the record as an export embeds it; null until it is accepted. */
function metadataOf(record: unknown): IconMetadata | null {
  const m = isRecord(record) && isRecord(record.metadata) ? record.metadata : null;
  if (m === null || m.state !== "accepted") return null;
  const tags = Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === "string") : [];
  return {
    title: str(m.title), description: str(m.description), tags,
    ...(str(m.name) === "" ? {} : { name: str(m.name) }), ...(str(m.creator) === "" ? {} : { creator: str(m.creator) }), ...(str(m.copyright) === "" ? {} : { copyright: str(m.copyright) }),
  } as IconMetadata;
}

/** The JPG bytes, or null when the record gives no size or the SVG cannot be drawn. `deps`: the canvas transports (tests). */
export async function renderPackageJpeg(svg: string, record: unknown, deps: RasterDeps = {}): Promise<Uint8Array | null> {
  const target = targetOf(record);
  if (target === null || svg === "") return null;
  const drawn = await rasterizeJpeg(svg, target, deps);
  if (!drawn.ok) return null;
  const metadata = metadataOf(record);
  return metadata === null ? drawn.jpeg : embedXmpMetadata(drawn.jpeg, metadata);
}
