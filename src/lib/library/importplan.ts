// library/importplan.ts — what an import into the library database sends
// (2026-12-18): one approved icon with its SVG code, its words, its whole
// documents and where it came from; templates and artboards as their whole
// objects. Pure — the reading of files and the sending are the caller's
// (svgBuilder/actions/libraryimport.ts).
import type { FinalArtboard } from "../svgBuilder/artboards";
import { styleOfAsset } from "../svgBuilder/iconstyles";
import type { SheetTemplate } from "../svgBuilder/templates";
import type { BuilderIconAsset } from "../svgBuilder/types";
import type { UsageRecord } from "../svgBuilder/usage";
import type { LibraryArtboard, LibraryIcon, LibrarySheet } from "./client";

/** Icons per request: a few hundred KB of SVG code and documents at most. */
export const IMPORT_BATCH = 50;

export function importBatches<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += IMPORT_BATCH) out.push(items.slice(i, i + IMPORT_BATCH));
  return out;
}

/** What was read for one icon beside its scan row. */
export interface IconParts {
  svg: string;
  /** The opened folder's name. */
  root: string;
  /** The one folder the icon is in: its full path when the app knows it, else its name. */
  folder: string;
  pair: unknown;
  exportRecord: unknown;
  index: unknown;
  usage: UsageRecord | undefined;
}

export function libraryIconOf(asset: BuilderIconAsset, parts: IconParts): LibraryIcon {
  return {
    id: asset.id, name: asset.svgName.replace(/\.svg$/i, ""), label: asset.label, style: styleOfAsset(asset), category: asset.category,
    svg: parts.svg, fingerprint: asset.fingerprint, version: asset.version,
    title: asset.title ?? "", description: asset.description ?? "", tags: [...(asset.keywords ?? [])],
    pair: parts.pair, exportRecord: parts.exportRecord, index: parts.index,
    usage: (parts.usage?.history ?? []).map((h) => ({ artboardId: h.artboard, at: h.at })),
    sourceRoot: parts.root, folder: parts.folder, sourcePath: asset.svgPath, approvedAt: new Date().toISOString(), asset,
  };
}

export const libraryTemplateOf = (t: SheetTemplate): LibrarySheet => ({ id: t.id, name: t.name, folder: t.folder ?? null, json: t });

export const libraryArtboardOf = (a: FinalArtboard): LibraryArtboard => ({
  id: a.id, templateId: a.templateId, name: a.name, folder: a.folder, exportedAt: a.exportedAt, uploadName: a.uploadName ?? null, json: a,
});
