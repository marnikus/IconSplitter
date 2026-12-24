// SvgSheet.tsx — Generate SVG's small preview (2026-12-24, docs/current/sor/svg-small-preview.md): a popup under the
// pinned bar with all icons of the list on one sheet, at the size they will be used in. For reviewing: the sheet
// moves like the SVG builder's (Ctrl + wheel, middle button, fit, 1:1), every icon has its row's tools, nothing is composed.
import "./svgSheet.css";
import { useMemo, useRef, useState } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { clampStageZoom } from "../../lib/svgBuilder/stagezoom";
import { fitZoom, sheetLayout, sheetStroke } from "../../lib/svgsheet";
import { useStageNavigation } from "../../svgBuilder/useStageNavigation";
import { useRowPresentation } from "../../ui/rowpresentation";
import { panelRowActions } from "../panelbits";
import type { SvgGenApi } from "../useSvgGen";
import { useSheetStroke } from "./SheetCell";
import SheetHead from "./SheetHead";
import SheetPage from "./SheetPage";
import { hiddenWords } from "./sheetrows";
import { setSheetOpen, useSheetOpen, useSheetPrefs } from "./sheetstore";
import { useSheetKeys } from "./useSheetKeys";
import { useSheetPlace } from "./useSheetPlace";
import { useViewSize } from "./useSheetView";

export interface SvgSheetProps {
  g: SvgGenApi;
  rootRef: { current: DirHandleLike | null };
  /** The Generate SVG tab is the one shown. */
  active: boolean;
}

export default function SvgSheet(p: SvgSheetProps) {
  return useSheetOpen() && p.g.rootName !== "" ? <SheetPopup {...p} /> : null;
}

const close = () => setSheetOpen(false);

function SheetPopup({ g, rootRef, active }: SvgSheetProps) {
  const popup = useRef<HTMLElement | null>(null), canvas = useRef<HTMLDivElement | null>(null);
  const { size, gap } = useSheetPrefs();
  const [zoom, zoomTo] = useState(1);
  const setZoom = (next: number) => zoomTo(clampStageZoom(next));
  useSheetPlace(popup, active);
  const view = useViewSize(canvas);
  const count = g.visible.length;
  const layout = useMemo(() => sheetLayout(count, view, { size, gap }), [count, view, size, gap]);
  const ids = useMemo(() => g.visible.map((r) => r.source.id), [g.visible]);
  useStageNavigation(canvas, zoom, setZoom);
  useSheetStroke(g.stroke, g.thumb, size);
  useSheetKeys({ ids, columns: layout.columns, activeId: g.activeId, setActive: g.setActive, covered: g.dialog !== null || g.imgReview !== null, close }, active);
  const { checked: _c, activeId: _a, imgRunning: _i, thumb: _t, bg: _b, ...handlers } = panelRowActions(g, rootRef);
  const a = useRowPresentation(handlers);
  const hidden = useMemo(() => hiddenWords(g.listed, g.checked), [g.listed, g.checked]);
  return (
    <section ref={popup} className="svg-sheet" role="dialog" aria-label="Small preview" data-testid="svg-sheet">
      <SheetHead count={count} hidden={hidden} zoom={zoom} setZoom={setZoom} onFit={() => setZoom(fitZoom(layout, view))} />
      <div className="svg-sheet-canvas" ref={canvas} data-testid="svg-sheet-canvas">
        {count === 0 ? <Empty hidden={hidden} /> : <SheetPage g={g} a={a} layout={layout} zoom={zoom} height={view.height} canvas={canvas} />}
      </div>
      <SheetFoot size={size} stroke={g.stroke} drawn={sheetStroke(g.stroke, g.thumb, size)} />
    </section>
  );
}

function Empty({ hidden }: { hidden: string }) {
  return <p className="svg-empty" data-testid="svg-sheet-empty">No icon to show here{hidden === "" ? " — no source matches the list's filters." : ` (${hidden}).`}</p>;
}

/** What is seen, and how to move: the stroke is said because it is not the bar's number. */
function SheetFoot({ size, stroke, drawn }: { size: number; stroke: number | null; drawn: number | null }) {
  return (
    <footer className="svg-sheet-foot">
      <span data-testid="svg-sheet-look">{size} × {size} px{drawn === null ? "" : ` · stroke ${stroke} px of the list = ${Math.round(drawn * 100) / 100} px here`}</span>
      <span>point at an icon for its tools · double-click or <kbd>Enter</kbd> edits · <kbd>←↑→↓</kbd> walk · <kbd>A/D/W</kbd> review · <kbd>Ctrl</kbd> + wheel zoom · middle button moves the sheet</span>
    </footer>
  );
}
