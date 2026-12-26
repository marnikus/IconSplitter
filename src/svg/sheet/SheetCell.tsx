// SheetCell.tsx — one icon of Generate SVG's small preview (2026-12-24): the SVG its row shows, in a square of the chosen
// size. The same safe drawing as in the list (lib/svgpreview in a shadow root); the review status is a small dot.
import { memo, useEffect, useMemo, useRef } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { sheetStroke } from "../../lib/svgsheet";
import { buildSvgPreview } from "../../lib/svgpreview";
import SheetFrame, { inGroups, type CellPlace } from "../../ui/sheet/SheetFrame";
import { previewTargetOf } from "../rowmodel";
import { statusLabel, styleLabel } from "../rowlabels";
import { createStrokeSheet } from "../strokesheet";
import { useShadowArt } from "../SvgPreview";
import type { SvgRow } from "../types";
import { useSvgText } from "../usesvgtext";

/** The bar's preview stroke, thinner in the measure the icons are smaller than in the list. */
const SHEET_STROKE = createStrokeSheet();

export function useSheetStroke(stroke: number | null, thumb: number, size: number): void {
  useEffect(() => SHEET_STROKE.apply(sheetStroke(stroke, thumb, size)), [stroke, thumb, size]);
}

export interface SheetCellProps extends CellPlace {
  row: SvgRow;
  rootRef: { current: DirHandleLike | null };
  rootToken: number;
}

function SheetCellView({ row, rootRef, rootToken, ...place }: SheetCellProps) {
  const art = useRef<HTMLSpanElement | null>(null), id = row.source.id;
  const svg = useSvgText(rootRef, rootToken, previewTargetOf(row)?.svgPath ?? "", inGroups);
  const drawing = useMemo(() => (svg === null ? null : buildSvgPreview(svg)), [svg]);
  useShadowArt(drawing?.html ?? "", art, SHEET_STROKE);
  return <SheetFrame ids="svg-sheet" id={id} {...place} art={art} review={row.review} busy={row.running || row.queued}
    label={`${row.source.stem} · ${styleLabel(id)} · ${statusLabel(row.review)}`}
    error={drawing === null || drawing.ok ? null : drawing.error ?? "This SVG cannot be shown."} />;
}

export default memo(SheetCellView);
