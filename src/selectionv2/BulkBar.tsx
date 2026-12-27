// BulkBar.tsx — the bulk review bar (spec V2 §5/§6): header checkbox with an
// indeterminate state, the selected/visible scope, select-visible and
// deselect-all, the thumbnail zoom slider, and the three bulk actions.
//
// Every action applies to the SELECTION only — there is no "visible list"
// action, so a bulk operation can never touch a row the user did not select.
// Each button carries its count and arms before applying, so the number of
// affected items is visible before anything is written, and each press is ONE
// undoable action.

import { useEffect, useState } from "react";
import type { CheckState } from "../lib/reviewselect";
import type { Decision } from "../lib/reviewfilter";
import ZoomSlider from "./ZoomSlider";
import SelectionControls from "../ui/SelectionControls";
import GetDataButton from "../ui/GetDataButton";
import type { DataRow } from "../lib/getdata";

export type BulkAction = "approve" | "decline" | "reset";

export interface BulkBarProps {
  header: CheckState;
  checkedCount: number;
  affectedCount: number;
  blockedCount: number;
  hiddenCount: number;
  visibleCount: number;
  thumb: number;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  onThumb: (px: number) => void;
  onDecide: (decision: Decision) => void;
  onReset: () => void;
  onArmedChange?: (armed: boolean) => void;
  /** The selected rows for "Get data" (read only when the button is pressed). */
  getData?: () => readonly DataRow[];
}

interface ActionSpec {
  action: BulkAction;
  label: string;
  /** Glyph-free name for assistive tech. */
  name: string;
  confirm: string;
  cls: string;
}

const ACTIONS: ActionSpec[] = [
  { action: "approve", label: "✓ Approve selected", name: "Approve selected", confirm: "Confirm approve", cls: " success" },
  { action: "decline", label: "✕ Decline selected", name: "Decline selected", confirm: "Confirm decline", cls: " danger" },
  { action: "reset", label: "↺ Reset selected", name: "Reset selected to pending", confirm: "Confirm reset", cls: "" },
];

export default function BulkBar(p: BulkBarProps) {
  const [armed, setArmed] = useState<BulkAction | null>(null);
  const onArmedChange = p.onArmedChange;
  useEscape(() => setArmed(null), armed !== null);
  useEffect(() => {
    onArmedChange?.(armed !== null);
    return () => onArmedChange?.(false);
  }, [armed, onArmedChange]);
  return (
    <div className="v2-bulk" data-testid="v2-bulk">
      <BulkLeft p={p} />
      <div className="v2-bulk-right">
        <ZoomSlider value={p.thumb} onChange={p.onThumb} />
        <span className="v2-divider" aria-hidden="true" />
        {p.getData && <GetDataButton testid="v2" count={p.checkedCount} rows={p.getData} />}
        {armed && (
          <button type="button" className="v2-btn ghost" data-testid="v2-cancel-bulk" onClick={() => setArmed(null)}>
            Cancel
          </button>
        )}
        {ACTIONS.map((a) => (
          <BulkBtn key={a.action} spec={a} count={p.affectedCount} armed={armed} setArmed={setArmed} run={() => runAction(p, a.action)} />
        ))}
      </div>
    </div>
  );
}

function runAction(p: BulkBarProps, action: BulkAction): void {
  if (action === "approve") p.onDecide("approved");
  else if (action === "decline") p.onDecide("declined");
  else p.onReset();
}

function BulkLeft({ p }: { p: BulkBarProps }) {
  const notes = (
    <>
      {p.blockedCount > 0 && (
        <span className="v2-scope-copy warn" data-testid="v2-blocked">{p.blockedCount} checked pair{p.blockedCount === 1 ? "" : "s"} incomplete — never approved</span>
      )}
      {p.hiddenCount > 0 && (
        <span className="v2-scope-copy warn" data-testid="v2-hidden">{p.hiddenCount} checked but hidden by filters</span>
      )}
    </>
  );
  return <SelectionControls prefix="v2" look="v2" header={p.header} checkedCount={p.checkedCount} scope={`${p.visibleCount} visible pairs`} checkAllLabel="Select all visible image pairs" selectLabel="Select visible"
    onToggleAll={p.onToggleAll} onSelectVisible={p.onSelectVisible} onInvert={p.onInvert} onDeselectAll={p.onDeselectAll} notes={notes} />;
}

interface BulkBtnProps {
  spec: ActionSpec;
  count: number;
  armed: BulkAction | null;
  setArmed: (a: BulkAction | null) => void;
  run: () => void;
}

function BulkBtn({ spec, count, armed, setArmed, run }: BulkBtnProps) {
  const isArmed = armed === spec.action;
  const click = () => {
    if (!isArmed) return setArmed(spec.action);
    setArmed(null);
    run();
  };
  return (
    <button type="button" data-testid={`v2-${spec.action}-selected`} disabled={count === 0} onClick={click}
      className={`v2-btn${spec.cls}${isArmed ? " armed" : ""}`}
      title={spec.action === "reset" ? "Back to pending — undoable" : "Applies to the selected rows only"}
      aria-label={`${spec.name} — ${count} ${count === 1 ? "pair" : "pairs"}`}>
      {isArmed ? `${spec.confirm} ${count}?` : `${spec.label} (${count})`}
    </button>
  );
}

/** Escape disarms a pending bulk confirmation (keyboard parity, a11y §14). */
function useEscape(onEscape: () => void, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEscape, active]);
}
