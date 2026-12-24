// SheetPage.tsx — the sheet itself (2026-12-24): the icons in the list's order on the preview background. A click makes
// an icon the active one, Ctrl / Shift + click checks as in the list, a double-click opens the edit mode.
import { useEffect, useMemo, useRef, type MouseEvent, type RefObject } from "react";
import { selectIntent } from "../../lib/reviewselect";
import { resolveBackground } from "../../lib/svgbackground";
import { cellAt, scrollToCell, type Cell, type SheetLayout } from "../../lib/svgsheet";
import { editableRow } from "../pathedit/editnav";
import { openSvgEditor } from "../pathedit/editmodalstore";
import type { SvgRowPresentation } from "../SvgRow";
import type { SvgRow } from "../types";
import type { SvgGenApi } from "../useSvgGen";
import SheetCell from "./SheetCell";
import SheetTools from "./SheetTools";
import { useSheetPrefs } from "./sheetstore";
import { cellIdOf, useSheetHover } from "./useSheetHover";
import { useCellsInView } from "./useSheetView";

export interface SheetPageProps {
  g: SvgGenApi;
  a: SvgRowPresentation;
  layout: SheetLayout;
  zoom: number;
  /** The canvas's height; 0 = not measured. */
  height: number;
  canvas: RefObject<HTMLDivElement | null>;
}

const zoomedCell = (layout: SheetLayout, index: number, zoom: number): Cell => {
  const { x, y } = cellAt(layout, index);
  return { x: x * zoom, y: y * zoom, size: layout.size * zoom };
};

/** The active icon is scrolled to when a key moved it, and when the sheet opens — never away from the pointer. */
function useFollowActive({ layout, zoom, canvas, g }: SheetPageProps, at: number): void {
  const byPointer = useRef(false);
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
  }, [g.activeId, measured, canvas]);
}

function pointerActions(g: SvgGenApi, a: SvgRowPresentation) {
  return {
    onClick: (e: MouseEvent) => { const id = cellIdOf(e.target); if (id !== null) a.selectRow(id, selectIntent(e)); },
    onDoubleClick: (e: MouseEvent) => {
      const row = g.visible.find((r) => r.source.id === cellIdOf(e.target));
      if (row !== undefined && editableRow(row)) openSvgEditor(row.source.id);
    },
  };
}

/** The tools of the icon under the pointer; none once that icon has left the sheet. */
function HoverTools({ page, id }: { page: SheetPageProps; id: string | null }) {
  const { g, a, layout, zoom, canvas } = page;
  const at = useMemo(() => (id === null ? -1 : g.visible.findIndex((r) => r.source.id === id)), [g.visible, id]);
  const cell = useMemo(() => zoomedCell(layout, Math.max(0, at), zoom), [layout, at, zoom]);
  const row: SvgRow | undefined = g.visible[at];
  if (id === null || row === undefined) return null;
  return <SheetTools row={row} cell={cell} canvas={canvas} checked={g.checked.includes(id)} imgBusy={g.imgRunning.includes(id)} a={a} />;
}

export default function SheetPage(p: SheetPageProps) {
  const { g, a, layout, zoom, canvas } = p;
  const { guides, marks } = useSheetPrefs();
  const hover = useSheetHover();
  const [from, to] = useCellsInView(canvas, { layout, count: g.visible.length, zoom, height: p.height });
  const checked = useMemo(() => new Set(g.checked), [g.checked]);
  useFollowActive(p, g.visible.findIndex((r) => r.source.id === g.activeId));
  const color = resolveBackground(g.bg);
  return (
    <div className="svg-sheet-page" data-testid="svg-sheet-page" data-stage-wrap="true" data-bg={color} {...hover.on} {...pointerActions(g, a)}
      style={{ width: layout.width * zoom, height: layout.height * zoom, background: color }}>
      <div className={`svg-sheet-board${guides ? " has-guides" : ""}${marks ? " has-marks" : ""}`} data-testid="svg-sheet-board" role="listbox" aria-multiselectable="true"
        aria-label="Icons at a small size" style={{ width: layout.width, height: layout.height, transform: zoom === 1 ? undefined : `scale(${zoom})` }}>
        {g.visible.slice(from, to).map((row, i) => (
          <SheetCell key={row.source.id} row={row} {...cellAt(layout, from + i)} size={layout.size} checked={checked.has(row.source.id)}
            active={row.source.id === g.activeId} rootRef={a.rootRef} rootToken={a.rootToken} />
        ))}
      </div>
      <HoverTools page={p} id={hover.id} />
    </div>
  );
}
