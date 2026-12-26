// SvgBuilderDeleted.tsx — a deleted icon, seen in the builder (2026-12-26, lib/svgBuilder/losticons.ts): the artboard's row
// says which one, and its cell on the stage is marked; one click there puts another icon in.
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { deletedOn, deletedWords, type LostIcon } from "../lib/svgBuilder/losticons";
import type { CellFrame } from "../lib/svgBuilder/types";
import type { BuilderApi } from "./useSvgBuilder";

export function DeletedIconNote({ artboard }: { artboard: FinalArtboard }) {
  const labels = deletedOn(artboard).map((l) => l.label);
  if (labels.length === 0) return null;
  return <small className="bld-meta-why" data-testid={`builder-artboard-deleted-${artboard.id}`}
    title="Not exported, not saved to the database and not uploaded until it is fixed: open the artboard and click its red cell for another icon — or approve the icon again (Undo)">
    ✗ Deleted icon{labels.length === 1 ? "" : "s"}: {deletedWords(labels)}</small>;
}

export function DeletedCell({ b, cell, id, icon }: { b: BuilderApi; cell: CellFrame; id: string; icon: LostIcon }) {
  const what = `${deletedWords([icon.label])} was deleted`;
  return <span className="bld-cell is-gone" data-asset-id={id} data-cell-index={cell.index} data-gone="true" data-testid={`builder-cell-${cell.index}`}
    style={{ left: cell.x, top: cell.y, width: cell.size, height: cell.size }}>
    <button type="button" data-testid={`builder-cell-exclude-${cell.index}`} aria-label={`${what} — put another icon here`}
      title={`${what}. Click: another icon here · Shift+click: leave the cell empty`} onClick={(e) => b.actions.excludeAsset(id, e.shiftKey)}>✕</button>
  </span>;
}
