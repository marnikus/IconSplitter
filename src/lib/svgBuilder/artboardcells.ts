// artboardcells.ts — the cells of an artboard as its picture shows them (2026-12-26, user: "sorting of empty cells work
// incorrect- some of the filled but still are under filters"). A big icon over 2 × 2 cells is ONE cell (merges.ts), and
// an icon the library does not have leaves its cell empty: both the filter and the row's "18/18 icons" count so. Pure.
import type { FinalArtboard } from "./artboards";
import { activeMerges } from "./merges";
import { isEmptySlot } from "./slots";
import type { SheetTemplate } from "./templates";
import type { SheetConfig } from "./types";

/** How many cells the grid draws: each big icon stands for four. */
export const drawnCells = (grid: Pick<SheetConfig["grid"], "columns" | "rows" | "merges">): number =>
  grid.columns * grid.rows - 3 * activeMerges(grid).length;

/** How many of the drawn cells show an icon. `known`: every icon of the library; null = none was read yet, so none counts as missing. */
export const iconsShown = (a: Pick<FinalArtboard, "placedIds">, cells: number, known: ReadonlySet<string> | null): number =>
  a.placedIds.slice(0, cells).filter((id) => !isEmptySlot(id) && (known === null || known.has(id))).length;

/** "2 cells are empty". */
export const cellsWords = (n: number): string => `${n} cell${n === 1 ? " is" : "s are"} empty`;

const counted = new WeakMap<FinalArtboard, { template: SheetTemplate; cells: number }>();

/** The cells an artboard draws: its template's grid with its own changes; worked out once per artboard, the lists ask at every redraw. */
export function cellsOn(template: SheetTemplate, a: FinalArtboard): number {
  const had = counted.get(a);
  if (had?.template === template) return had.cells;
  const cells = drawnCells({ ...template.config.grid, ...a.overrides.grid });
  counted.set(a, { template, cells });
  return cells;
}

/** The same by the artboard alone; without its template there is no grid to ask: every entry counts. */
export function cellsIn(templates: readonly SheetTemplate[]): (a: FinalArtboard) => number {
  const byId = new Map(templates.map((t) => [t.id, t]));
  return (a) => { const t = byId.get(a.templateId); return t === undefined ? a.placedIds.length : cellsOn(t, a); };
}

const sets = new WeakMap<readonly { id: string }[], ReadonlySet<string>>();

/** Every icon id of a library, made once per list: the filter asks several times per redraw. */
export function idsOf(assets: readonly { id: string }[]): ReadonlySet<string> {
  const had = sets.get(assets), ids = had ?? new Set(assets.map((a) => a.id));
  if (had === undefined) sets.set(assets, ids);
  return ids;
}
