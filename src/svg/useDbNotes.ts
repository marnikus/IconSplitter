// useDbNotes.ts — keeps the rows' database note true (2026-12-24, src/library/dbnotes.ts): asked when the tab opens or
// is come back to, when the switch or the database's icons change; answered again with every row, scan and written SVG.
import { useEffect, type RefObject } from "react";
import type { DirHandleLike } from "../lib/fs";
import { onLibraryChanged } from "../library/approvalsync";
import { noteRows, refreshSaved, useSavedTurn } from "../library/dbnotes";
import { useLibraryMode } from "../state/librarymode";
import { previewTargetOf } from "./rowmodel";
import { readSvgText } from "./svgfiles";
import { scannedStamp, stampNow, useStampTurn } from "./svgstamps";
import type { SvgRow } from "./types";

const shownSvg = (row: SvgRow) => {
  const path = previewTargetOf(row)?.svgPath ?? "";
  return { id: row.source.id, path, stamp: path === "" ? null : scannedStamp(path) };
};

/** `on`: a folder is open and the tab is the one shown. */
export function useDbNotes(rows: readonly SvgRow[], rootRef: RefObject<DirHandleLike | null> | { current: DirHandleLike | null }, on: boolean): void {
  const mode = useLibraryMode(), saved = useSavedTurn(), stamps = useStampTurn();
  useEffect(() => {
    if (!on) return undefined;
    void refreshSaved();
    return onLibraryChanged((news) => { void refreshSaved(news === "all" ? undefined : [...news.saved, ...news.removed]); });
  }, [on, mode]);
  useEffect(() => {
    const root = rootRef.current;
    if (!on || saved === 0 || root === null) return;
    void noteRows(rows.map(shownSvg), { stampOf: (path) => stampNow(root, path), textOf: (path) => readSvgText(root, path) });
  }, [on, rows, rootRef, saved, stamps]);
}
