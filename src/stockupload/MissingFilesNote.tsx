// MissingFilesNote.tsx — the error on a row that cannot go to a stock because a file is missing (2026-12-25,
// lib/stockupload/filegate.ts; user: "if something is missing, give an error for this row"). Said for the stocks the
// app sends to: the ticked ones and the ones with an upload factory. A stock the row is on already says nothing.
import { fileNames } from "../lib/stockupload/filegate";
import type { ExportedItem, UploadFormatKey } from "../lib/stockupload/types";
import { losesParts } from "../lib/upload/damagedexports";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { lacksOf, type WantedFiles } from "./wantedfiles";

/** Where the missing file comes from. A JPG is made from the SVG, so one is only missing when that is not there either. */
function howTo(lacks: readonly UploadFormatKey[]): string {
  const files = [...new Set(lacks.map((f) => (f === "raster" ? "svg" : f)))];
  return `Export it again with ${files.map((f) => `Export ${fileNames([f])}`).join(" and ")} switched on${lacks.includes("raster") ? " — the JPG is made from the SVG" : ""}`;
}

export default function MissingFilesNote({ item, wanted, rowBadges }: { item: ExportedItem; wanted: readonly WantedFiles[]; rowBadges: RowBadgeState }) {
  if (losesParts(item.record)) return null; // the row says so itself (FileStateNotes.tsx)
  return lacksOf(item, wanted, rowBadges).map(({ lacks, stocks }) => (
    <div key={lacks.join()} className="svg-error stock-incomplete" data-testid={`stock-incomplete-${item.id}`} title={howTo(lacks)}>
      ✗ No {fileNames(lacks)} — it will not be uploaded to {stocks.join(", ")}
    </div>
  ));
}
