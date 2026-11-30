// join.ts — joining areas (2026-11-30, user: "Shift+Alt cuts areas — Ctrl+Shift
// should join areas into one object"), like Illustrator's Shape Builder. The
// closed areas (cells of the drawing) under the given points go into ONE
// object: the one painted on top at the first point, which keeps its own
// element and colour. Every other painted object loses those areas (one left
// with none is gone). Null when there is nothing to join: no painted area at
// the first point, or every area is already only that object's. Pure.

import { paintingGroupsAt, reshapeGroup, type JoinCell } from "./boolean";
import type { OwnerGroup } from "./boolean";
import { cellAt, replaceGroupSubs, type Cell } from "./planarface";
import { cloneModel, type PathModel, type Pt } from "./model";
import { paintedSubAt } from "./region";

/** The cells under the points, each once (by its inside sample). */
function cellsUnder(m: PathModel, points: readonly Pt[]): Cell[] {
  const seen = new Map<string, Cell>();
  for (const p of points) {
    const c = cellAt(m, p);
    if (c !== null) seen.set(`${c.sample.x.toFixed(4)}:${c.sample.y.toFixed(4)}`, c);
  }
  return [...seen.values()];
}

/** Every painted object at any of the cells, once each. */
function paintersOf(m: PathModel, cells: readonly Cell[]): OwnerGroup[] {
  const byOwner = new Map<number | undefined, OwnerGroup>();
  for (const c of cells) for (const g of paintingGroupsAt(m, c.sample)) byOwner.set(g.owner, g);
  return [...byOwner.values()];
}

/** Does anything change — some cell not painted by the target, or painted by another? */
function changes(m: PathModel, cells: readonly Cell[], target: number): boolean {
  return cells.some((c) => {
    const owners = paintingGroupsAt(m, c.sample).map((g) => g.owner);
    return !owners.includes(target) || owners.some((o) => o !== target);
  });
}

export function joinCells(m: PathModel, points: readonly Pt[]): PathModel | null {
  if (points.length === 0) return null;
  const top = paintedSubAt(m, points[0]);
  const target = top === null ? undefined : m.subs[top].owner;
  const cells = cellsUnder(m, points);
  if (target === undefined || cells.length === 0 || !changes(m, cells, target)) return null;
  const painters = paintersOf(m, cells);
  const asJoin: JoinCell[] = cells;
  const byOwner = new Map(painters.map((g) => [g.owner, reshapeGroup(g, asJoin, g.owner === target)] as const));
  if (!byOwner.has(target)) {
    const own = paintingGroupsAt(m, points[0]).find((g) => g.owner === target);
    if (own === undefined) return null;
    byOwner.set(target, reshapeGroup(own, asJoin, true));
  }
  const out = cloneModel(m);
  out.subs = replaceGroupSubs(out.subs, byOwner);
  return out;
}
