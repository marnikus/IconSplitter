// useVisitedIcon.ts — Generate SVG opened for one icon with ✎ Edit in another tab's list (2026-12-28, state/editvisit.ts):
// its row alone is shown, whatever the filters and the small preview say, and is the active one. The list's own filters,
// order and checks are not touched: they are there again when the visit ends.
import { useEffect, useMemo } from "react";
import { getAppState, patchSvg } from "../state/appstore";
import { useVisitTo, visitIs } from "../state/editvisit";
import { revealSoon } from "../ui/reveal";
import { SVG_SHEET } from "./sheet/svgsheetstore";
import type { SvgRow } from "./types";

/** The rows of the visit, else the ones the filters leave. */
export function useVisitedOnly(rows: SvgRow[], filtered: SvgRow[]): SvgRow[] {
  const ids = useVisitTo("generateSvg");
  const only = useMemo(() => (ids === null ? null : rows.filter((r) => ids.includes(r.source.id)).slice(0, 1)), [rows, ids]);
  return only ?? filtered;
}

/** The small preview is open, and not put aside by a visit. */
export function useSmallPreview(): boolean {
  const open = SVG_SHEET.useOpen();
  return useVisitTo("generateSvg") === null && open;
}

/** The browser's answer about the remembered folder comes after the tab is there. */
const FOLDER_MS = 1200;

/** `list`: "read" = an icon that is not there is in another folder; "none" = no folder is open, or the browser does not let the app read it. */
export function useVisitedIcon(rows: readonly SvgRow[], list: "read" | "reading" | "none"): void {
  const ids = useVisitTo("generateSvg"), id = ids === null ? undefined : rows.find((r) => ids.includes(r.source.id))?.source.id;
  useEffect(() => {
    if (ids === null) return undefined;
    if (id !== undefined && getAppState().svg.activeId !== id) patchSvg({ activeId: id });
    visitIs(id !== undefined ? "open" : list === "read" ? "missing" : "opening");
    if (id !== undefined || list !== "none") return undefined;
    const timer = setTimeout(() => visitIs("closed"), FOLDER_MS);
    return () => clearTimeout(timer);
  }, [ids, id, list]);
  useEffect(() => (id === undefined ? undefined : revealSoon(`svg-row-${id}`, "svg-bulkbar-pin")), [ids, id]);
}
