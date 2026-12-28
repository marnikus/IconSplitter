// SvgSheet.tsx — Generate SVG's small preview (2026-12-24, docs/current/sor/svg-small-preview.md): all icons of the list
// on one sheet (ui/sheet), at the size they will be used in. For reviewing: every icon has its row's tools, nothing is composed.
import { useMemo } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { sheetStroke } from "../../lib/svgsheet";
import { useRowPresentation } from "../../ui/rowpresentation";
import PreviewSheet from "../../ui/sheet/PreviewSheet";
import { panelRowActions } from "../panelbits";
import { getSvgEditorId, openSvgEditor } from "../pathedit/editmodalstore";
import { editableRow } from "../pathedit/editnav";
import type { SvgGenApi } from "../useSvgGen";
import { useSmallPreview } from "../useVisitedIcon";
import SheetCell, { useSheetStroke } from "./SheetCell";
import { hiddenWords } from "./sheetrows";
import SheetTools from "./SheetTools";
import { SVG_SHEET } from "./svgsheetstore";

export interface SvgSheetProps {
  g: SvgGenApi;
  rootRef: { current: DirHandleLike | null };
  /** The Generate SVG tab is the one shown. */
  active: boolean;
}

export default function SvgSheet(p: SvgSheetProps) {
  return useSmallPreview() && p.g.rootName !== "" ? <SheetPopup {...p} /> : null;
}

const MARKS = { label: "Status", title: "Show each icon's review status as a small dot" };

function SheetPopup({ g, rootRef, active }: SvgSheetProps) {
  const { size } = SVG_SHEET.usePrefs();
  const list = useMemo(() => g.visible.map((r) => r.source.id), [g.visible]);
  useSheetStroke(g.stroke, g.thumb, size);
  const { checked: _c, activeId: _a, imgRunning: _i, thumb: _t, bg: _b, ...handlers } = panelRowActions(g, rootRef);
  const a = useRowPresentation(handlers);
  const hidden = useMemo(() => hiddenWords(g.listed, g.checked), [g.listed, g.checked]);
  const edit = (id: string) => { const row = g.visible.find((r) => r.source.id === id); if (row !== undefined && editableRow(row)) openSvgEditor(id); };
  return (
    <PreviewSheet ids="svg-sheet" store={SVG_SHEET} active={active} list={list} checked={g.checked} activeId={g.activeId} bg={g.bg} hidden={hidden} marks={MARKS}
      covered={() => g.dialog !== null || g.imgReview !== null || getSvgEditorId() !== null} setActive={g.setActive} select={a.selectRow} open={edit}
      cell={(at, place) => <SheetCell key={list[at]} row={g.visible[at]} {...place} rootRef={a.rootRef} rootToken={a.rootToken} />}
      tools={(at, place) => <SheetTools row={g.visible[at]} place={place} imgBusy={g.imgRunning.includes(list[at])} a={a} />}
      foot={<SheetFoot size={size} stroke={g.stroke} drawn={sheetStroke(g.stroke, g.thumb, size)} />} />
  );
}

/** What is seen, and how to move: the stroke is said because it is not the bar's number. */
function SheetFoot({ size, stroke, drawn }: { size: number; stroke: number | null; drawn: number | null }) {
  return (
    <>
      <span data-testid="svg-sheet-look">{size} × {size} px{drawn === null ? "" : ` · stroke ${stroke} px of the list = ${Math.round(drawn * 100) / 100} px here`}</span>
      <span>point at an icon for its tools · double-click or <kbd>Enter</kbd> edits · <kbd>←↑→↓</kbd> walk · <kbd>A/D/W</kbd> review · <kbd>Ctrl</kbd> + wheel zoom · middle button moves the sheet</span>
    </>
  );
}
