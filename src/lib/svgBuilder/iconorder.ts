// iconorder.ts — how a sheet.json lists its icons on a grid with big 2 × 2 icons
// (2026-12-01). Two forms exist: "drawn" — one entry per DRAWN cell, the big
// icon once where it stands; and "cells" — one entry per GRID cell, null under
// the big icon, the big icon at the cell that gives it (what "icons in cell
// order" leads a person or an AI to write, and what the app writes too). Read
// as drawn cells, a by-cell list shifts by three per big icon: empty cells at
// the start, the last icons dropped. The `iconOrder` mark is NOT proof:
// another tool filled the app's own file by cell and kept its "drawn" mark,
// and the app cut three icons off and saved that. So the LIST decides first:
// longer than the drawn cells = by cell; an icon at a cell under a big icon =
// drawn; null (or ended) at EVERY such cell with an icon at a big icon's own
// cell = by cell. Only a list that shows nothing either way goes by its mark.
// A grid with no big icon has one form only. Pure.
import { activeMerges, coveredPositions, visiblePositions } from "./merges";
import type { SheetConfig } from "./types";

type Grid = Pick<SheetConfig["grid"], "columns" | "rows" | "merges">;
export type IconOrder = "drawn" | "cells";
export const ICON_ORDER_WRITTEN: IconOrder = "cells";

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

/** The form a list is in: what the list itself shows, and only then what the file says (a kept mark is not proof). */
export function iconOrderOf(said: unknown, refs: readonly unknown[], grid: Grid): IconOrder {
  if (activeMerges(grid).length === 0) return "drawn";
  if (refs.length > visiblePositions(grid).length) return "cells"; // more entries than drawn cells
  if ([...coveredPositions(grid)].some((pos) => !isNone(refs[pos]))) return "drawn"; // an icon where a by-cell list is empty
  if (looksByCell(refs, grid)) return "cells";
  return said === "cells" ? "cells" : "drawn";
}

/** Drawn cells as a by-cell list: each drawn cell's entry at its grid position, null under a big icon. */
export function cellsFromDrawn<T>(drawn: readonly (T | null)[], grid: Grid): (T | null)[] {
  if (activeMerges(grid).length === 0) return [...drawn];
  const at = new Map(visiblePositions(grid).map((pos, k) => [pos, drawn[k] ?? null]));
  return Array.from({ length: grid.columns * grid.rows }, (_, pos) => at.get(pos) ?? null);
}

/** A by-cell list as drawn cells: each drawn cell's own entry, in order (a cell past the list's end is empty). */
export function drawnFromCells(refs: readonly unknown[], grid: Grid): unknown[] {
  if (activeMerges(grid).length === 0) return [...refs];
  const out = visiblePositions(grid).map((pos) => (pos < refs.length ? refs[pos] : null));
  while (out.length > 0 && isNone(out[out.length - 1])) out.pop();
  return out;
}
