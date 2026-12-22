// handmade.ts — the names of the files made by hand, for the Adobe robot
// (2026-12-23). Adobe knows a file only by the name it was uploaded with, so a
// marked item answers for its files in the list, for its uploads in the history
// and for the name it had when it was marked. A name that a listed file created
// with AI has too is left out: in doubt the AI box is ticked. Pure.

import type { StockUploadBatch } from "./batchhistory";
import { stemKey } from "./rejectedfiles";
import { realNameOf } from "./shufflenames";
import type { ExportedItem } from "./types";

/** Item id → its upload name when it was marked as made by hand. */
export type HandmadeMarks = Readonly<Record<string, string>>;

/** The mark of one item, or null. Own keys only: an icon may be called “constructor”. */
export const markOf = (marks: HandmadeMarks, id: string): string | null => (Object.prototype.hasOwnProperty.call(marks, id) ? marks[id] : null);

export interface HandmadePlan {
  /** What the robot looks for, with and without an upload rank in front: no extension, no capitals. */
  names: string[];
  /** The marked files, one name each, for the person. */
  files: string[];
  /** Marked, but a file created with AI has the same name: they get the box. */
  shared: string[];
}

/** Item id → every name it has in the list, and every name it was uploaded with. */
function namesById(items: readonly ExportedItem[], batches: readonly StockUploadBatch[]): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  const add = (id: string, fileName: string) => { names.set(id, (names.get(id) ?? new Set<string>()).add(stemKey(fileName))); };
  for (const item of items) for (const file of Object.values(item.files)) if (file) add(item.id, file.fileName);
  for (const batch of batches) for (const file of batch.files) add(file.itemId, file.fileName);
  return names;
}

export function planHandmade(
  marks: HandmadeMarks, items: readonly ExportedItem[], batches: readonly StockUploadBatch[],
): HandmadePlan {
  const plan: HandmadePlan = { names: [], files: [], shared: [] };
  if (Object.keys(marks).length === 0) return plan;
  const known = namesById(items, batches);
  const listed = new Map(items.map((item) => [item.id, item.stem] as const));
  const withAi = new Set([...listed.keys()].filter((id) => markOf(marks, id) === null).flatMap((id) => [...(known.get(id) ?? [])]).flatMap((name) => [name, realNameOf(name)]));
  const names = new Set<string>();
  for (const [id, marked] of Object.entries(marks)) {
    const shown = listed.get(id) ?? marked;
    const own = [...(known.get(id) ?? []), stemKey(`${shown}.eps`)];
    const free = own.filter((name) => !withAi.has(name));
    (free.length > 0 ? plan.files : plan.shared).push(shown);
    for (const name of free) names.add(name);
  }
  return { ...plan, names: [...names] };
}
