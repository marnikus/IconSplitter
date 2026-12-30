// SvgBulkBar.tsx — the bulk bar of the Generate SVG tab (prompt §2/§15/§16/§17).
// Header checkbox with an indeterminate state, the selected/visible scope,
// select-visible and deselect-all, the two PREVIEW settings (thumbnail zoom and
// the frame background — one control per decision, RULE 10), the preview stroke
// width (PreviewStroke), the estimate line,
// and the four bulk actions: Generate, Regenerate, Approve, Decline. There is
// no "approve visible" action — every bulk operation applies to the SELECTION
// only. Approve/Decline stay disabled until a selected row has a valid SVG.
// While a run is in flight the bar shows the live batch progress and a Cancel that
// keeps everything already saved.

import { memo, type ReactNode } from "react";
import type { PreviewBackground } from "../lib/svgbackground";
import type { ReviewStatus } from "../lib/svgmodel";
import { clampZoom, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, zoomLabel } from "../lib/zoom";
import { costText, fmtTokens } from "../lib/svgusage";
import Elapsed from "./Elapsed";
import PreviewStroke from "./PreviewStroke";
import { SVG_STROKE_SHEET } from "./strokesheet";
import WebModeToggle from "./WebModeToggle";
import SelectionControls from "../ui/SelectionControls";
import EditSettingsButton from "./EditSettingsButton";
import TailCutBar from "./tailcut/TailCutBar";
import type { RunProgress } from "./types";
import PreviewBgPicker from "../ui/PreviewBgPicker";

import GetDataButton from "../ui/GetDataButton";
import type { DataRow } from "../lib/getdata";
import VariantViewSelect from "../ui/VariantViewSelect";
import SheetToggle from "../ui/sheet/SheetToggle";
import { SVG_SHEET } from "./sheet/svgsheetstore";

export interface SvgBulkBarProps {
  /** 🗄 Database (2026-12-28): only what works without a folder — ✓, ✕, the tail cutter and Remove. */
  database?: boolean;
  header: "none" | "some" | "all";
  checkedCount: number;
  /** Checked rows with a valid, existing SVG version. */
  regenerableCount: number;
  /** Requests the selection becomes at the effective per-request size. */
  requestCount: number;
  visibleCount: number;
  decidableCount: number;
  /** Selected rows that can be declined — even before an SVG exists (2026-11-17). */
  declinableCount?: number;
  thumb: number;
  bg: PreviewBackground;
  /** Preview-only stroke width for every row thumbnail; null = each file's own. */
  stroke: number | null;
  model: string;
  totals: { tokens: number | null; cost: number | null; estimated: number | null };
  progress: RunProgress | null;
  running: boolean;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  onThumb: (px: number) => void;
  onBg: (bg: PreviewBackground) => void;
  onStroke: (px: number | null) => void;
  onGenerate: () => void;
  /** The selected rows for "Get data" (read only when the button is pressed). */
  getData?: () => readonly DataRow[];
  onRegenerate: () => void;
  /** AI source regeneration through the image connection (2026-10-16). */
  onImageRegen: () => void;
  /** AI sources sent or awaiting review; the action waits, Stop appears. */
  imageRunning: number;
  /** A run can also be preparing/skipping groups with no request on the wire yet. */
  imageActive?: boolean;
  onImageStop: () => void;
  onDecide: (decision: Exclude<ReviewStatus, "pending">) => void;
  onCancel: () => void;
  /** Take SVGs already sitting in the selected folders into their pairs (2026-11-01). */
  onRegisterExisting: () => void;
  /** Take AI source images already sitting in the selected folders into their pairs (2026-11-02). */
  onRegisterImages: () => void;
  /** Take the selected rows out of the list: their images become declined in Selection V2. */
  onRemove: () => void;
  /** The checked rows' ids, for the tail cutter's approve count. */
  checkedIds: readonly string[];
  onCutTails: () => void;
  onApproveCuts: () => void;
  /** Image styles (2026-11-16): Register styles + the style switch, inside the bar beside the register buttons. */
  styles?: ReactNode;
  /** ⬇ Download (2026-12-05): the selected rows' SVG / AI source image into a folder (svg/download). */
  download?: ReactNode;
  /** 🗄 Database: "Move to group…" for the checked icons (ui/MoveToGroup). */
  groupMove?: ReactNode;
}

function SvgBulkBarView(p: SvgBulkBarProps) {
  return (
    <div className="svg-bulk" data-testid="svg-bulk">
      <BulkLeft p={p} />
      <BulkRight p={p} />
    </div>
  );
}

export default memo(SvgBulkBarView);

