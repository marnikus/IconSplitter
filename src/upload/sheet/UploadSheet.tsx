// UploadSheet.tsx — SVG to upload as a grid (2026-12-26, docs/current/sor/upload-small-preview.md; user: "for quick
// preview all rows as a grid for quick checks"): the sheet of Generate SVG (ui/sheet) with every row of this list, each
// drawn as it will be exported, and its row's own buttons beside the one under the pointer.
import { useMemo } from "react";
import { artboardSize } from "../../lib/upload/artboard";
import { stemOf } from "../../lib/upload/export";
import type { UploadSettings } from "../../lib/upload/settings";
import { useRowPresentation } from "../../ui/rowpresentation";
import PreviewSheet from "../../ui/sheet/PreviewSheet";
import SheetHints from "../../ui/sheet/SheetHints";
import SheetToolbar, { type ToolsPlace } from "../../ui/sheet/SheetToolbar";
import ShowRowButton, { showRow } from "../../ui/sheet/ShowRowButton";
import { statusOf } from "../rowmodel";
import type { UploadRow } from "../types";
import UploadDbNote from "../UploadDbNote";
import { StatusBadge, UploadRowButtons } from "../UploadRowActions";
import type { UploadRowActions, UploadRowPresentation } from "../UploadRow";
import UploadRowBadges from "../UploadRowBadges";
import type { UploadApi } from "../useUpload";
import UploadSheetCell from "./UploadSheetCell";
import { UPLOAD_SHEET } from "./uploadsheetstore";

const IDS = "upload-sheet";
const MARKS = { label: "Status", title: "Show each package's state as a small dot: green processed, yellow partial or stale, red failed, grey not exported yet" };

export interface UploadSheetProps { g: UploadApi; actions: UploadRowActions; active: boolean }

export default function UploadSheet(p: UploadSheetProps) {
  return UPLOAD_SHEET.useOpen() ? <SheetPopup {...p} /> : null;
}

/** The boxes take the shape of the artboard everything is exported on; one with a shape of its own lies inside. */
function ratioOf(defaults: UploadSettings): number {
  const size = artboardSize(defaults.artboard);
  return size === null ? 1 : size.width / size.height;
}

function SheetPopup({ g, actions, active }: UploadSheetProps) {
  const { checked, activeId, ...handlers } = actions, a = useRowPresentation(handlers);
  const list = useMemo(() => g.visible.map((r) => r.source.id), [g.visible]);
  const show = (id: string) => showRow(UPLOAD_SHEET, g.setActive, id);
  return (
    <PreviewSheet ids={IDS} store={UPLOAD_SHEET} active={active} list={list} checked={checked} activeId={activeId} bg={g.bg} ratio={ratioOf(g.defaults)} marks={MARKS}
      covered={() => g.dialog !== null} setActive={g.setActive} select={a.selectRow} open={show} enter={show}
      cell={(at, place) => <UploadSheetCell key={list[at]} row={g.visible[at]} {...place} defaults={g.defaults} own={g.overrides[list[at]]} applied={g.applied[list[at]]} rootRef={a.rootRef} rootToken={a.rootToken} />}
      tools={(at, place) => <Tools row={g.visible[at]} place={place} a={a} onShow={show} />}
      foot={<SheetHints look="each icon as it will be exported" />} />
  );
}

function Tools({ row, place, a, onShow }: { row: UploadRow; place: ToolsPlace; a: UploadRowPresentation; onShow: (id: string) => void }) {
  const id = row.source.id;
  return (
    <SheetToolbar ids={IDS} id={id} name={stemOf(row.source.svgName)} title={row.source.database === true ? row.source.svgName : row.source.svgPath} place={place} row={row} onCheck={() => a.toggleCheck(id)}
      head={<>
        <span className="svg-sheet-tools-style">v{row.source.version}</span>
        <StatusBadge status={statusOf(row)} />
        <UploadDbNote row={row} a={a} ids={IDS} />
      </>}>
      <UploadRowBadges pairId={id} state={a.rowBadges} onToggle={a.toggleRowBadge} onRemoveSelected={a.removeRowBadgeSelected} ids={IDS} />
      {row.error !== "" && <small className="svg-error">{row.error}</small>}
      <UploadRowButtons row={row} a={a} ids={IDS} first={<ShowRowButton ids={IDS} id={id} onShow={onShow} />} />
    </SheetToolbar>
  );
}
