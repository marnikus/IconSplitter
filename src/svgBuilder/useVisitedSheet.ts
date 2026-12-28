// useVisitedSheet.ts — the SVG builder opened for one sheet with ✎ Edit in the Upload tab (2026-12-28, state/editvisit.ts):
// it goes on the stage as with a click on its row (unsaved edits of another one are asked about or saved first). On 🗄
// Database a change goes into its finished files when the user leaves, as with 🗄 Save to DB: that is what the edit was for.
import { useEffect, useRef, useState } from "react";
import { useVisitTo, visitIs } from "../state/editvisit";
import { revealSoon } from "../ui/reveal";
import type { BuilderActions } from "./actiontypes";
import type { BuilderModel } from "./model";
import { onDatabase } from "./sheetworld";

/** The lists of the world the user is in are there: a sheet that is not in them is gone. */
const loaded = (model: BuilderModel): boolean => model.discovery !== null && (model.libraryRepo !== null || !onDatabase());

function useOpened(model: BuilderModel, actions: BuilderActions): string | null {
  const ids = useVisitTo("svgBuilder"), asked = useRef<readonly string[] | null>(null);
  const id = ids === null ? undefined : model.artboards.find((a) => ids.includes(a.id))?.id, ready = loaded(model), open = id !== undefined && model.editingArtboardId === id;
  const byHand = !model.prefs.autoSave;
  useEffect(() => {
    if (ids === null) { asked.current = null; return; }
    visitIs(open ? (byHand ? "by-hand" : "open") : ready && id === undefined ? "missing" : "opening");
    if (!ready || id === undefined || open || asked.current === ids) return;
    asked.current = ids; // once: Cancel in the question about unsaved edits stays with those
    actions.openArtboard(id);
  }, [ids, id, ready, open, byHand, actions]);
  useEffect(() => (ids === null || !open ? undefined : revealSoon("builder-workspace", "builder-header")), [ids, open]);
  return open ? id : null;
}

export function useVisitedSheet(model: BuilderModel, actions: BuilderActions, active: boolean): void {
  const open = useOpened(model, actions), visited = useRef<string | null>(null);
  const [left, setLeft] = useState<{ id: string; stored: boolean } | null>(null);
  useEffect(() => {
    if (active) { visited.current = open; return; }
    const id = visited.current;
    visited.current = null;
    if (id !== null && onDatabase()) setLeft({ id, stored: false });
  }, [active, open]);
  useEffect(() => {
    if (left === null) return;
    if (left.stored) { setLeft(null); return actions.saveArtboardsToDb([left.id]); } // nothing is made when nothing was changed
    actions.autoSaveEdits(); // the last edit may be younger than Automatic save's pause; it is in the list with the next render
    setLeft({ ...left, stored: true });
  }, [left, actions]);
}
