// lostsheets.ts — which artboards lost an icon, for the tabs beside the builder (2026-12-26, lib/svgBuilder/losticons.ts):
// the Upload tab holds their files back. Read from the kept artboards once — nothing is parsed while no artboard has such a
// note — and followed at every save of them. On 🗄 Database the kept list says nothing (2026-12-26, sheetworld.ts): there the
// database knows itself which finished files have a removed icon (docs/current/sor/library-file-links.md).
import { useSyncExternalStore } from "react";
import type { LostSheets } from "../lib/stockupload/deletedgate";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { libraryMode, type LibraryMode } from "../state/librarymode";
import { readKey } from "../state/safestorage";
import { BUILDER_ARTBOARDS_KEY, loadArtboards, onArtboardsSaved } from "./artboardstore";
import { sheetWorld } from "./sheetworld";

const NONE: LostSheets = new Map();
let sheets: { of: LibraryMode; lost: LostSheets } | null = null;
const listeners = new Set<() => void>();

const lostOf = (artboards: readonly FinalArtboard[]): LostSheets => {
  const some = artboards.filter((a) => a.lost !== undefined);
  return some.length === 0 ? NONE : new Map(some.map((a) => [a.id, { placedIds: a.placedIds, lost: a.lost }]));
};

export function lostSheets(): LostSheets {
  const of = libraryMode();
  if (sheets?.of !== of) sheets = { of, lost: of === "folder" && readKey(BUILDER_ARTBOARDS_KEY)?.includes('"lost":') === true ? lostOf(loadArtboards(null)) : NONE };
  return sheets.lost;
}

onArtboardsSaved((artboards) => {
  const lost = lostOf(artboards), of = sheetWorld();
  if (of !== libraryMode() || (lost === NONE && sheets?.of === of && sheets.lost === NONE)) return;
  sheets = { of, lost };
  for (const fn of [...listeners]) fn();
});

/** Tests: read again. */
export function resetLostSheets(): void { sheets = null; }

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useLostSheets = (): LostSheets => useSyncExternalStore(subscribe, lostSheets, () => NONE);
