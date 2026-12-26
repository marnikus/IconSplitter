// ShowRowButton.tsx — from an icon of a grid to its row in the list, opened (2026-12-26): the fields to type in (metadata,
// file name) are there, not beside the icon, whose tools go when the pointer leaves them.
import { flushSync } from "react-dom";
import type { SheetStore } from "./sheetstore";

/** The row is the active one before the sheet goes: the list then shows it in the middle. */
export function showRow(store: SheetStore, setActive: (id: string) => void, id: string): void {
  flushSync(() => setActive(id));
  store.setOpen(false);
}

export default function ShowRowButton({ ids, id, onShow }: { ids: string; id: string; onShow: (id: string) => void }) {
  return (
    <button type="button" className="svg-btn tiny" data-testid={`${ids}-show-${id}`}
      title="Close the preview and open this row in the list: metadata fields, file name (also a double-click or Enter)" onClick={() => onShow(id)}>☰ Row</button>
  );
}
