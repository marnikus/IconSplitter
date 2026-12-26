// UploadBulkBar.tsx — the bulk bar of the "SVG to upload" tab (design §4.1/
// §6): the header checkbox with an indeterminate state, the selection scope,
// the PREVIEW settings (thumbnail zoom, the frame background), the export
// STROKE width (Generate SVG's PreviewStroke control, here the ONE strokePx of
// the export defaults — 2026-10-19, RULE 10) with the global Export settings button beside
// them (the reference puts the tools here, not in the provider card), the live
// progress line, and the bulk controls: Reset to inherited (clears the
// selection's own general pins — never a decoration, never a default, 2026-10-21),
// Generate metadata, Regenerate metadata, Export selected, Download all (the
// selection's committed packages into one folder the user picks, 2026-10-08),
// and Cancel while a run is in flight. Every bulk action applies to the
// SELECTION only.

import type { PreviewBackground } from "../lib/svgbackground";
import PreviewStroke from "../svg/PreviewStroke";
import { clampZoom, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, zoomLabel } from "../lib/zoom";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import UploadRowBadgeApply from "./UploadRowBadgeApply";
import InvertButton from "../ui/InvertButton";
import RandomSelectControl from "../ui/RandomSelectControl";
import PreviewBgPicker from "../ui/PreviewBgPicker";

import GetDataButton from "../ui/GetDataButton";
import SheetToggle from "../ui/sheet/SheetToggle";
import { UPLOAD_SHEET } from "./sheet/uploadsheetstore";
import SaveToDbButton from "../library/SaveToDbButton";
import type { DataRow } from "../lib/getdata";

export interface UploadBulkBarProps {
  header: "none" | "some" | "all";
  checkedCount: number;
  /** The selected rows for "Get data" (read only when the button is pressed). */
  getData?: () => readonly DataRow[];
  visibleCount: number;
  totalCount: number;
  thumb: number;
  bg: PreviewBackground;
  /** The export stroke width (the defaults' strokePx); null = default, each file's own widths. */
  stroke: number | null;
  progress: { done: number; total: number } | null;
  runningMeta: number;
  runningExport: number;
  downloading?: boolean;
  /** The run in flight is 🗄 Save to DB (it counts as runningExport). */
  savingToDb?: boolean;
  /** How many checked icons still have no metadata (the Generate paid-call count). */
  metaNeeded: number;
  /** How many checked icons have metadata text available to replace. */
  metaRegenerateCount: number;
  metaAcceptCount: number;
  metaAcceptBusy: boolean;
  /** How many committed files the checked icons would download (2026-10-08). */
  downloadFiles: number;
  /** How many checked icons pin at least one general setting in their own dialog. */
  overriddenCount: number;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onSelectRandom: (count: number) => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  onThumb: (px: number) => void;
  onBg: (bg: PreviewBackground) => void;
  onStroke: (px: number | null) => void;
  onSettings: () => void;
  onResetSettings: () => void;
  onMetadata: () => void;
  onRegenerateMetadata: () => void;
  onAcceptMetadata: () => void;
  onRenameSelected?: () => void;
  onExport: () => void;
  onSaveToDb: () => void;
  onDownload: () => void;
  /** Declines the checked items in Generate SVG — they leave this list. */
  onRemove: () => void;
  onCancel: () => void;
  rowBadges: RowBadgeState;
  checkedIds: string[];
  onApplyRowBadge: (ids: string[], badgeId: string) => void;
}

const STROKE_TITLE = "Export stroke width in px, written on every visible stroke of every icon (the live previews show it). default = each SVG keeps its own widths.";

export default function UploadBulkBar(p: UploadBulkBarProps) {
  return (
    <div className="svg-bulk" data-testid="upload-bulk">
      <BulkLeft p={p} />
      <BulkRight p={p} />
    </div>
  );
}