function BulkLeft({ p }: { p: SvgBulkBarProps }) {
  return <SelectionControls prefix="svg" header={p.header} checkedCount={p.checkedCount} scope={`${p.visibleCount} ${p.database === true ? "icons" : "approved sources"}`} checkAllLabel="Select all visible sources"
    onToggleAll={p.onToggleAll} onSelectVisible={p.onSelectVisible} onInvert={p.onInvert} onDeselectAll={p.onDeselectAll} />;
}

function BulkRight({ p }: { p: SvgBulkBarProps }) {
  return (
    <div className="svg-bulk-right">
      <PreviewBgPicker prefix="svg" bg={p.bg} onBg={p.onBg} />
      <span className="svg-divider" aria-hidden="true" />
      <PreviewStroke stroke={p.stroke} onStroke={p.onStroke} sheet={SVG_STROKE_SHEET} idPrefix="svg" />
      <EditSettingsButton />
      {p.getData && <GetDataButton testid="svg" count={p.checkedCount} rows={p.getData} />}
      {p.download}
      <span className="svg-divider" aria-hidden="true" />
      <div className="svg-zoom">
        <label htmlFor="svg-thumb">ZOOM</label>
        <span aria-hidden="true">{ZOOM_MIN}</span>
        <input id="svg-thumb" data-testid="svg-thumb" type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP}
          value={p.thumb} aria-label="Thumbnail maximum height"
          onChange={(e) => p.onThumb(clampZoom(Number(e.target.value)))} />
        <span aria-hidden="true">{ZOOM_MAX}</span>
        <output className="svg-zoom-value" data-testid="svg-thumb-value" htmlFor="svg-thumb">{zoomLabel(p.thumb)}</output>
      </div>
      <VariantViewSelect />
      <SheetToggle store={SVG_SHEET} testid="svg-sheet-toggle" title="All icons of this list on one sheet, at the small size you choose — the shown SVG of each, declined ones left out" />
      <span className="svg-divider" aria-hidden="true" />
      {p.database === true ? <>{p.groupMove}<DecideButtons p={p} /></> : <><Estimate p={p} /><BulkActions p={p} /></>}
      <TailCutBar checked={p.checkedIds} onRun={p.onCutTails} onApprove={p.onApproveCuts} />
      <RemoveButton p={p} />
    </div>
  );
}

function BulkActions({ p }: { p: SvgBulkBarProps }) {
  return (
    <>
      {p.running && <button type="button" className="svg-btn" data-testid="svg-cancel-run" onClick={p.onCancel}>Cancel run</button>}
      <WebModeToggle />
      <button type="button" className="svg-btn primary" data-testid="svg-generate-selected"
        disabled={p.checkedCount === 0} onClick={p.onGenerate}>✦ Generate selected</button>
      <RegenerateButton p={p} />
      <RegisterButton p={p} />
      <RegisterImagesButton p={p} />
      <ImageRegenButtons p={p} />
      <button type="button" className="svg-btn warning" data-testid="svg-needs-review-selected"
        disabled={p.decidableCount === 0} onClick={() => p.onDecide("needs-review")}>⚠ Needs review selected</button>
      <DecideButtons p={p} />
      <MarkButtons p={p} />
    </>
  );
}

function DecideButtons({ p }: { p: SvgBulkBarProps }) {
  return (
    <>
      <button type="button" className="svg-btn success" data-testid="svg-approve-selected"
        disabled={p.decidableCount === 0} onClick={() => p.onDecide("approved")}>✓ Approve selected</button>
      <button type="button" className="svg-btn danger" data-testid="svg-decline-selected"
        disabled={(p.declinableCount ?? p.decidableCount) === 0} onClick={() => p.onDecide("declined")}>✕ Decline selected</button>
    </>
  );
}

function RemoveButton({ p }: { p: SvgBulkBarProps }) {
  return <button type="button" className="svg-btn danger" data-testid="svg-remove-selected" disabled={p.checkedCount === 0}
    title={p.database === true ? "Remove the selected icons from this list and from the database (Undo brings them back)"
      : "Remove the selected images from this list: they become declined in Selection V2 (Undo brings them back)"}
    onClick={p.onRemove}>🗑 Remove selected</button>;
}

