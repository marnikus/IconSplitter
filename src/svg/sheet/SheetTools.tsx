// SheetTools.tsx — the tools beside the icon under the pointer in Generate SVG (2026-12-24): exactly the buttons of its
// row in the list (SvgRowActions), with the row's checkbox, name, status and version.
import SheetToolbar, { type ToolsPlace } from "../../ui/sheet/SheetToolbar";
import { previewTargetOf } from "../rowmodel";
import { statusLabel, styleLabel } from "../rowlabels";
import { DecisionActions, FileActions } from "../SvgRowActions";
import type { SvgRowPresentation } from "../SvgRow";
import { editBlocked, SvgEditButton } from "../svgeditslot";
import type { SvgRow } from "../types";
import { useSvgText } from "../usesvgtext";

export interface SheetToolsProps { row: SvgRow; place: ToolsPlace; imgBusy: boolean; a: SvgRowPresentation }

export default function SheetTools({ row, place, imgBusy, a }: SheetToolsProps) {
  const id = row.source.id, target = previewTargetOf(row);
  const svg = useSvgText(a.rootRef, a.rootToken, target?.svgPath ?? "");
  return (
    <SheetToolbar ids="svg-sheet" id={id} name={row.source.stem} title={row.source.name} place={place} row={row} onCheck={() => a.toggleCheck(id)}
      head={<>
        <span className="svg-sheet-tools-style">{styleLabel(id)} · v{target?.version ?? "—"}</span>
        <span className={`svg-badge ${row.review}`}>{statusLabel(row.review)}</span>
      </>}>
      <DecisionActions row={row} imgBusy={imgBusy} a={a} ids="svg-sheet" />
      <FileActions row={row} a={a} ids="svg-sheet"><SvgEditButton id={id} why={editBlocked(row, svg)} ids="svg-sheet" /></FileActions>
    </SheetToolbar>
  );
}
