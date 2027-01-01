// drawrank.ts — how high an object is drawn (2026-11-27; own file 2026-11-29):
// its place among all layers, bottom to top (`PathModel.tree`); an object the
// session made since stands just above the one it came from. Used wherever "the
// one on top" is asked: picking a fill, dividing. Pure.

import type { LayerItem, PathModel } from "./model";
import { ownersIn } from "./stack";

const ranks = new WeakMap<readonly LayerItem[], Map<number, number>>();

function ranksOf(tree: readonly LayerItem[]): Map<number, number> {
  const hit = ranks.get(tree);
  if (hit !== undefined) return hit;
  const built = new Map(ownersIn(tree).map((o, k) => [o, k]));
  ranks.set(tree, built);
  return built;
}

/** How high an object is drawn: its place among the layers (-1 for no object). */
export function drawRank(m: PathModel, owner: number | undefined): number {
  if (owner === undefined) return -1;
  const at = m.tree === undefined ? undefined : ranksOf(m.tree).get(owner);
  if (at !== undefined) return at;
  const add = m.adds?.find((a) => a.owner === owner);
  const by = add?.like === undefined ? undefined : add.above ?? add.like;
  return by === undefined || by === owner ? owner : drawRank(m, by) + 0.5;
}
