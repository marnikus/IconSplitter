// drawrank.ts — how high an object is drawn (2026-11-27; own file 2026-11-29):
// a file shape by its slot in the model's draw order, an object the session
// split off or arranged just above / just under the file shape it stands by.
// Used wherever "the one on top" is asked: picking a fill, dividing. Pure.

import type { PathModel } from "./model";

/** The file shape a split-off / arranged object stands by, and on which side: just above it (+½) or just under it (−½). */
function standsBy(m: PathModel, owner: number): { owner: number; step: number } | null {
  const add = m.adds?.find((a) => a.owner === owner);
  if (add === undefined || (add.like === undefined && add.under === undefined)) return null;
  const by = add.under ?? add.above ?? add.like;
  if (by === undefined || by === owner) return null;
  return { owner: by, step: add.under === undefined ? 0.5 : -0.5 };
}

/** How high an object is drawn: its slot in the model's draw order (-1 for no object). */
export function drawRank(m: PathModel, owner: number | undefined): number {
  if (owner === undefined) return -1;
  const by = standsBy(m, owner);
  if (by !== null) return drawRank(m, by.owner) + by.step;
  const at = m.order?.indexOf(owner) ?? -1;
  return at < 0 ? owner : at;
}
