// useDbNotes.ts — keeps the rows' database note true (2026-12-24, src/library/dbnotes.ts): asked when the tab opens or
// is come back to, when the switch or the database's icons change; answered again with every row, scan and written SVG.
// An approved row whose note turns to "changed" is saved by itself (2026-12-26, src/library/autosave.ts) — also when the
// tab is hidden and another one wrote the file (an Undo).
import { useEffect, useRef, type RefObject } from "react";
import type { DirHandleLike } from "../lib/fs";
import { onLibraryChanged } from "../library/approvalsync";
import { followRows } from "../library/autosave";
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

const followed = (row: SvgRow, path: string) => ({ id: row.source.id, path, metaPath: row.source.metaPath, approved: row.review === "approved" });

/** `on`: a folder is open and the tab is the one shown. */
export function useDbNotes(rows: readonly SvgRow[], rootRef: RefObject<DirHandleLike | null> | { current: DirHandleLike | null }, on: boolean): void {
  const mode = useLibraryMode(), saved = useSavedTurn(), stamps = useStampTurn(), judged = useRef(0);
  useEffect(() => {
    if (!on) return undefined;
    void refreshSaved();
    return onLibraryChanged((news) => { void refreshSaved(news === "all" ? undefined : [...news.saved, ...news.removed]); });
  }, [on, mode]);
  useEffect(() => {
    const root = rootRef.current;
    if (saved === 0 || root === null || (!on && judged.current === stamps)) return; // hidden: only when a file was written
    judged.current = stamps;
    const shown = rows.map(shownSvg);
    void noteRows(shown, { stampOf: (path) => stampNow(root, path), textOf: (path) => readSvgText(root, path) })
      .then((done) => { if (done) followRows(root, rows.map((row, i) => followed(row, shown[i].path)), saved); });
  }, [on, rows, rootRef, saved, stamps, mode]);
}
