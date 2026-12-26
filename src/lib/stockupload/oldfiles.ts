// oldfiles.ts — what the list's packages are of, beside their icons as they are now (2026-12-26,
// docs/current/sor/library-file-links.md). The database links each package to its icon and the drawing it shows; here the
// rows get their marks. Older than the drawing is a warning on the row and before the run, no stop: the older drawing was
// approved too. A single icon that was declined, or whose approval was taken back, goes to no stock: ⇪ Upload, the factory
// and Auto upload leave it out like a sheet with a deleted icon (deletedgate.ts). Pure.
import { problemOf, type FileLink } from "../library/filelinks";
import type { ExportedItem } from "./types";

/** Package id → its link; only those that are not of the icon as it is now. null = not on Database, or it has not answered. */
export type FileLinkMap = ReadonlyMap<string, FileLink>;

function marked(item: ExportedItem, links: FileLinkMap): ExportedItem {
  const link = links.get(item.id), state = link?.state, old = state === "older", declined = link !== undefined && problemOf(link) === "declined";
  if (old === (item.olderThanDrawing === true) && declined === (item.iconDeclined === true)) return item;
  const { olderThanDrawing: _was, iconDeclined: _had, ...rest } = item;
  return { ...rest, ...(old ? { olderThanDrawing: true as const } : {}), ...(declined ? { iconDeclined: true as const } : {}) };
}

/** The list with the older ones and the ones of declined icons marked. */
export const withFileLinks = (items: readonly ExportedItem[], links: FileLinkMap | null): readonly ExportedItem[] =>
  (links === null ? items : items.map((item) => marked(item, links)));
