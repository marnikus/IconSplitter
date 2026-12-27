// BulkBarShell.tsx — shared bulk bar layout for all tabs

import type { CheckState } from "../lib/reviewselect";
import type { ReactNode } from "react";
import SelectionControls from "./SelectionControls";

export interface BulkBarShellProps {
  testid: string;
  header: CheckState;
  checkedCount: number;
  visibleCount: number;
  hiddenCount?: number;
  onToggleAll: (on: boolean) => void;
  onSelectVisible: () => void;
  onInvert: () => void;
  onDeselectAll: () => void;
  leftExtra?: ReactNode;
  right: ReactNode;
}

export default function BulkBarShell(p: BulkBarShellProps) {
  const prefix = p.testid.replace("-bulk", "");
  const notes = <>
    {p.hiddenCount !== undefined && p.hiddenCount > 0 && <span className="svg-scope-copy warn" data-testid={`${prefix}-hidden`}>{p.hiddenCount} checked but hidden by filters</span>}
    {p.leftExtra}
  </>;
  return (
    <div className="svg-bulk" data-testid={p.testid}>
      <SelectionControls prefix={prefix} header={p.header} checkedCount={p.checkedCount} scope={`${p.visibleCount} visible`} checkAllLabel="Select all visible" selectLabel="Select visible"
        onToggleAll={p.onToggleAll} onSelectVisible={p.onSelectVisible} onInvert={p.onInvert} onDeselectAll={p.onDeselectAll} notes={notes} />
      <div className="svg-bulk-right">{p.right}</div>
    </div>
  );
}
