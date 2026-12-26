// DeletedIconNotes.tsx — a sheet that shows a deleted icon, said on its row and before a run (2026-12-26,
// lib/stockupload/deletedgate.ts): it goes to no stock.
import type { StockUploadPlan } from "../lib/stockupload/plan";
import type { ExportedItem } from "../lib/stockupload/types";
import { deletedWords } from "../lib/svgBuilder/losticons";

export function DeletedIconNote({ item }: { item: ExportedItem }) {
  if (item.deletedIcons === undefined) return null;
  return (
    <div className="svg-error stock-incomplete" data-testid={`stock-deleted-icon-${item.id}`}
      title="Put another icon in its place in the SVG builder (or approve the icon again), then export the sheet or 🗄 Save it to DB again">
      ✗ Shows a deleted icon: {deletedWords(item.deletedIcons)} — it will not be uploaded
    </div>
  );
}

export function SkippedDeletedNote({ plan }: { plan: StockUploadPlan }) {
  const skipped = plan.skippedDeleted ?? [];
  if (skipped.length === 0) return null;
  return (
    <p className="svg-warning" data-testid="stock-upload-skipped-deleted">
      ⚠ {skipped.length} selected row(s) show a deleted icon and will not be uploaded: {skipped.slice(0, 3).map((s) => s.stem).join(", ")}{skipped.length > 3 ? " …" : ""}
    </p>
  );
}
