// SelectionControls.tsx — the selection half of every list's bulk bar (2026-12-27, docs/current/sor/list-selection-filters.md;
// user on the SVG builder: "it should have exact same features as other tabs… use code reusing"). One place for the header
// checkbox, "N selected across N …", Select all visible, ⇄ Invert, 🎲 Select random and Deselect all; the rules are
// lib/reviewselect.ts and lib/randomselect.ts, and the list itself writes the checks as one undo step.
import type { ReactNode } from "react";
import type { CheckState } from "../lib/reviewselect";
import InvertButton from "./InvertButton";
import RandomSelectControl from "./RandomSelectControl";

export interface SelectionControlsProps {
  /** Handles: `<prefix>-check-all`, `-selected-count`, `-scope`, `-select-visible`, `-invert-selection`, `-deselect`. */
  prefix: string;
  look?: "svg" | "v2";
  header: CheckState;
  checkedCount: number;
  /** What the rows are: "across 12 approved SVGs". */
  scope: string;
  checkAllLabel: string;
  selectLabel?: string;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  /** 🎲 Select random, for the lists that have it: `total` = the rows shown. */
  random?: { total: number; onSelect: (count: number) => void };
  /** Beside the checkbox (a list's own heading) and behind the counts (hidden checks, …). */
  heading?: ReactNode;
  notes?: ReactNode;
}

function Counts({ p, look }: { p: SelectionControlsProps; look: string }) {
  return <>
    <input type="checkbox" data-testid={`${p.prefix}-check-all`} aria-label={p.checkAllLabel} checked={p.header === "all"}
      onChange={(e) => p.onToggleAll(e.target.checked)} ref={(el) => { if (el) el.indeterminate = p.header === "some"; }} />
    {p.heading}
    <span className={`${look}-selected-copy`} data-testid={`${p.prefix}-selected-count`}>{p.checkedCount} selected</span>
    <span className={`${look}-scope-copy`} data-testid={`${p.prefix}-scope`}>across {p.scope}</span>
    {p.notes}
  </>;
}

export default function SelectionControls(p: SelectionControlsProps) {
  const look = p.look ?? "svg";
  return <div className={`${look}-bulk-left`}>
    <Counts p={p} look={look} />
    <span className={`${look}-divider`} aria-hidden="true" />
    <button type="button" className={`${look}-btn`} data-testid={`${p.prefix}-select-visible`} onClick={p.onSelectVisible}>{p.selectLabel ?? "Select all visible"}</button>
    <InvertButton prefix={p.prefix} look={look} onClick={p.onInvert} />
    {p.random && <RandomSelectControl prefix={p.prefix} checkedCount={p.checkedCount} totalCount={p.random.total} onSelect={p.random.onSelect} />}
    <button type="button" className={`${look}-btn`} data-testid={`${p.prefix}-deselect`} onClick={p.onDeselectAll}>Deselect all</button>
  </div>;
}
