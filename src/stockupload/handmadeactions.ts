// handmadeactions.ts — "Created with AI" on or off for some files as one Undo
// step (RULE 12), and the apply path of that step. A step holds only the files
// it changed: null = no mark, a name = made by hand.

import { isRecord } from "../lib/isrecord";
import { markOf } from "../lib/stockupload/handmade";
import type { ExportedItem } from "../lib/stockupload/types";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { getHandmadeMarks, loadHandmadeMarks, patchHandmadeMarks } from "./handmadestore";

type Patch = Record<string, string | null>;
interface Io { hist: HistoryActions; say: (text: string, err?: boolean) => void }

function sentence(items: readonly ExportedItem[], ai: boolean): string {
  const how = ai ? "created with AI" : "made by hand: Adobe submit leaves its AI box off";
  return items.length === 1 ? `“${items[0].stem}” is ${how}` : `${items.length} files are ${how}`;
}

export function markMadeWithAi(items: readonly ExportedItem[], ai: boolean, { hist, say }: Io): void {
  if (items.length === 0) return;
  const marks = loadHandmadeMarks();
  const changed = items.filter((item) => (markOf(marks, item.id) !== null) === ai);
  if (changed.length > 0) {
    const before: Patch = Object.fromEntries(changed.map((item) => [item.id, markOf(marks, item.id)]));
    const after: Patch = Object.fromEntries(changed.map((item) => [item.id, ai ? null : item.stem]));
    const outcome = patchHandmadeMarks(after);
    hist.push({ type: "stockHandmade", label: ai ? "Mark as created with AI" : "Mark as made by hand", origin: getAppState().tab, ids: changed.map((item) => item.id), before, after });
    if (outcome !== "ok") { say("This browser's storage cannot keep the mark: it holds only until the page is reloaded", true); return; }
  }
  say(sentence(items, ai));
}

/** Undo / redo of one step; false = nothing usable in it, so the cursor stays. */
export function applyHandmadeEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const patch = Object.entries(value);
  if (patch.length === 0 || !patch.every(([id, mark]) => id !== "" && (mark === null || (typeof mark === "string" && mark !== "")))) return false;
  const marks = getHandmadeMarks();
  if (patch.every(([id, mark]) => markOf(marks, id) === mark)) return false;
  patchHandmadeMarks(value as Patch);
  return true;
}
