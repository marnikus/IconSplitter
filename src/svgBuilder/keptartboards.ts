// keptartboards.ts — an icon is deleted (or approved again) while the SVG builder was not opened yet: the kept artboards
// are told all the same (2026-12-26, lib/svgBuilder/losticons.ts), so the Upload tab holds their files back at once. An
// open builder does it itself (declineasset.ts), with the artboards it shows. These are the artboards of 📁 Folders: on
// 🗄 Database the icon leaves the database, which knows its own sheets (2026-12-26).
import { useEffect } from "react";
import { withFound, withLost } from "../lib/svgBuilder/losticons";
import { libraryMode } from "../state/librarymode";
import { onSvgReviewsWritten, type SvgReviewRec } from "../svg/reviewundo";
import { loadArtboards, saveArtboards } from "./artboardstore";

let open = 0;
/** The builder is there from now until the answer is called. */
export function builderOpened(): () => void {
  open += 1;
  return () => { open -= 1; };
}

/** "food/apple_0B.svg.json" → "apple_0B": the decision names no icon, only its file. */
export const labelOfRec = (rec: Pick<SvgReviewRec, "at">): string => (rec.at?.metaPath ?? "").split("/").pop()!.replace(/(\.svg)?\.json$/, "");

export function followKeptArtboards(recs: readonly SvgReviewRec[]): void {
  if (open > 0 || libraryMode() === "database") return;
  const had = loadArtboards(null);
  if (had.length === 0) return;
  const gone = new Map(recs.filter((r) => r.review !== "approved").map((r) => [r.id, labelOfRec(r)]));
  const back = new Set(recs.filter((r) => r.review === "approved").map((r) => r.id));
  const next = withFound(withLost(had, gone, new Date().toISOString()), (id) => back.has(id));
  if (next.some((a, i) => a !== had[i])) saveArtboards(next);
}

/** Mounted once in the shell. */
export function useKeptArtboards(): void {
  useEffect(() => onSvgReviewsWritten(followKeptArtboards), []);
}
