// SheetListSelection.tsx — the head of the builder's two lists, Saved templates and Final artboards, with the selection
// controls of every list tab (2026-12-27, ui/SelectionControls.tsx). They act on the rows the list shows; an empty list has
// its heading only.
import { checkedInView, checkState } from "../lib/reviewselect";
import SelectionControls from "../ui/SelectionControls";
import type { CheckedList, RowChecks } from "./rowchecks";

export default function SheetListSelection({ list, title, ids, checked, checks }: {
  list: CheckedList; title: string; ids: readonly string[]; checked: readonly string[]; checks: RowChecks;
}) {
  const heading = <h3>{title} <span className="bld-count">{ids.length}</span></h3>;
  if (ids.length === 0) return heading;
  return <SelectionControls prefix={`builder-${list}`} header={checkState(ids, checked)} checkedCount={checkedInView(ids, checked).length} heading={heading}
    scope={`${ids.length} ${list}`} checkAllLabel={`Select all shown ${list}`} onToggleAll={(on) => (on ? checks.selectVisible() : checks.uncheckVisible())}
    onSelectVisible={checks.selectVisible} onInvert={checks.invertVisible} random={{ total: ids.length, onSelect: checks.selectRandom }} onDeselectAll={checks.deselectAll} />;
}
