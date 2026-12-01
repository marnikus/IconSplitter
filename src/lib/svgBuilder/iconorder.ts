// iconorder.ts — how a sheet.json lists its icons on a grid with big 2 × 2 icons
// (2026-12-01). Two forms exist: "drawn" — one entry per DRAWN cell, the big
// icon once where it stands (what the app writes); and "cells" — one entry per
// GRID cell, null under the big icon, the big icon at the cell that gives it
// (what the instructions' "icons in cell order" leads a person or an AI to
// write). Read as drawn cells, a by-cell list shifted by three per big icon:
// empty cells at the start, the last icons dropped. `iconOrder` in the file
// says which form it is; without it, a list that is null (or ends) at EVERY
// cell under a big icon — and has an icon at a big icon's own cell — is by
// cell. A grid with no big icon has one form only. Pure.
import { activeMerges, coveredPositions, visiblePositions } from "./merges";
import type { SheetConfig } from "./types";

type Grid = Pick<SheetConfig["grid"], "columns" | "rows" | "merges">;
export type IconOrder = "drawn" | "cells";
export const ICON_ORDER_WRITTEN: IconOrder = "drawn";

const isNone = (ref: unknown): boolean => ref === null || ref === undefined || ref === "";

/** Does the list look written one entry per grid cell? */
function looksByCell(refs: readonly unknown[], grid: Grid): boolean {
  const merges = activeMerges(grid);
  if (merges.length === 0) return false;
  const covered = [...coveredPositions(grid)];
  if (!covered.every((pos) => isNone(refs[pos]))) return false;
  // at least one such null is really written, and a big icon's own cell holds an icon
  return covered.some((pos) => pos < refs.length) && merges.some((m) => !isNone(refs[m.source]));
}

/** The form a list is in: what the file says, else what it looks like. */
export function iconOrderOf(said: unknown, refs: readonly unknown[], grid: Grid): IconOrder {
  if (said === "cells" || said === "drawn") return said;
  return looksByCell(refs, grid) ? "cells" : "drawn";
}

/** A by-cell list as drawn cells: each drawn cell's own entry, in order (a cell past the list's end is empty). */
export function drawnFromCells(refs: readonly unknown[], grid: Grid): unknown[] {
  if (activeMerges(grid).length === 0) return [...refs];
  const out = visiblePositions(grid).map((pos) => (pos < refs.length ? refs[pos] : null));
  while (out.length > 0 && isNone(out[out.length - 1])) out.pop();
  return out;
}
