// deletedgate.ts — a sheet that shows a deleted icon goes to no stock (2026-12-26, lib/svgBuilder/losticons.ts; user: "not
// allowed to … upload on stock until it fixed"), nor do files the database knows of a declined icon, a single one or a sheet with it (oldfiles.ts). The list's sheets are marked by what their artboards remember and by the
// time their files were made; ⇪ Upload, the factory and Auto upload leave a marked one out, like a row without metadata
// (metadatagate.ts), and say so. Pure.
import { deletedSince } from "../svgBuilder/losticons";
import type { FinalArtboard } from "../svgBuilder/artboards";
import type { StockUploadPlan } from "./plan";
import type { ExportedItem } from "./types";

/** Artboard id → what it remembers; only the artboards that lost an icon (svgBuilder/lostsheets.ts). */
export type LostSheets = ReadonlyMap<string, Pick<FinalArtboard, "placedIds" | "lost">>;
export interface SkippedDeleted { itemId: string; stem: string; icons: readonly string[] }

export const DELETED_ICON_ERROR =
  "The selected rows show a deleted icon, or one that was declined: nothing is sent. A sheet: put another icon in its place in the SVG builder, then its files are made again (on 📁 Folders: export it again). A single icon: approve it again, or remove its files.";

export const showsDeletedIcon = (item: ExportedItem): boolean => item.deletedIcons !== undefined || item.iconDeclined === true;

function marked(item: ExportedItem, lost: LostSheets): ExportedItem {
  const sheet = lost.get(item.id), icons = sheet === undefined ? [] : deletedSince(sheet, item.record.timestamps?.committedAt ?? "");
  if (icons.length > 0) return { ...item, deletedIcons: icons.map((i) => i.label) };
  if (item.deletedIcons === undefined) return item;
  const { deletedIcons: _was, ...rest } = item;
  return rest;
}

/** The list with its sheets marked; the same list when no artboard lost an icon. */
export const withDeletedIcons = (items: readonly ExportedItem[], lost: LostSheets): readonly ExportedItem[] =>
  (lost.size === 0 && !items.some((i) => i.deletedIcons !== undefined) ? items : items.map((item) => marked(item, lost)));

/** The checked rows that may be uploaded, and the ones left out. */
export function splitByDeleted(items: readonly ExportedItem[], checkedIds: readonly string[]): { uploadable: string[]; skipped: SkippedDeleted[] } {
  const icons = new Map(items.filter(showsDeletedIcon).map((i) => [i.id, i]));
  return {
    uploadable: checkedIds.filter((id) => !icons.has(id)),
    skipped: checkedIds.flatMap((id) => { const i = icons.get(id); return i === undefined ? [] : [{ itemId: id, stem: i.stem, icons: i.deletedIcons ?? i.declinedOnSheet?.icons ?? [] }]; }),
  };
}

/** The plan with its left-out rows named; a run of only such rows may not start. */
export function withSkippedDeleted(plan: StockUploadPlan, skipped: readonly SkippedDeleted[]): StockUploadPlan {
  if (skipped.length === 0) return plan;
  return { ...plan, skippedDeleted: [...skipped], preflightErrors: plan.selectedRows.length === 0 ? [DELETED_ICON_ERROR] : plan.preflightErrors };
}
