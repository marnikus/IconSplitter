// SvgBuilderDeleted.tsx — a deleted icon, seen in the builder (2026-12-26, lib/svgBuilder/losticons.ts): the artboard's row
// says which one, and its cell on the stage is marked; one click there puts another icon in.
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { deletedOn, deletedWords, openCells, type LostIcon } from "../lib/svgBuilder/losticons";
import type { CellFrame } from "../lib/svgBuilder/types";
import { libraryMode } from "../state/librarymode";
import type { BuilderApi } from "./useSvgBuilder";

/** `cells`: how many the sheet draws. On Database every one of them wants an icon once one was deleted (2026-12-28). */
export function DeletedIconNote({ artboard, cells }: { artboard: FinalArtboard; cells: number }) {
  const labels = deletedOn(artboard).map((l) => l.label), open = libraryMode() === "database" ? openCells(artboard, cells) : labels.length;
  if (open === 0) return null;
  return <small className="bld-meta-why" data-testid={`builder-artboard-deleted-${artboard.id}`}
    title="Not exported, not saved to the database and not uploaded until every cell has an icon: open the artboard and click its red cell for another one — or approve the icon again (Undo)">
    ✗ {open} empty cell{open === 1 ? "" : "s"}{labels.length === 0 ? "" : `: ${deletedWords(labels)} ${labels.length === 1 ? "was" : "were"} deleted`}</small>;
}

export function DeletedCell({ b, cell, id, icon }: { b: BuilderApi; cell: CellFrame; id: string; icon: LostIcon }) {
  const what = `${deletedWords([icon.label])} was deleted`;
  return <span className="bld-cell is-gone" data-asset-id={id} data-cell-index={cell.index} data-gone="true" data-testid={`builder-cell-${cell.index}`}
    style={{ left: cell.x, top: cell.y, width: cell.size, height: cell.size }}>
    <button type="button" data-testid={`builder-cell-exclude-${cell.index}`} aria-label={`${what} — put another icon here`}
      title={`${what}. Click: another icon here · Shift+click: leave the cell empty`} onClick={(e) => b.actions.excludeAsset(id, e.shiftKey)}>✕</button>
  </span>;
}
