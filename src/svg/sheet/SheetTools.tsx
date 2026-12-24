// SheetTools.tsx — the tools beside the icon under the pointer (2026-12-24): exactly the buttons of its row in the list
// (SvgRowActions), with the row's checkbox, name, status and version. They lie outside the scaled sheet, so they keep
// their size at every zoom, and touch their icon, so the pointer reaches them without crossing another one.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { toolbarSpot, type Cell } from "../../lib/svgsheet";
import { previewTargetOf } from "../rowmodel";
import { statusLabel, styleLabel } from "../rowlabels";
import { DecisionActions, FileActions } from "../SvgRowActions";
import type { SvgRowPresentation } from "../SvgRow";
import { editBlocked, SvgEditButton } from "../svgeditslot";
import type { SvgRow } from "../types";
import { useSvgText } from "../usesvgtext";
import { TOOLS_CLASS } from "./useSheetHover";

export interface SheetToolsProps {
  row: SvgRow;
  /** The icon's place on the page, in screen px. */
  cell: Cell;
  canvas: RefObject<HTMLElement | null>;
  checked: boolean;
  imgBusy: boolean;
  a: SvgRowPresentation;
}

/** Measured before it is painted: the tools are as wide as their words. */
function usePlaced(cell: Cell, canvas: RefObject<HTMLElement | null>, row: SvgRow): RefObject<HTMLDivElement | null> {
  const bar = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = bar.current, view = canvas.current, page = node?.offsetParent;
    if (node === null || view === null || !(page instanceof HTMLElement)) return;
    // the page stands in the middle of a wider canvas when it is zoomed out
    const seen = { left: view.scrollLeft - page.offsetLeft, top: view.scrollTop - page.offsetTop, width: view.clientWidth, height: view.clientHeight };
    const at = toolbarSpot(cell, { width: node.offsetWidth, height: node.offsetHeight }, seen);
    node.style.left = `${at.x}px`;
    node.style.top = `${at.y}px`;
  }, [cell, canvas, row]);
  return bar;
}

export default function SheetTools({ row, cell, canvas, checked, imgBusy, a }: SheetToolsProps) {
  const bar = usePlaced(cell, canvas, row);
  const id = row.source.id, target = previewTargetOf(row);
  const svg = useSvgText(a.rootRef, a.rootToken, target?.svgPath ?? "");
  return (
    <div ref={bar} className={TOOLS_CLASS} data-testid="svg-sheet-tools" role="toolbar" aria-label={`Tools of ${row.source.stem}`}>
      <div className="svg-sheet-tools-head">
        <input type="checkbox" className="svg-check" data-testid={`svg-sheet-check-${id}`} aria-label={`Select ${row.source.name}`}
          checked={checked} onChange={() => a.toggleCheck(id)} />
        <b title={row.source.name}>{row.source.stem}</b>
        <span className="svg-sheet-tools-style">{styleLabel(id)} · v{target?.version ?? "—"}</span>
        <span className={`svg-badge ${row.review}`}>{statusLabel(row.review)}</span>
      </div>
      <DecisionActions row={row} imgBusy={imgBusy} a={a} ids="svg-sheet" />
      <FileActions row={row} a={a} ids="svg-sheet"><SvgEditButton id={id} why={editBlocked(row, svg)} ids="svg-sheet" /></FileActions>
    </div>
  );
}
