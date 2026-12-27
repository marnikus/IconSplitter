// oldfiles.ts — what the list's packages are of, beside their icons as they are now (2026-12-26,
// docs/current/sor/library-file-links.md). The database links each package to its icon and the drawing it shows; here the
// rows get their marks. Older than the drawing is a warning on the row and before the run, no stop: the older drawing was
// approved too. A single icon that was declined, or whose approval was taken back, goes to no stock, nor does a sheet with
// one (2026-12-28): ⇪ Upload, the factory and Auto upload leave it out (deletedgate.ts). Pure.
import { problemOf, type FileLink } from "../library/filelinks";
import type { ExportedItem } from "./types";

/** Package id → its link; only those that are not of the icon as it is now. null = not on Database, or it has not answered. */
export type FileLinkMap = ReadonlyMap<string, FileLink>;

type Marks = Pick<ExportedItem, "olderThanDrawing" | "iconDeclined" | "declinedOnSheet">;
const saysOf = (m: Marks): string => `${m.olderThanDrawing} ${m.iconDeclined} ${m.declinedOnSheet?.waits} ${m.declinedOnSheet?.icons.join(" ")}`;

function marksOf(link: FileLink | undefined): Marks {
  if (link === undefined) return {};
  if (link.state === "older") return { olderThanDrawing: true };
  const kind = problemOf(link), sheet = kind === "sheetWaits" || kind === "sheetDeclined";
  return { ...(sheet || kind === "declined" ? { iconDeclined: true } : {}), ...(sheet ? { declinedOnSheet: { icons: link.icons ?? [], waits: kind === "sheetWaits" } } : {}) };
}

function marked(item: ExportedItem, links: FileLinkMap): ExportedItem {
  const marks = marksOf(links.get(item.id));
  if (saysOf(marks) === saysOf(item)) return item;
  const { olderThanDrawing: _was, iconDeclined: _had, declinedOnSheet: _on, ...rest } = item;
  return { ...rest, ...marks };
}

/** The list with the older ones and the ones of declined icons marked. */
export const withFileLinks = (items: readonly ExportedItem[], links: FileLinkMap | null): readonly ExportedItem[] =>
  (links === null ? items : items.map((item) => marked(item, links)));
