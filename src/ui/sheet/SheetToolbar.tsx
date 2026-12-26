// SheetToolbar.tsx — the tools beside the icon under the pointer (2026-12-24): a head with the row's checkbox, name and
// state, and under it the buttons of its row in the list. They lie outside the scaled sheet, so they keep their size at
// every zoom, and touch their icon, so the pointer reaches them without crossing another one.
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { toolbarSpot, type Cell } from "../../lib/svgsheet";
import { TOOLS_CLASS } from "./useSheetHover";

/** What the sheet knows of the icon under the pointer. */
export interface ToolsPlace {
  /** The icon's place on the page, in screen px. */
  cell: Cell;
  canvas: RefObject<HTMLElement | null>;
  checked: boolean;
}

export interface SheetToolbarProps {
  ids: string;
  id: string;
  /** The row's name, shown and (whole) on pointing at it. */
  name: string;
  title: string;
  place: ToolsPlace;
  /** The row's data: when it changes, the tools may need another place. */
  row: unknown;
  onCheck: () => void;
  /** Behind the name. */
  head: ReactNode;
  children: ReactNode;
}

/** Measured before it is painted: the tools are as wide as their words. */
function usePlaced({ cell, canvas }: ToolsPlace, row: unknown): RefObject<HTMLDivElement | null> {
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

export default function SheetToolbar({ ids, id, name, title, place, row, onCheck, head, children }: SheetToolbarProps) {
  const bar = usePlaced(place, row);
  return (
    <div ref={bar} className={TOOLS_CLASS} data-testid={`${ids}-tools`} role="toolbar" aria-label={`Tools of ${name}`}>
      <div className="svg-sheet-tools-head">
        <input type="checkbox" className="svg-check" data-testid={`${ids}-check-${id}`} aria-label={`Select ${title}`}
          checked={place.checked} onChange={onCheck} />
        <b title={title}>{name}</b>
        {head}
      </div>
      {children}
    </div>
  );
}
