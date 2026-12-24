// SheetCell.tsx — one icon of the small preview (2026-12-24): the SVG its row shows, in a square of the chosen size.
// The same safe drawing as in the list (lib/svgpreview in a shadow root); the review status is a small dot.
import { memo, useEffect, useMemo, useRef } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { createGather } from "../../lib/gather";
import { sheetStroke } from "../../lib/svgsheet";
import { buildSvgPreview } from "../../lib/svgpreview";
import { previewTargetOf } from "../rowmodel";
import { statusLabel, styleLabel } from "../rowlabels";
import { createStrokeSheet } from "../strokesheet";
import { useShadowArt } from "../SvgPreview";
import type { SvgRow } from "../types";
import { useSvgText } from "../usesvgtext";

/** The bar's preview stroke, thinner in the measure the icons are smaller than in the list. */
const SHEET_STROKE = createStrokeSheet();

/** Every icon coming in repaints the sheet, so they come in groups; the first is there at once. */
const inGroups = createGather(120);

export function useSheetStroke(stroke: number | null, thumb: number, size: number): void {
  useEffect(() => SHEET_STROKE.apply(sheetStroke(stroke, thumb, size)), [stroke, thumb, size]);
}

export interface SheetCellProps {
  row: SvgRow;
  x: number;
  y: number;
  size: number;
  checked: boolean;
  active: boolean;
  rootRef: { current: DirHandleLike | null };
  rootToken: number;
}

/** The row's SVG, read and drawn into `host`; `error` when it cannot be drawn. */
function useCellArt({ row, rootRef, rootToken }: Pick<SheetCellProps, "row" | "rootRef" | "rootToken">) {
  const host = useRef<HTMLSpanElement | null>(null);
  const svg = useSvgText(rootRef, rootToken, previewTargetOf(row)?.svgPath ?? "", inGroups);
  const art = useMemo(() => (svg === null ? null : buildSvgPreview(svg)), [svg]);
  useShadowArt(art?.html ?? "", host, SHEET_STROKE);
  return { host, error: art === null || art.ok ? null : art.error ?? "This SVG cannot be shown." };
}

function SheetCellView({ row, x, y, size, checked, active, rootRef, rootToken }: SheetCellProps) {
  const { host, error } = useCellArt({ row, rootRef, rootToken });
  const id = row.source.id;
  return (
    <div role="option" aria-selected={checked} aria-current={active ? "true" : undefined} data-sheet-id={id} data-testid={`svg-sheet-cell-${id}`}
      data-review={row.review} data-busy={row.running || row.queued ? "true" : undefined} className={`svg-sheet-cell${active ? " active" : ""}`}
      aria-label={`${row.source.stem} · ${styleLabel(id)} · ${statusLabel(row.review)}`} style={{ left: x, top: y, width: size, height: size }}>
      <span ref={host} className="svg-sheet-art" aria-hidden="true" />
      {error !== null && <span className="svg-sheet-failed" title={error}>!</span>}
    </div>
  );
}

export default memo(SheetCellView);
