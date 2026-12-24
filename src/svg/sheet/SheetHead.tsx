// SheetHead.tsx — the small preview's own bar (2026-12-24): the icon size, the gap, guides and status marks, and the
// SVG builder's zoom buttons. Background, stroke and every bulk action stay in the pinned bar above it (RULE 10).
import { GAP_MAX, ICON_MAX, ICON_MIN, ICON_SIZES } from "../../lib/svgsheet";
import DraftNumberInput from "../../ui/DraftNumberInput";
import { patchSheetPrefs, setSheetOpen, useSheetPrefs } from "./sheetstore";

export interface SheetHeadProps { count: number; hidden: string; zoom: number; setZoom: (zoom: number) => void; onFit: () => void }

export default function SheetHead({ count, hidden, zoom, setZoom, onFit }: SheetHeadProps) {
  return (
    <header className="svg-sheet-head">
      <h2>SMALL PREVIEW</h2>
      <span className="svg-sheet-count" data-testid="svg-sheet-count">{count} icon{count === 1 ? "" : "s"}</span>
      {hidden !== "" && <span className="svg-scope-copy" data-testid="svg-sheet-hidden">{hidden}</span>}
      <span className="svg-divider" aria-hidden="true" />
      <SizeFields />
      <Switches />
      <ZoomButtons zoom={zoom} setZoom={setZoom} onFit={onFit} />
      <button type="button" className="svg-btn" data-testid="svg-sheet-close" title="Back to the list (Esc)" onClick={() => setSheetOpen(false)}>✕ Close</button>
    </header>
  );
}

function SizeFields() {
  const { size, gap } = useSheetPrefs();
  return (
    <div className="svg-sheet-size">
      <span className="svg-sheet-label">ICON SIZE</span>
      {ICON_SIZES.map((px) => (
        <button key={px} type="button" className={`svg-btn tiny${px === size ? " primary" : ""}`} data-testid={`svg-sheet-size-${px}`} aria-pressed={px === size}
          title={`${px} × ${px} px`} onClick={() => patchSheetPrefs({ size: px })}>{px}</button>
      ))}
      <DraftNumberInput value={size} testid="svg-sheet-size" label="Icon size in px" min={ICON_MIN} max={ICON_MAX} step={1}
        onCommit={(px) => { if (px !== null) patchSheetPrefs({ size: px }); }} />
      <span aria-hidden="true">px</span>
      <label className="svg-sheet-label" htmlFor="svg-sheet-gap">GAP</label>
      <input id="svg-sheet-gap" data-testid="svg-sheet-gap" type="range" min={0} max={GAP_MAX} step={2} value={gap} title={`${gap} px between the icons`}
        onChange={(e) => patchSheetPrefs({ gap: Number(e.target.value) })} />
    </div>
  );
}

function Switches() {
  const { guides, marks } = useSheetPrefs();
  return (
    <>
      <button type="button" className={`svg-btn tiny${guides ? " primary" : ""}`} data-testid="svg-sheet-guides" aria-pressed={guides}
        title="Show the box of every icon" onClick={() => patchSheetPrefs({ guides: !guides })}>▦ Guides</button>
      <button type="button" className={`svg-btn tiny${marks ? " primary" : ""}`} data-testid="svg-sheet-marks" aria-pressed={marks}
        title="Show each icon's review status as a small dot" onClick={() => patchSheetPrefs({ marks: !marks })}>● Status</button>
    </>
  );
}

function ZoomButtons({ zoom, setZoom, onFit }: Pick<SheetHeadProps, "zoom" | "setZoom" | "onFit">) {
  return (
    <div className="svg-sheet-zoom" aria-label="Sheet zoom">
      <button type="button" className="svg-btn tiny" data-testid="svg-sheet-zoom-out" aria-label="Zoom out" onClick={() => setZoom(zoom - 0.1)}>−</button>
      <output className="svg-sheet-zoom-value" data-testid="svg-sheet-zoom" title="Ctrl + wheel zooms at the pointer; hold the middle button to move the sheet">{Math.round(zoom * 100)}%</output>
      <button type="button" className="svg-btn tiny" data-testid="svg-sheet-zoom-in" aria-label="Zoom in" onClick={() => setZoom(zoom + 0.1)}>+</button>
      <button type="button" className="svg-btn tiny" data-testid="svg-sheet-fit" title="Fit: the whole sheet" onClick={onFit}>⤢</button>
      <button type="button" className={`svg-btn tiny${zoom === 1 ? " primary" : ""}`} data-testid="svg-sheet-zoom-1" title="Actual size: the icons exactly as large as chosen" onClick={() => setZoom(1)}>1:1</button>
    </div>
  );
}
