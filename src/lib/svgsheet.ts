// svgsheet.ts — the small preview's geometry (2026-12-24, docs/current/sor/svg-small-preview.md): a sheet as wide as
// the view, cells of the chosen size (square for icons, an artboard's shape for exports: docs/current/sor/upload-small-preview.md),
// and everything asked of it — which cell is where, which are on screen, where
// the arrow keys lead, where the toolbar of an icon goes. Sheet px (100 %) unless said otherwise. Pure.
import { clampStageZoom } from "./svgBuilder/stagezoom";
import { zoomBoxFit } from "./zoom";

export const GAP_MAX = 64;
/** The free edge around the icons. */
const EDGE = 24;
/** How far the toolbar reaches over its icon: the pointer goes straight from one to the other. */
const OVERLAP = 6;
/** What stays free between a scrolled-to icon and the view's edge. */
const MARGIN = 24;

export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
export interface Cell extends Point, Size {}
export interface View extends Size { left: number; top: number }
export interface SheetLayout extends Size { columns: number; rows: number; cell: Size; gap: number; left: number }
/** `size`: a cell's longer side. `ratio`: width / height of a cell. */
export interface SheetLook { size: number; gap: number; ratio?: number }
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

export function sheetLayout(count: number, view: Size, { size, gap, ratio = 1 }: SheetLook): SheetLayout {
  const cell = zoomBoxFit(size, ratio), pitch = cell.width + gap;
  const columns = Math.max(1, Math.floor((view.width - 2 * EDGE + gap) / pitch));
  const rows = Math.ceil(count / columns);
  const width = Math.max(view.width, cell.width + 2 * EDGE);
  return {
    columns, rows, cell, gap, width,
    height: Math.max(view.height, 2 * EDGE + rows * (cell.height + gap) - gap),
    left: (width - (columns * pitch - gap)) / 2,
  };
}

export function cellAt(l: SheetLayout, index: number): Point {
  return { x: l.left + (index % l.columns) * (l.cell.width + l.gap), y: EDGE + Math.floor(index / l.columns) * (l.cell.height + l.gap) };
}

/** The first and the one-after-last cell to draw: the lines on screen and half a view more on each side. */
export function cellsInView(l: SheetLayout, count: number, view: { top: number; height: number }): [number, number] {
  if (view.height <= 0) return [0, count];
  const lineAt = (y: number) => Math.floor((y - EDGE) / (l.cell.height + l.gap));
  const from = Math.max(0, lineAt(view.top - view.height / 2));
  const to = Math.max(from, lineAt(view.top + view.height * 1.5)) + 1;
  return [Math.min(count, from * l.columns), Math.min(count, to * l.columns)];
}

/** The zoom that shows the whole sheet; never larger than 100 %. */
export function fitZoom(l: SheetLayout, view: Size): number {
  return view.height <= 0 ? 1 : clampStageZoom(Math.min(1, Math.floor((view.height / l.height) * 1000) / 1000));
}

/** The cell an arrow key leads to from `at` (−1 = none yet). Never wraps; ↓ into a short last line takes its end. */
export function stepCell(count: number, columns: number, at: number, key: ArrowKey): number {
  if (at < 0) return 0;
  if (key === "ArrowLeft") return Math.max(0, at - 1);
  if (key === "ArrowRight") return Math.min(count - 1, at + 1);
  if (key === "ArrowUp") return at - columns < 0 ? at : at - columns;
  const lastLine = Math.floor((count - 1) / columns);
  return Math.floor(at / columns) === lastLine ? at : Math.min(count - 1, at + columns);
}

/** One axis: the scroll that brings `from`…`to` into a view of `length`, moving as little as possible. */
function scrolled(scroll: number, length: number, from: number, to: number): number {
  if (from < scroll) return Math.max(0, from - MARGIN);
  return to > scroll + length ? to - length + MARGIN : scroll;
}

/** Where to scroll so that the cell is seen; cell and view in the same (zoomed) px. */
export function scrollToCell(cell: Cell, view: View): { left: number; top: number } {
  return { left: scrolled(view.left, view.width, cell.x, cell.x + cell.width), top: scrolled(view.top, view.height, cell.y, cell.y + cell.height) };
}

const inside = (at: number, length: number, from: number, room: number) => Math.max(from, Math.min(at, from + room - length));

/** The toolbar's place, always touching its icon: under it, else above it, else beside it — and never cut off by the view. */
export function toolbarSpot(cell: Cell, bar: Size, view: View): Point {
  const overlap = Math.min(OVERLAP, cell.width / 4, cell.height / 4), bottom = view.top + view.height, right = view.left + view.width;
  const middle = cell.x + cell.width / 2 - bar.width / 2, below = cell.y + cell.height - overlap, above = cell.y - bar.height + overlap;
  const after = cell.x + cell.width - overlap;
  const spot = below + bar.height <= bottom ? { x: middle, y: below }
    : above >= view.top ? { x: middle, y: above }
      : { x: after + bar.width <= right ? after : cell.x - bar.width + overlap, y: cell.y + cell.height / 2 - bar.height / 2 };
  return { x: inside(spot.x, bar.width, view.left, view.width), y: inside(spot.y, bar.height, view.top, view.height) };
}

/** The list draws `stroke` screen px on icons `thumb` px high; the same picture at `size` px needs a thinner line. */
export function sheetStroke(stroke: number | null, thumb: number, size: number): number | null {
  return stroke === null ? null : (stroke * size) / thumb;
}
