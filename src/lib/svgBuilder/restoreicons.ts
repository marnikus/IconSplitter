// restoreicons.ts — icons back on artboards that were emptied (2026-11-30).
// Until this date a scan removed from every saved artboard the icons the scanned
// library did not have, and the emptied artboards were written to sheet.json —
// whole sets of finished sheets lost their icons. Each exported icon still says
// which artboards held it (`<svg>.usage.json` history: "<artboard id> <name>"),
// so an artboard with NO icon left is refilled from those records: its icons in
// name order (the cell order is not recorded), its cells kept. An artboard that
// still has an icon, or was never exported, is left alone. Pure.
import type { FinalArtboard } from "./artboards";
import { isEmptySlot, padEmpty } from "./slots";
import type { UsageRecord } from "./usage";

/** artboard id → the icons exported on it. */
function exportedIcons(usage: ReadonlyMap<string, UsageRecord>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [iconId, record] of usage) {
    for (const artboardId of new Set(record.history.map((h) => h.artboard.split(" ")[0]))) {
      out.set(artboardId, [...(out.get(artboardId) ?? []), iconId]);
    }
  }
  return out;
}

export function restoredFromUsage(artboards: readonly FinalArtboard[], usage: ReadonlyMap<string, UsageRecord>): { artboards: FinalArtboard[]; restored: number } {
  const exported = exportedIcons(usage);
  let restored = 0;
  const next = artboards.map((a) => {
    const icons = exported.get(a.id);
    if (icons === undefined || a.placedIds.some((id) => !isEmptySlot(id))) return a;
    restored += 1;
    const ids = [...icons].sort();
    return { ...a, placedIds: padEmpty(ids, Math.max(ids.length, a.placedIds.length)), countedIds: ids };
  });
  return { artboards: next, restored };
}
