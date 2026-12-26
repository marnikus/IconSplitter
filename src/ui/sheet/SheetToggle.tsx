// SheetToggle.tsx — the pinned bar's switch of a tab's small preview (2026-12-24).
import type { SheetStore } from "./sheetstore";

export default function SheetToggle({ store, testid, title }: { store: SheetStore; testid: string; title: string }) {
  const open = store.useOpen();
  return (
    <button type="button" className={`svg-btn${open ? " primary" : ""}`} data-testid={testid} aria-pressed={open}
      title={open ? "Back to the list" : title} onClick={() => store.setOpen(!open)}>▦ Small preview</button>
  );
}
