// PreviewSheet.tsx — the small preview (2026-12-24, docs/current/sor/svg-small-preview.md; one for Generate SVG, SVG to
// upload and Upload since 2026-12-26): a popup under the pinned bar with every row of the list on one sheet. It moves
// like the SVG builder's (Ctrl + wheel, middle button, fit, 1:1). What an icon looks like and its tools are the tab's.
import "./previewSheet.css";
import { useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { SelectIntent } from "../../lib/reviewselect";
import type { PreviewBackground } from "../../lib/svgbackground";
import { clampStageZoom } from "../../lib/svgBuilder/stagezoom";
import { fitZoom, sheetLayout } from "../../lib/svgsheet";
import { useStageNavigation } from "../../svgBuilder/useStageNavigation";
import SheetBoard from "./SheetBoard";
import type { CellPlace } from "./SheetFrame";
import SheetHead, { type MarksWords } from "./SheetHead";
import type { SheetStore } from "./sheetstore";
import type { ToolsPlace } from "./SheetToolbar";
import { useSheetKeys } from "./useSheetKeys";
import { useSheetPlace } from "./useSheetPlace";
import { useViewSize } from "./useSheetView";

export interface PreviewSheetProps {
  /** Starts every test id: "svg-sheet", "upload-sheet", "stock-sheet". */
  ids: string;
  store: SheetStore;
  /** The tab is the one shown. */
  active: boolean;
  /** The ids of the icons, in the list's order. */
  list: readonly string[];
  checked: readonly string[];
  activeId: string | null;
  bg: PreviewBackground;
  /** Width / height of an icon's box. */
  ratio?: number;
  /** What the list has and the sheet leaves out; "" = nothing. */
  hidden?: string;
  marks: MarksWords;
  /** A dialog of the tab is open. */
  covered: () => boolean;
  setActive: (id: string) => void;
  select: (id: string, intent: SelectIntent) => void;
  /** Double-click. */
  open: (id: string) => void;
  /** Enter, where the list has nothing for it. */
  enter?: (id: string) => void;
  /** One icon, with its key: a memoized component, so that the rest stays untouched when one changes. */
  cell: (index: number, place: CellPlace) => ReactElement;
  tools: (index: number, place: ToolsPlace) => ReactNode;
  /** What is seen, and how to move. */
  foot: ReactNode;
}

/** Mounted only while the store says open. */
export default function PreviewSheet(s: PreviewSheetProps) {
  const popup = useRef<HTMLElement | null>(null), canvas = useRef<HTMLDivElement | null>(null);
  const { size, gap } = s.store.usePrefs(), { ratio = 1, hidden = "", ids } = s, count = s.list.length;
  const [zoom, zoomTo] = useState(1);
  const setZoom = (next: number) => zoomTo(clampStageZoom(next));
  useSheetPlace(popup, s.active);
  const view = useViewSize(canvas);
  const layout = useMemo(() => sheetLayout(count, view, { size, gap, ratio }), [count, view, size, gap, ratio]);
  useStageNavigation(canvas, zoom, setZoom);
  useSheetKeys({ ids: s.list, columns: layout.columns, activeId: s.activeId, setActive: s.setActive, covered: s.covered, enter: s.enter, close: () => s.store.setOpen(false) }, s.active);
  return (
    <section ref={popup} className="svg-sheet" role="dialog" aria-label="Small preview" data-testid={ids}>
      <SheetHead ids={ids} store={s.store} count={count} hidden={hidden} marks={s.marks} zoom={zoom} setZoom={setZoom} onFit={() => setZoom(fitZoom(layout, view))} />
      <div className="svg-sheet-canvas" ref={canvas} data-testid={`${ids}-canvas`}>
        {count === 0 ? <Empty ids={ids} hidden={hidden} /> : <SheetBoard s={s} layout={layout} zoom={zoom} height={view.height} canvas={canvas} />}
      </div>
      <footer className="svg-sheet-foot">{s.foot}</footer>
    </section>
  );
}

function Empty({ ids, hidden }: { ids: string; hidden: string }) {
  return <p className="svg-empty" data-testid={`${ids}-empty`}>No icon to show here{hidden === "" ? " — nothing matches the list's filters." : ` (${hidden}).`}</p>;
}