/** The selection half: header checkbox, counts, scope, select/deselect. */
function BulkLeft({ p }: { p: UploadBulkBarProps }) {
  return (
    <div className="svg-bulk-left">
      <input type="checkbox" data-testid="upload-check-all" aria-label="Select all visible icons"
        checked={p.header === "all"} onChange={(e) => p.onToggleAll(e.target.checked)}
        ref={(el) => { if (el) el.indeterminate = p.header === "some"; }} />
      <span className="svg-selected-copy" data-testid="upload-selected-count">{p.checkedCount} selected</span>
      <span className="svg-scope-copy" data-testid="upload-scope">across {p.visibleCount} approved SVGs</span>
      <span className="svg-divider" aria-hidden="true" />
      <button type="button" className="svg-btn" data-testid="upload-select-visible" onClick={p.onSelectVisible}>Select all visible</button>
      <InvertButton prefix="upload" onClick={p.onInvert} />
      <RandomSelectControl prefix="upload" checkedCount={p.checkedCount} totalCount={p.totalCount} onSelect={p.onSelectRandom} />
      <button type="button" className="svg-btn" data-testid="upload-deselect" onClick={p.onDeselectAll}>Deselect all</button>
    </div>
  );
}

/** The action half: preview settings, progress, cancel and five bulk actions. */
function BulkRight({ p }: { p: UploadBulkBarProps }) {
  const running = p.runningMeta + p.runningExport + Number(p.downloading === true);
  return (
    <div className="svg-bulk-right" data-testid="upload-bulk-right">
      <PreviewBgPicker prefix="upload" bg={p.bg} onBg={p.onBg} />
      <span className="svg-divider" aria-hidden="true" />
      <PreviewStroke stroke={p.stroke} onStroke={p.onStroke} idPrefix="upload" title={STROKE_TITLE} />
      <span className="svg-divider" aria-hidden="true" />
      <Zoom thumb={p.thumb} onThumb={p.onThumb} />
      <SheetToggle store={UPLOAD_SHEET} testid="upload-sheet-toggle" title="All rows of this list side by side, small, as they will be exported — for a quick check" />
      <button type="button" className="svg-btn" data-testid="upload-settings-open" onClick={p.onSettings}>
        ⚙ Export settings…
      </button>
      {p.getData && <GetDataButton testid="upload" count={p.checkedCount} rows={p.getData} />}
      <UploadRowBadgeApply state={p.rowBadges} ids={p.checkedIds} onApply={p.onApplyRowBadge} />
      <span className="svg-divider" aria-hidden="true" />
      <Progress p={p} running={running} />
      {running > 0 && (
        <button type="button" className="svg-btn" data-testid="upload-cancel-run" onClick={p.onCancel}>Cancel run</button>
      )}
      <BulkActions p={p} />
    </div>
  );
}

function RenameSelectedButton({ p }: { p: UploadBulkBarProps }) {
  if (!p.onRenameSelected) return null;
  return (
    <button type="button" className="svg-btn" data-testid="upload-rename-selected"
      disabled={p.checkedCount === 0 || p.metaAcceptBusy} onClick={p.onRenameSelected}
      title="Rename exported files of selected icons from Title + Description (keeps ID and working name unchanged)">
      ✎ Rename for upload ({p.checkedCount})</button>
  );
}

/** The five bulk actions, every one on the SELECTION only. */
function BulkActions({ p }: { p: UploadBulkBarProps }) {
  return (
    <>
      <button type="button" className="svg-btn" data-testid="upload-reset-settings"
        disabled={p.overriddenCount === 0} onClick={p.onResetSettings}
        title={p.overriddenCount === 0
          ? "No checked icon pins a local setting — they already follow the global defaults, and decorations are never reset here"
          : `Drops the local settings the ${p.overriddenCount} checked icon${p.overriddenCount === 1 ? "" : "s"} pinned in their own dialogs so they follow the global defaults again — ONE undoable step; Shadow, corner badge, size guide and the global defaults are never touched`}>
        ↺ Reset to inherited ({p.overriddenCount})</button>
      <MetadataActions p={p} />
      <button type="button" className="svg-btn success" data-testid="upload-meta-accept-selected"
        disabled={p.metaAcceptCount === 0 || p.metaAcceptBusy} onClick={p.onAcceptMetadata}
        title="Accept existing metadata for selected icons only; invalid drafts stay unaccepted. No AI requests.">
        ✓ Accept metadata ({p.metaAcceptCount})</button>
      <RenameSelectedButton p={p} />
      <button type="button" className="svg-btn primary" data-testid="upload-export-selected"
        disabled={p.checkedCount === 0} onClick={p.onExport}>⇪ Export selected</button>
      <SaveToDbButton className="svg-btn" testid="upload-save-db" count={p.checkedCount} what="icon" onSave={p.onSaveToDb} />
      <button type="button" className="svg-btn" data-testid="upload-download-selected"
        disabled={p.checkedCount === 0} onClick={p.onDownload}
        title={p.checkedCount === 0
          ? "Select icons first"
          : "Copies every committed SVG, JPG and EPS of the selection into one folder you choose — nothing is overwritten"}>
        ⤓ Download all ({p.downloadFiles} file{p.downloadFiles === 1 ? "" : "s"})</button>
      <RemoveSelectedButton p={p} />
    </>
  );
}

