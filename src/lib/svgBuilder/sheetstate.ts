// sheetstate.ts — what an artboard's files (SVG + EPS) are made from, as one short key (2026-12-25,
// docs/current/sor/library-save-to-db.md). An export and 🗄 Save to DB write it into the record; an artboard whose key is
// another one now has changed since: its look (its template's too), its icons, its words, its file name or how the files
// are made. The name is the WANTED one: a deep export folder may hold only the beginning of it (stemfit.ts). Pure.
import type { ExportFormatOptions } from "../exportformats";
import { isRecord } from "../isrecord";
import { artboardConfig, type FinalArtboard } from "./artboards";
import { captionOf } from "./assets";
import { assetIndexOf } from "./compose";
import { isEmptySlot } from "./slots";
import { sigOf } from "./sheetsync";
import type { SheetTemplate } from "./templates";
import type { BuilderIconAsset, SheetMetadata } from "./types";

/** JSON with sorted keys, so two equal records always read the same. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().filter((k) => record[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(record[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Cells as they look: every empty cell alike, trailing empty cells dropped. */
export function cellsOf(ids: readonly string[]): string[] {
  const out = ids.map((id) => (isEmptySlot(id) ? "" : id));
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}

export interface SheetStateArgs { artboard: FinalArtboard; template: SheetTemplate; assets: readonly BuilderIconAsset[]; formats: ExportFormatOptions; name: string }

/** Only what shapes the SVG and the EPS: a picture's size or quality changes neither. */
function formatsKey(f: ExportFormatOptions): unknown[] {
  return [f.epsConverter, f.optimizeSvg, f.cleanExport, f.expandStrokes, f.expandText, f.rescaleArtboard && [f.rescaleMegapixels, f.rescaleStrokes]];
}

const wordsKey = (m: SheetMetadata | null): unknown => (m === null ? null : [m.state === "accepted", m.title, m.description, m.tags]);

/**
 * A sheet.json as one short mark without its icons' drawings (2027-01-01): look, icons, words, file name and how the files are
 * made. The helper makes the same of the sheet its finished files were made from (tools/bridge/library/sheetmarks.mjs). Alike,
 * and every drawing still the one of today = the files are the sheet's, though an icon's file time or id is another one.
 */
export function sheetMarkOf(sheet: Readonly<Record<string, unknown>>, formats: ExportFormatOptions): string {
  const now = JSON.parse(JSON.stringify(sheet)) as Record<string, unknown>, icons = Array.isArray(now.icons) ? now.icons : [];
  const ids = icons.map((i: unknown) => (isRecord(i) && typeof i.id === "string" ? i.id : null));
  return sigOf(stable([now.config ?? null, ids, now.metadata ?? null, now.uploadName ?? null, formatsKey(formats).map((v) => v ?? null)]));
}

export function sheetStateOf({ artboard, template, assets, formats, name }: SheetStateArgs): string {
  const config = artboardConfig(template, artboard), cells = cellsOf(artboard.placedIds), byId = assetIndexOf(assets);
  const hero = config.banner.heroIconId;
  const icons = [...new Set([...cells, hero ?? ""])].filter((id) => id !== "").map((id) => {
    const a = byId.get(id);
    return a === undefined ? [id] : [id, a.version, a.fingerprint, config.grid.captions ? captionOf(a) : ""];
  });
  return sigOf(stable([name, config, cells, icons, wordsKey(artboard.metadata), formatsKey(formats)]));
}
