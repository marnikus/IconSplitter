// SheetHead.tsx — the small preview's own bar (2026-12-24): the icon size, the gap, guides and marks, and the SVG
// builder's zoom buttons. Background, stroke and every bulk action stay in the pinned bar above it (RULE 10).
import { GAP_MAX } from "../../lib/svgsheet";
import DraftNumberInput from "../DraftNumberInput";
import type { SheetStore } from "./sheetstore";

/** The switch of the small dots: its word and what it says. */
export interface MarksWords { label: string; title: string }

export interface SheetHeadProps {
  /** Starts every test id of this sheet. */
  ids: string;
  store: SheetStore;
  count: number;
  hidden: string;
  marks: MarksWords;
  zoom: number;
  setZoom: (zoom: number) => void;
  onFit: () => void;
}

export default function SheetHead({ ids, store, count, hidden, marks, zoom, setZoom, onFit }: SheetHeadProps) {
  return (
    <header className="svg-sheet-head">
      <h2>SMALL PREVIEW</h2>
      <span className="svg-sheet-count" data-testid={`${ids}-count`}>{count} icon{count === 1 ? "" : "s"}</span>
      {hidden !== "" && <span className="svg-scope-copy" data-testid={`${ids}-hidden`}>{hidden}</span>}
      <span className="svg-divider" aria-hidden="true" />
      <SizeFields ids={ids} store={store} />
      <Switches ids={ids} store={store} marks={marks} />
      <ZoomButtons ids={ids} zoom={zoom} setZoom={setZoom} onFit={onFit} />
      <button type="button" className="svg-btn" data-testid={`${ids}-close`} title="Back to the list (Esc)" onClick={() => store.setOpen(false)}>✕ Close</button>
    </header>
  );
}

function SizeFields({ ids, store }: Pick<SheetHeadProps, "ids" | "store">) {
  const { size, gap } = store.usePrefs(), { quick, min, max } = store.sizes;
  return (
    <div className="svg-sheet-size">
      <span className="svg-sheet-label">ICON SIZE</span>
      {quick.map((px) => (
        <button key={px} type="button" className={`svg-btn tiny${px === size ? " primary" : ""}`} data-testid={`${ids}-size-${px}`} aria-pressed={px === size}
          title={`${px} px`} onClick={() => store.patch({ size: px })}>{px}</button>
      ))}
      <DraftNumberInput value={size} testid={`${ids}-size`} label="Icon size in px" min={min} max={max} step={1}
        onCommit={(px) => { if (px !== null) store.patch({ size: px }); }} />
      <span aria-hidden="true">px</span>
      <label className="svg-sheet-label" htmlFor={`${ids}-gap`}>GAP</label>
      <input id={`${ids}-gap`} data-testid={`${ids}-gap`} type="range" min={0} max={GAP_MAX} step={2} value={gap} title={`${gap} px between the icons`}
        onChange={(e) => store.patch({ gap: Number(e.target.value) })} />
    </div>
  );
}

function Switches({ ids, store, marks: words }: Pick<SheetHeadProps, "ids" | "store" | "marks">) {
  const { guides, marks } = store.usePrefs();
  return (
    <>
      <button type="button" className={`svg-btn tiny${guides ? " primary" : ""}`} data-testid={`${ids}-guides`} aria-pressed={guides}
        title="Show the box of every icon" onClick={() => store.patch({ guides: !guides })}>▦ Guides</button>
      <button type="button" className={`svg-btn tiny${marks ? " primary" : ""}`} data-testid={`${ids}-marks`} aria-pressed={marks}
        title={words.title} onClick={() => store.patch({ marks: !marks })}>● {words.label}</button>
    </>
  );
}

function ZoomButtons({ ids, zoom, setZoom, onFit }: Pick<SheetHeadProps, "ids" | "zoom" | "setZoom" | "onFit">) {
  return (
    <div className="svg-sheet-zoom" aria-label="Sheet zoom">
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-zoom-out`} aria-label="Zoom out" onClick={() => setZoom(zoom - 0.1)}>−</button>
      <output className="svg-sheet-zoom-value" data-testid={`${ids}-zoom`} title="Ctrl + wheel zooms at the pointer; hold the middle button to move the sheet">{Math.round(zoom * 100)}%</output>
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-zoom-in`} aria-label="Zoom in" onClick={() => setZoom(zoom + 0.1)}>+</button>
      <button type="button" className="svg-btn tiny" data-testid={`${ids}-fit`} title="Fit: the whole sheet" onClick={onFit}>⤢</button>
      <button type="button" className={`svg-btn tiny${zoom === 1 ? " primary" : ""}`} data-testid={`${ids}-zoom-1`} title="Actual size: the icons exactly as large as chosen" onClick={() => setZoom(1)}>1:1</button>
    </div>
  );
}
