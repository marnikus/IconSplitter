// SheetToggle.tsx — the pinned bar's switch of the small preview (2026-12-24).
import { setSheetOpen, useSheetOpen } from "./sheetstore";

export default function SheetToggle() {
  const open = useSheetOpen();
  return (
    <button type="button" className={`svg-btn${open ? " primary" : ""}`} data-testid="svg-sheet-toggle" aria-pressed={open}
      title={open ? "Back to the list" : "All icons of this list on one sheet, at the small size you choose — the shown SVG of each, declined ones left out"}
      onClick={() => setSheetOpen(!open)}>▦ Small preview</button>
  );
}
