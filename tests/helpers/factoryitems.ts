// factoryitems.ts — exported packages as the Upload tab's scan lists them, for the upload-factory tests:
// single icons and sheets of a style, renamed for upload and with accepted metadata unless a test says otherwise.
import { DEFAULT_STOCK_STATE } from "../../src/lib/stockupload/presets";
import type { ExportedItem } from "../../src/lib/stockupload/types";
import { FakeDir, FakeFile } from "./fakefs";
import { ensureHardcodedBadges, EMPTY_ROW_BADGES, type RowBadgeState } from "../../src/lib/upload/rowbadge";

export interface ItemOver { style?: string; sheet?: boolean; renamed?: boolean; metadata?: boolean; jpg?: boolean; eps?: boolean }

export function packageOf(id: string, over: ItemOver = {}): ExportedItem {
  const { style = "base", sheet = false, renamed = true, metadata = true, jpg = true, eps = true } = over;
  const dir = sheet ? `_artboard_sheets/${id}` : `icons/${id}`;
  const stem = renamed ? `Nice_${id}` : `${id}_work`;
  const itemId = style === "base" || sheet ? id : `${id}~${style}`; // as the app names an icon of a registered style
  const file = (ext: "jpg" | "eps") => ({ relPath: `${dir}/export/${stem}.${ext}`, fileName: `${stem}.${ext}`, bytes: 100, mtime: 1, ext });
  return {
    id: itemId, stem, workName: `${id}_work`, exportDir: `${dir}/export`, recordPath: `${dir}/export/export.json`, missingRecorded: [],
    files: { raster: jpg ? file("jpg") : null, svg: null, eps: eps ? file("eps") : null, zip: null },
    record: {
      workName: `${id}_work`, pair: { id: itemId, base: id, suffix: "", dir },
      source: { svgPath: `${dir}/${id}.svg`, approval: "approved" },
      metadata: metadata ? { title: `Title ${id}`, description: "A picture.", tags: ["a", "b", "c", "d", "e"], state: "accepted" } : null,
    },
    ...(sheet ? { sheetStyles: [style] } : {}),
  } as unknown as ExportedItem;
}

/** Stocks that want the EPS alone, for packages without a JPG (a stock gets all its files or nothing, filegate.ts). */
export const EPS_ONLY = { ...DEFAULT_STOCK_STATE, formats: { raster: false, svg: false, eps: true, zip: false } };

/** `n` packages named `<name>-0`, `<name>-1`, … */
export const packages = (name: string, n: number, over: ItemOver = {}): ExportedItem[] =>
  Array.from({ length: n }, (_none, k) => packageOf(`${name}-${k}`, over));

/** The same packages with an SVG in the folder, as an artboard's export writes it: no JPG, so its record gives none a size. */
export const withSvg = (items: readonly ExportedItem[]): ExportedItem[] => items.map((i) => ({
  ...i, files: { ...i.files, svg: { relPath: `${i.exportDir}/${i.stem}.svg`, fileName: `${i.stem}.svg`, bytes: 100, mtime: 1, ext: "svg" as const } },
  record: { ...i.record, jpeg: { width: 0, height: 0, megapixels: 0, quality: 1, profile: "baseline" }, outputs: { svg: null, jpg: null, eps: null },
    settings: { effective: { background: "#ffffff", jpegMatchArtboard: true, jpegMegapixels: 15.1, jpegQuality: 1 } } } as unknown as ExportedItem["record"],
}));
const SHEET_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5811.9 2753" width="5811" height="2752"><path d="M0 0h9v9z"/></svg>';

/** The stock badges, on the given items. */
export const badgesOn = (assigned: Record<string, string[]>): RowBadgeState => ({ ...ensureHardcodedBadges(EMPTY_ROW_BADGES), assigned });

/** A folder that holds the files of these packages. */
export function folderOf(items: readonly ExportedItem[]): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const file of items.flatMap((i) => Object.values(i.files)).filter((f) => f !== null)) {
    const parts = file.relPath.split("/");
    let dir = root;
    for (const name of parts.slice(0, -1)) {
      const next = (dir.children.get(name) as FakeDir | undefined) ?? new FakeDir(name);
      dir.children.set(name, next);
      dir = next;
    }
    dir.children.set(file.fileName, new FakeFile(file.fileName, 100, 1, file.ext === "svg" ? SHEET_SVG : `bytes of ${file.fileName}`));
  }
  return root;
}
