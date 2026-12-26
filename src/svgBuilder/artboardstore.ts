// artboardstore.ts — the final artboards (2026-11-13), one validated localStorage
// owner. Icon ids, banner words and sheet metadata only: no key, prompt or image
// bytes. An artboard whose template was removed is dropped on read. Every
// artboard is kept (no count limit) and the save is VERIFIED (2026-12-08): one
// the browser refuses is reported through listsaved.ts, never swallowed.
import { parseArtboards, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { readKey } from "../state/safestorage";
import { writeWithRoom } from "../state/storagebudget";
import { backupList } from "./listbackup";
import { noteListSave } from "./listsaved";
import { onDatabase } from "./sheetworld";

export const BUILDER_ARTBOARDS_KEY = "iconSplitter.svgBuilder.artboards.v1";

const saved = new Set<(artboards: readonly FinalArtboard[]) => void>();
/** Told after every save (lostsheets.ts). */
export function onArtboardsSaved(fn: (artboards: readonly FinalArtboard[]) => void): () => void {
  saved.add(fn);
  return () => { saved.delete(fn); };
}

/** `templateIds` null: whatever their templates are. */
export function loadArtboards(templateIds: ReadonlySet<string> | null): FinalArtboard[] {
  const text = readKey(BUILDER_ARTBOARDS_KEY);
  if (!text) return [];
  try { return parseArtboards(JSON.parse(text) as unknown, templateIds); } catch { return []; }
}

/**
 * True when the list is stored; false = the browser refused it (said above the artboards list). This is the list of
 * 📁 Folders: on 🗄 Database nothing is written here, the database gets its list itself (useLibrarySource.ts, 2026-12-26).
 */
export function saveArtboards(artboards: readonly FinalArtboard[]): boolean {
  const list = parseArtboards(artboards);
  if (onDatabase()) { for (const fn of [...saved]) fn(list); return true; }
  const json = JSON.stringify(list);
  const write = writeWithRoom(BUILDER_ARTBOARDS_KEY, json);
  for (const fn of [...saved]) fn(list);
  return noteListSave("artboards", list.length, write, backupList("artboards", json, write.ok)); // the database copy survives a full localStorage
}
