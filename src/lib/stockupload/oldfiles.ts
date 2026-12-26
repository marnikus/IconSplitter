// oldfiles.ts — finished files that are older than the drawing (2026-12-26, docs/current/sor/stock-upload-old-files.md). An
// approved icon that changes is saved to the database by itself; its SVG + EPS, and the ones of the sheets it is on, are made
// again only by the user. A warning on the row and before the run, no stop: the older drawing was approved too. What cannot be
// known — an icon the database does not have, a sheet made before its record named the drawings — is not said. Pure.
import { isRecord } from "../isrecord";
import { MARK_LETTERS } from "../library/drawingmark";
import type { ExportedItem } from "./types";

/** Icon id → its drawing's mark in the database; null = not on Database, or it has not answered. */
export type Drawings = ReadonlyMap<string, string>;
const HASH = "sha256:";

/** The drawings the files were made of: [icon id, mark]. */
function madeOf({ id, record }: ExportedItem): Array<[string, unknown]> {
  if (isRecord(record.icons)) return Object.entries(record.icons);
  const hash = record.source.fingerprint;
  return typeof hash === "string" && hash.startsWith(HASH) ? [[id, hash.slice(HASH.length, HASH.length + MARK_LETTERS)]] : [];
}

const isOld = (item: ExportedItem, now: Drawings): boolean => madeOf(item).some(([id, mark]) => { const cur = now.get(id); return cur !== undefined && cur !== mark; });

function marked(item: ExportedItem, now: Drawings): ExportedItem {
  const old = isOld(item, now);
  if (old === (item.olderThanDrawing === true)) return item;
  const { olderThanDrawing: _was, ...rest } = item;
  return old ? { ...rest, olderThanDrawing: true } : rest;
}

/** The list with the older ones marked. */
export const withOldFiles = (items: readonly ExportedItem[], now: Drawings | null): readonly ExportedItem[] =>
  (now === null ? items : items.map((item) => marked(item, now)));
