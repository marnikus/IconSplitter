// aivariants.ts — a row's AI-source variants for the variant grid (2026-12-03):
// the original image plus every done regeneration, in that order, with the
// keys the version chips always used ("orig", "1", "2" …) and the main one
// read through the ONE rule (previewtrash.mainVersionOf).

import { mainVersionOf } from "./previewtrash";
import type { SvgRow } from "./types";
import type { Variant } from "./VariantTiles";

/** Original + every done regeneration; [] when the row has nothing to choose between. */
export function variantsOf(row: SvgRow): Variant[] {
  const done = row.meta?.imageVersions.filter((v) => v.status === "done") ?? [];
  if (done.length === 0) return [];
  return [{ key: "orig", label: "original", path: row.source.relPath, version: null },
    ...done.map((v) => ({ key: String(v.version), label: `v${v.version}`, path: v.file, version: v.version }))];
}

/** Whether the row has an AI source to show: on 🗄 Database only when the database has its picture (2026-12-30, library-db-icon-files.md). */
export const showsAiSource = (row: Pick<SvgRow, "source" | "meta">): boolean => row.source.database !== true || (row.meta?.ai.relPath ?? "") !== "";

/** The key of the variant the row uses as its AI source. */
export function selectedVariantKey(row: SvgRow): string {
  const main = mainVersionOf(row.meta);
  return main === null ? "orig" : String(main);
}
