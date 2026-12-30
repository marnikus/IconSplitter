// StockSheet.tsx — the Upload tab as a grid (2026-12-26, docs/current/sor/upload-small-preview.md): the sheet of Generate
// SVG (ui/sheet) with every exported package of the list, the stocks each is on, and its row's buttons.
import { useMemo } from "react";
import type { ExportedItem } from "../../lib/stockupload/types";
import { knownBadges } from "../../lib/upload/rowbadge";
import { useRowPresentation } from "../../ui/rowpresentation";
import PreviewSheet from "../../ui/sheet/PreviewSheet";
import SheetHints from "../../ui/sheet/SheetHints";
import SheetToolbar, { type ToolsPlace } from "../../ui/sheet/SheetToolbar";
import ShowRowButton, { showRow } from "../../ui/sheet/ShowRowButton";
import UploadRowBadges from "../../upload/UploadRowBadges";
import DeclinedBadge from "../DeclinedBadge";
import SecondTryBadge from "../SecondTryBadge";
import { useWantedFiles } from "../wantedfiles";
import { StockRowButtons, StockRowNotes } from "../StockRowActions";
import { toRowPresentation } from "../StockUploadList";
import type { StockRowPresentation } from "../StockUploadRow";
import type { StockUploadApi } from "../useStockUpload";
import StockSheetCell from "./StockSheetCell";
import { STOCK_SHEET } from "./stocksheetstore";

const IDS = "stock-sheet";
const MARKS = { label: "Stocks", title: "Show the stocks each picture is on as small dots, in the colours of their badges" };

export default function StockSheet(p: { g: StockUploadApi; active: boolean }) {
  return STOCK_SHEET.useOpen() ? <SheetPopup {...p} /> : null;
}

/** The boxes take the shape most of the pictures have; the others lie inside. */
function commonRatio(items: readonly ExportedItem[]): number {
  const count = new Map<number, number>();
  let best = 1;
  for (const { record: { jpeg } } of items) {
    const ratio = Math.round((jpeg.width / jpeg.height) * 100) / 100;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    count.set(ratio, (count.get(ratio) ?? 0) + 1);
    if (count.get(ratio)! > (count.get(best) ?? 0)) best = ratio;
  }
  return best;
}

function SheetPopup({ g, active }: { g: StockUploadApi; active: boolean }) {
  const a = useRowPresentation(toRowPresentation(g, useWantedFiles(g.presetState, g.rowBadges)));
  const list = useMemo(() => g.visible.map((item) => item.id), [g.visible]), ratio = useMemo(() => commonRatio(g.visible), [g.visible]);
  const show = (id: string) => showRow(STOCK_SHEET, g.setActive, id);
  const stocksOf = (id: string) => knownBadges(g.rowBadges, id).map((b) => b.color).join(" ");
  return (
    <PreviewSheet ids={IDS} store={STOCK_SHEET} active={active} list={list} checked={g.checked} activeId={g.activeId} bg={g.model.prefs.bg} ratio={ratio} marks={MARKS}
      covered={() => g.model.dialog !== null} setActive={g.setActive} select={a.selectRow} open={show} enter={show}
      cell={(at, place) => <StockSheetCell key={list[at]} item={g.visible[at]} {...place} stocks={stocksOf(list[at])} rootRef={a.rootRef} rootToken={a.rootToken} />}
      tools={(at, place) => <Tools item={g.visible[at]} place={place} a={a} onShow={show} />}
      foot={<SheetHints look="each picture as it is uploaded" />} />
  );
}

function Tools({ item, place, a, onShow }: { item: ExportedItem; place: ToolsPlace; a: StockRowPresentation; onShow: (id: string) => void }) {
  const { state, metadata } = a.metaDraftOf(item);
  return (
    <SheetToolbar ids={IDS} id={item.id} name={item.stem} title={item.stem} place={place} row={item} onCheck={() => a.toggleCheck(item.id)}
      head={<>
        <span className="svg-sheet-tools-style">{metadata.tags.length} tags</span>
        <span className={`svg-badge ${state}`} title="Metadata">{state}</span>
        <DeclinedBadge itemId={item.id} />
        <SecondTryBadge itemId={item.id} state={a.rowBadges} />
      </>}>
      <UploadRowBadges pairId={item.id} state={a.rowBadges} onToggle={a.toggleRowBadge} onRemoveSelected={a.removeRowBadgeSelected} ids={IDS} />
      <StockRowNotes item={item} a={a} />
      <StockRowButtons item={item} a={a} ids={IDS} first={<ShowRowButton ids={IDS} id={item.id} onShow={onShow} />} />
    </SheetToolbar>
  );
}
