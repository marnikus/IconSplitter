// variantgrid.ts — the AI-source variant grid's geometry (2026-12-03, user).
// Every variant at once in the preview's own area: the selected one a 2 × 2
// tile at the top-left, the others 1 × 1 tiles filling the cells around it in
// row-major order. The grid takes the columns × rows (both ≥ 2, room for the
// big tile plus everyone else) whose square cell is largest in the area, so
// tiles shrink as the count grows and follow the area's shape. One variant
// fills the area. The hover popover (about the area's size) sits beside the
// panel — right when it fits, else left — inside the viewport, with a line
// from the hovered tile's centre to its near edge. Pure.

export interface VariantTile { x: number; y: number; size: number; big: boolean }
export interface VariantLayout { tiles: VariantTile[]; cell: number; cols: number; rows: number }

const MAX_SIDE = 12;

/** The columns × rows with the largest cell that holds the big tile and n - 1 small ones. */
function bestGrid(n: number, w: number, h: number): { cols: number; rows: number; cell: number } {
  let best = { cols: 2, rows: 2, cell: 0 };
  for (let cols = 2; cols <= MAX_SIDE; cols++) {
    for (let rows = 2; rows <= MAX_SIDE; rows++) {
      if (cols * rows - 3 < n) continue;
      const cell = Math.min(w / cols, h / rows);
      if (cell > best.cell) best = { cols, rows, cell };
    }
  }
  return best;
}

/** The cells outside the big tile's 2 × 2 block, row by row. */
function smallCells(cols: number, rows: number): Array<{ col: number; row: number }> {
  const out: Array<{ col: number; row: number }> = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) if (row > 1 || col > 1) out.push({ col, row });
  }
  return out;
}

/** n variants (the selected one first) laid out in a w × h area. */
export function variantLayout(n: number, w: number, h: number): VariantLayout {
  if (n <= 1) { const size = Math.min(w, h); return { tiles: [{ x: 0, y: 0, size, big: true }], cell: size / 2, cols: 1, rows: 1 }; }
  const { cols, rows, cell } = bestGrid(n, w, h);
  const small = smallCells(cols, rows).slice(0, n - 1).map(({ col, row }) => ({ x: col * cell, y: row * cell, size: cell, big: false }));
  return { tiles: [{ x: 0, y: 0, size: cell * 2, big: true }, ...small], cols, rows, cell };
}

/** The variant keys in grid order: the selected one first, the rest in their own order. */
export function orderVariants(keys: readonly string[], selected: string): string[] {
  return keys.includes(selected) ? [selected, ...keys.filter((k) => k !== selected)] : [...keys];
}

export interface Box { x: number; y: number; width: number; height: number }
export interface PopoverInput { panel: Box; tile: Box; size: number; viewport: { width: number; height: number } }
export interface PopoverPlacement { left: number; top: number; line: { x1: number; y1: number; x2: number; y2: number } }

const GAP = 16;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Where the hover popover goes: beside the panel, inside the viewport, a line from the tile to it. */
export function popoverPlacement({ panel, tile, size, viewport }: PopoverInput): PopoverPlacement {
  const right = panel.x + panel.width + GAP + size <= viewport.width;
  const left = right ? panel.x + panel.width + GAP : Math.max(0, panel.x - GAP - size);
  const top = clamp(panel.y + panel.height / 2 - size / 2, 0, Math.max(0, viewport.height - size));
  const x1 = tile.x + tile.width / 2, y1 = tile.y + tile.height / 2;
  return { left, top, line: { x1, y1, x2: right ? left : left + size, y2: clamp(y1, top, top + size) } };
}
