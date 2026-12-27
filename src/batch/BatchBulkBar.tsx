// BatchBulkBar.tsx — bulk bar for Batch folders + review (approved/declined/warning)
// Reuses ZoomSliderBase, backward compatible with old tests

import type { CheckState } from "../lib/reviewselect";
import ZoomSliderBase from "../ui/ZoomSliderBase";
import type { BatchReviewStatus } from "../lib/statefile";
import SelectionControls from "../ui/SelectionControls";
import GetDataButton from "../ui/GetDataButton";
import type { DataRow } from "../lib/getdata";

export interface BatchBulkBarProps {
  header: CheckState;
  checkedCount: number;
  visibleCount: number;
  totalCount: number;
  hiddenCount: number;
  affectedCount: number;
  thumb: number;
  selectedCount: number;
  reviewCounts?: { approved: number; declined: number; warning: number; pending: number };
  decidableCount?: number;
  approvedSelectedCount?: number;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  onThumb: (px: number) => void;
  onSplit: () => void;
  onPreview?: () => void;
  onRegenerate?: () => void;
  /** The selected rows for "Get data" (read only when the button is pressed). */
  getData?: () => readonly DataRow[];
  onDecide?: (review: BatchReviewStatus) => void;
  canSplit: boolean;
  canPreview?: boolean;
  canRegenerate?: boolean;
  previewing?: boolean;
}

function Notes(p: BatchBulkBarProps) {
  const rc = p.reviewCounts;
  return (
    <>
      {p.hiddenCount > 0 && <span className="svg-scope-copy warn" data-testid="batch-hidden">{p.hiddenCount} checked but hidden by filters</span>}
      {rc && <ReviewCounts rc={rc} />}
    </>
  );
}

function ReviewCounts({ rc }: { rc: NonNullable<BatchBulkBarProps["reviewCounts"]> }) {
  return (
    <>
      <span className="svg-divider" aria-hidden="true" />
      <span className="text-xs text-slate-400" data-testid="batch-review-counts">
        <span className="text-emerald-300">{rc.approved} approved</span> · <span className="text-amber-300">{rc.warning} warning</span> · <span className="text-slate-400">{rc.pending} pending</span> · <span className="text-rose-300">{rc.declined} declined</span>
      </span>
    </>
  );
}

function splitLabel(p: BatchBulkBarProps, approvedSel: number): string {
  return p.reviewCounts ? `▶ Split approved (${approvedSel})` : `Split selected (${p.selectedCount})`;
}

function PreviewBtns(p: BatchBulkBarProps) {
  return (
    <>
      {p.onPreview && (
        <button type="button" className="svg-btn" data-testid="batch-preview" disabled={p.canPreview === false} onClick={p.onPreview}>
          {p.previewing ? "◍ Previewing…" : "◉ Preview splits"}
        </button>
      )}
      {p.onRegenerate && (
        <button type="button" className="svg-btn" data-testid="batch-regenerate" disabled={p.canRegenerate === false} onClick={p.onRegenerate}>
          ↺ Regenerate splits
        </button>
      )}
    </>
  );
}

function ReviewBtns({ decidable, onDecide }: { decidable: number; onDecide?: (r: BatchReviewStatus) => void }) {
  if (!onDecide) return null;
  return (
    <>
      <button type="button" className="svg-btn warning" data-testid="batch-warning-selected" disabled={decidable === 0} onClick={() => onDecide("warning")}>⚠ Warning selected</button>
      <button type="button" className="svg-btn success" data-testid="batch-approve-selected" disabled={decidable === 0} onClick={() => onDecide("approved")}>✓ Approve selected</button>
      <button type="button" className="svg-btn danger" data-testid="batch-decline-selected" disabled={decidable === 0} onClick={() => onDecide("declined")}>✕ Decline selected</button>
    </>
  );
}

function ZoomAndTotal(p: BatchBulkBarProps) {
  return (
    <>
      <div className="svg-zoom" data-testid="batch-zoom"><ZoomSliderBase id="batch-thumb" testid="batch-thumb" value={p.thumb} onChange={p.onThumb} /></div>
      <span className="svg-divider" aria-hidden="true" />
      <span className="text-xs text-slate-400" data-testid="batch-total">{p.totalCount} total</span>
    </>
  );
}

function Right(p: BatchBulkBarProps) {
  const decidable = p.decidableCount ?? p.checkedCount;
  const approvedSel = p.approvedSelectedCount ?? p.selectedCount;
  const showReview = !!p.reviewCounts && !!p.onDecide;
  return (
    <>
      <ZoomAndTotal {...p} />
      {p.getData && <GetDataButton testid="batch" count={p.selectedCount} rows={p.getData} />}
      <PreviewBtns {...p} />
      {showReview && <ReviewBtns decidable={decidable} onDecide={p.onDecide} />}
      <button type="button" className="svg-btn primary" data-testid="batch-process" disabled={!p.canSplit} onClick={p.onSplit}>{splitLabel(p, approvedSel)}</button>
    </>
  );
}

export default function BatchBulkBar(p: BatchBulkBarProps) {
  return (
    <div className="svg-bulk" data-testid="batch-bulk">
      <SelectionControls prefix="batch" header={p.header} checkedCount={p.checkedCount} scope={`${p.visibleCount} visible images`} checkAllLabel="Select all visible images" selectLabel="Select visible"
        onToggleAll={p.onToggleAll} onSelectVisible={p.onSelectVisible} onInvert={p.onInvert} onDeselectAll={p.onDeselectAll} notes={<Notes {...p} />} />
      <div className="svg-bulk-right"><Right {...p} /></div>
    </div>
  );
}