/** The marks for a selection: polished by an AI (look again), and the two "must be regenerated" ones. */
function MarkButtons({ p }: { p: SvgBulkBarProps }) {
  const off = p.decidableCount === 0;
  return (
    <>
      <button type="button" className="svg-btn ai-polished" data-testid="svg-ai-polished-selected"
        disabled={off} onClick={() => p.onDecide("ai-polished")}
        title="Mark the selected SVGs: polished from AI — look at them again before approving">✨ Polished — re-review</button>
      <button type="button" className="svg-btn regen-overlaps" data-testid="svg-regen-overlaps-selected"
        disabled={off} onClick={() => p.onDecide("regen-overlaps")}
        title="Mark the selected SVGs: regenerate — shapes overlap">⧉ Regen overlaps</button>
      <button type="button" className="svg-btn regen-geometry" data-testid="svg-regen-geometry-selected"
        disabled={off} onClick={() => p.onDecide("regen-geometry")}
        title="Mark the selected SVGs: regenerate — wrong geometry">△ Regen geometry</button>
    </>
  );
}

function RegenerateButton({ p }: { p: SvgBulkBarProps }) {
  const title = p.regenerableCount === 0
    ? "Select sources with a valid existing SVG first"
    : `${p.regenerableCount} of ${p.checkedCount} selected sources have a valid existing SVG; only those will be regenerated`;
  return (
    <button type="button" className="svg-btn" data-testid="svg-regenerate-selected"
      disabled={p.regenerableCount === 0} onClick={p.onRegenerate} title={title}>
      ↻ Regenerate selected ({p.regenerableCount})</button>
  );
}

/**
 * SVGs that are already in the folder but not in the pair's history — an earlier
 * build's output, another tool's file, a hand edit. One click reads every selected
 * folder, records what it finds as versions and shows the newest one.
 */
function RegisterButton({ p }: { p: SvgBulkBarProps }) {
  const title = p.checkedCount === 0
    ? "Select the items whose folders should be checked"
    : `Look in ${p.checkedCount} selected folder(s) for SVGs the app has not recorded yet; the newest becomes the shown version`;
  return (
    <button type="button" className="svg-btn" data-testid="svg-register-existing"
      disabled={p.checkedCount === 0} onClick={p.onRegisterExisting} title={title}>
      ⤓ Register existing SVGs ({p.checkedCount})</button>
  );
}

/**
 * AI source images that are already in the folder but not in the pair's image
 * history — an older build's output, the original before a split, a copy. One
 * click reads every selected folder and makes the newest NUMBERED file main.
 */
function RegisterImagesButton({ p }: { p: SvgBulkBarProps }) {
  const title = p.checkedCount === 0
    ? "Select the items whose folders should be checked"
    : `Look in ${p.checkedCount} selected folder(s) for AI source images the app has not recorded yet; the newest numbered one becomes the main image`;
  return (<>
    <button type="button" className="svg-btn" data-testid="svg-register-images"
      disabled={p.checkedCount === 0} onClick={p.onRegisterImages} title={title}>
      ⤓ Register AI sources ({p.checkedCount})</button>
    {p.styles /* ◐ Register styles + the style switch, right after (2026-11-16) */}
  </>);
}

/** One image batch at a time: while it runs the action waits and Stop sends nothing new (RULE 7). */
function ImageRegenButtons({ p }: { p: SvgBulkBarProps }) {
  const running = p.imageActive === true || p.imageRunning > 0;
  return (
    <>
      {running && <button type="button" className="svg-btn" data-testid="svg-img-stop" onClick={p.onImageStop}
        title="Send no further image requests; sent composites can still finish and need review">■ Stop images{p.imageRunning > 0 ? ` (${p.imageRunning} left)` : ""}</button>}
      <button type="button" className="svg-btn" data-testid="svg-bulk-image-regen" disabled={p.checkedCount === 0 || running}
        title={running ? "AI sources are being regenerated — wait for them or stop them" : "Regenerate the AI source image via the image connection"}
        onClick={p.onImageRegen}>◍ Regenerate image ({p.checkedCount})</button>
    </>
  );
}

/** The estimate line doubles as the live batch counter while a run is in flight. */
function Estimate({ p }: { p: SvgBulkBarProps }) {
  const cost = costText({ reported: p.totals.cost, estimated: p.totals.estimated });
  return (
    <div className="svg-estimate" data-testid="svg-estimate">
      <strong>{p.checkedCount} images · {p.requestCount} request(s) · {p.model}</strong>
      {p.progress === null
        ? <span>visible usage {fmtTokens(p.totals.tokens)} tokens · {cost}</span>
        : <span data-testid="svg-batch-progress">request {p.progress.index}/{p.progress.batches} · {p.progress.saved} saved · {p.progress.failed} failed · {p.progress.missing} missing · <Elapsed startedAt={p.progress.startedAt} running={p.running} testid="svg-bulk-elapsed" /></span>}
    </div>
  );
}