function RemoveSelectedButton({ p }: { p: UploadBulkBarProps }) {
  return <button type="button" className="svg-btn danger" data-testid="upload-remove-selected"
    disabled={p.checkedCount === 0} onClick={p.onRemove}
    title="Remove the checked icons from this list: declines them in Generate SVG (Undo brings them back)">🗑 Remove selected</button>;
}

/** Only these buttons can request paid metadata, behind the existing confirmation. */
function MetadataActions({ p }: { p: UploadBulkBarProps }) {
  return (
    <>
      <button type="button" className="svg-btn" data-testid="upload-meta-selected"
        disabled={p.checkedCount === 0} onClick={p.onMetadata}
        title={p.checkedCount === 0
          ? "Select icons first"
          : `${p.metaNeeded} of ${p.checkedCount} selected still need metadata — one paid request each`}>
        ✦ Generate metadata ({p.metaNeeded})</button>
      <button type="button" className="svg-btn" data-testid="upload-meta-regenerate-selected"
        disabled={p.metaRegenerateCount === 0} onClick={p.onRegenerateMetadata}
        title={p.metaRegenerateCount === 0
          ? "Select icons with existing metadata first"
          : `${p.metaRegenerateCount} of ${p.checkedCount} selected already have metadata — one replacement request each`}>
        ↻ Regenerate metadata ({p.metaRegenerateCount})</button>
    </>
  );
}

/** The ONE zoom value (display-only — never the output scale, design §2.12). */
function Zoom({ thumb, onThumb }: { thumb: number; onThumb: (px: number) => void }) {
  return (
    <div className="svg-zoom">
      <label htmlFor="upload-thumb">ZOOM</label>
      <span aria-hidden="true">{ZOOM_MIN}</span>
      <input id="upload-thumb" data-testid="upload-thumb" type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={ZOOM_STEP}
        value={thumb} aria-label="Thumbnail maximum height"
        onChange={(e) => onThumb(clampZoom(Number(e.target.value)))} />
      <span aria-hidden="true">{ZOOM_MAX}</span>
      <output className="svg-zoom-value" data-testid="upload-thumb-value" htmlFor="upload-thumb">{zoomLabel(thumb)}</output>
    </div>
  );
}

/** The live progress line while a run is in flight, the selection line otherwise. */
function Progress({ p, running }: { p: UploadBulkBarProps; running: number }) {
  if (p.progress === null || running === 0) {
    return (
      <div className="svg-estimate" data-testid="upload-estimate">
        <strong>{p.checkedCount} icon{p.checkedCount === 1 ? "" : "s"} selected</strong>
        <span>
          ⇪ Export selected generates the missing metadata first ({p.metaNeeded} paid call
          {p.metaNeeded === 1 ? "" : "s"}), then commits every package · the approved source is never touched
        </span>
      </div>
    );
  }
  const kind = p.downloading ? "download" : p.runningMeta > 0 ? "metadata" : p.savingToDb ? "database" : "export";
  return (
    <div className="svg-estimate" data-testid="upload-estimate">
      <strong>{kind} {p.progress.done}/{p.progress.total}</strong>
      <span data-testid="upload-progress">{kind} run in flight — finished results are kept</span>
    </div>
  );
}

