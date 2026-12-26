// StockSheetCell.tsx — one package of the Upload tab's grid (2026-12-26), drawn from its SVG: the row shows the JPG made
// from it, 50 times its size to read, and in Database mode that JPG is not even there but drawn when asked for.
import { memo, useMemo, useRef } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { buildSvgPreview } from "../../lib/svgpreview";
import type { ExportedItem } from "../../lib/stockupload/types";
import { useShadowArt } from "../../svg/SvgPreview";
import { useSvgText } from "../../svg/usesvgtext";
import SheetFrame, { inGroups, SheetDots, type CellPlace } from "../../ui/sheet/SheetFrame";
import { useKept } from "../../ui/sheet/useKept";
import { stoppedWhy } from "../StockRowActions";
import SheetPicture from "./SheetPicture";

export interface StockSheetCellProps extends CellPlace {
  item: ExportedItem;
  /** The colours of the stocks it is on, joined: plain, so that a cell is drawn again only when they change. */
  stocks: string;
  rootRef: { current: DirHandleLike | null };
  rootToken: number;
}

const NOTHING_YET = { ok: true, html: "", error: null };

function StockSheetCellView({ item, stocks, rootRef, rootToken, ...place }: StockSheetCellProps) {
  const art = useRef<HTMLSpanElement | null>(null), { svg: file, raster } = item.files;
  const svg = useKept(useSvgText(rootRef, rootToken, file?.relPath ?? "", inGroups));
  const drawing = useMemo(() => (svg === null ? NOTHING_YET : buildSvgPreview(svg)), [svg]);
  useShadowArt(drawing.html, art, undefined);
  const why = stoppedWhy(item);
  return (
    <SheetFrame ids="stock-sheet" id={item.id} {...place} art={art} label={item.stem}
      error={drawing.ok ? null : drawing.error ?? "This SVG cannot be shown."}>
      {file === null && <span className="svg-sheet-chip">{raster === null ? "EPS" : <SheetPicture rootRef={rootRef} rootToken={rootToken} file={raster} width={place.width} />}</span>}
      {why !== null && <span className="svg-sheet-warn" title={why}>!</span>}
      <SheetDots colors={stocks === "" ? [] : stocks.split(" ")} />
    </SheetFrame>
  );
}

export default memo(StockSheetCellView);
