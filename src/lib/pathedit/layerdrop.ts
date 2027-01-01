// layerdrop.ts — where a row dragged in the Layers panel lands (2027-01-01).
// The list is topmost first and groups are always open: the upper half of a
// shape's row is above it, the lower half below it; a group's row is the group
// itself — its upper edge is above it, the rest is inside, on top. Under the
// LAST layer of a group the pointer's side chooses how far out the row goes, as
// in Figma: under that layer, under its group, or under the group round that.
// Pure.

import type { Drop } from "./layermove";

/** A row as it is drawn: its key, how deep it stands, and where it is (the same units as the pointer). */
export interface RowBox { key: string; depth: number; top: number; height: number }

/** Where it lands, how deep, and at which row's upper (`false`) or lower edge the line is drawn. */
export interface Landing extends Drop { depth: number; row: number; under: boolean }

/** The list's indent per level, and before the first one (EditLayersPanel's rows use the same). */
export const INDENT = { first: 6, step: 14 };

const isGroup = (row: RowBox): boolean => !row.key.startsWith("o");

/** The row round row `k` at `depth`: the nearest one above it in the list that stands no deeper. */
function roundAt(rows: readonly RowBox[], k: number, depth: number): RowBox {
  for (let i = k; i >= 0; i--) if (rows[i].depth <= depth) return rows[i];
  return rows[k];
}

/** Under row `k`: under it, or — it ends one or more groups — under the group the pointer's side names. */
function below(rows: readonly RowBox[], k: number, x: number): Landing {
  const most = rows[k].depth, least = Math.min(most, rows[k + 1]?.depth ?? 0);
  const depth = Math.max(least, Math.min(most, Math.floor((x - INDENT.first) / INDENT.step)));
  return { at: "below", key: roundAt(rows, k, depth).key, depth, row: k, under: true };
}

/** Where a drop at the pointer goes (`x` from the list's left side); null for an empty list. */
export function dropAt(rows: readonly RowBox[], at: { x: number; y: number }): Landing | null {
  if (rows.length === 0) return null;
  const k = rows.findIndex((r) => at.y < r.top + r.height);
  if (k < 0) return below(rows, rows.length - 1, 0); // past the end: under everything
  const row = rows[k], part = (at.y - row.top) / row.height;
  if (part < (isGroup(row) ? 0.3 : 0.5)) return { at: "above", key: row.key, depth: row.depth, row: k, under: false };
  return isGroup(row) ? { at: "inside", key: row.key, depth: row.depth + 1, row: k, under: true } : below(rows, k, at.x);
}
