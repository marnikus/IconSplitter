// SheetBoard.tsx — the sheet itself (2026-12-24): the icons in the list's order on the preview background. A click makes
// an icon the active one, Ctrl / Shift + click checks as in the list, a double-click opens it.
import { useEffect, useMemo, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { selectIntent } from "../../lib/reviewselect";
import { resolveBackground } from "../../lib/svgbackground";
import { cellAt, scrollToCell, type Cell, type SheetLayout } from "../../lib/svgsheet";
import type { PreviewSheetProps } from "./PreviewSheet";
import { cellIdOf, useSheetHover } from "./useSheetHover";
import { useCellsInView } from "./useSheetView";

export interface SheetBoardProps {
  s: PreviewSheetProps;
  layout: SheetLayout;
  zoom: number;
  /** The canvas's height; 0 = not measured. */
  height: number;
  canvas: RefObject<HTMLDivElement | null>;
}

const zoomedCell = (layout: SheetLayout, index: number, zoom: number): Cell => {
  const { x, y } = cellAt(layout, index);
  return { x: x * zoom, y: y * zoom, width: layout.cell.width * zoom, height: layout.cell.height * zoom };
};

/** The active icon is scrolled to when a key moved it, and when the sheet opens — never away from the pointer. */
function useFollowActive({ layout, zoom, canvas, s }: SheetBoardProps): void {
  const byPointer = useRef(false), at = s.activeId === null ? -1 : s.list.indexOf(s.activeId);
  useEffect(() => {
    const pointer = () => { byPointer.current = true; }, key = () => { byPointer.current = false; };
    window.addEventListener("pointerdown", pointer, { capture: true });
    window.addEventListener("keydown", key, { capture: true });
    return () => { window.removeEventListener("pointerdown", pointer, { capture: true }); window.removeEventListener("keydown", key, { capture: true }); };
  }, []);
  const latest = useRef({ layout, zoom, at });
  latest.current = { layout, zoom, at };
  const measured = layout.columns;
  useEffect(() => {
    const node = canvas.current, now = latest.current;
    if (node === null || now.at < 0 || byPointer.current) return;
    const to = scrollToCell(zoomedCell(now.layout, now.at, now.zoom), { left: node.scrollLeft, top: node.scrollTop, width: node.clientWidth, height: node.clientHeight });
    node.scrollLeft = to.left;
    node.scrollTop = to.top;
  }, [s.activeId, measured, canvas]);
}

const pointerActions = ({ select, open }: PreviewSheetProps) => ({
  onClick: (e: MouseEvent) => { const id = cellIdOf(e.target); if (id !== null) select(id, selectIntent(e)); },
  onDoubleClick: (e: MouseEvent) => { const id = cellIdOf(e.target); if (id !== null) open(id); },
});

/** The tools of the icon under the pointer; none once that icon has left the sheet. */
function HoverTools({ board, id }: { board: SheetBoardProps; id: string | null }): ReactNode {
  const { s, layout, zoom, canvas } = board;
  const at = useMemo(() => (id === null ? -1 : s.list.indexOf(id)), [s.list, id]);
  const cell = useMemo(() => zoomedCell(layout, Math.max(0, at), zoom), [layout, at, zoom]);
  return id === null || at < 0 ? null : s.tools(at, { cell, canvas, checked: s.checked.includes(id) });
}

export default function SheetBoard(p: SheetBoardProps) {
  const { s, layout, zoom, canvas } = p;
  const { guides, marks } = s.store.usePrefs();
  const hover = useSheetHover();
  const [from, to] = useCellsInView(canvas, { layout, count: s.list.length, zoom, height: p.height });
  const checked = useMemo(() => new Set(s.checked), [s.checked]);
  useFollowActive(p);
  const color = resolveBackground(s.bg);
  return (
    <div className="svg-sheet-page" data-testid={`${s.ids}-page`} data-stage-wrap="true" data-bg={color} {...hover.on} {...pointerActions(s)}
      style={{ width: layout.width * zoom, height: layout.height * zoom, background: color }}>
      <div className={`svg-sheet-board${guides ? " has-guides" : ""}${marks ? " has-marks" : ""}`} data-testid={`${s.ids}-board`} role="listbox" aria-multiselectable="true"
        aria-label="Icons at a small size" style={{ width: layout.width, height: layout.height, transform: zoom === 1 ? undefined : `scale(${zoom})` }}>
        {s.list.slice(from, to).map((id, i) => s.cell(from + i, { ...cellAt(layout, from + i), ...layout.cell, checked: checked.has(id), active: id === s.activeId }))}
      </div>
      <HoverTools board={p} id={hover.id} />
    </div>
  );
}
