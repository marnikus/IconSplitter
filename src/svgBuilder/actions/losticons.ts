// actions/losticons.ts — the builder's side of deleted icons (2026-12-26, lib/svgBuilder/losticons.ts): its artboards
// remember an icon that is taken out, forget it when the icon is back, and one that is not complete makes no files.
import { cellsWords } from "../../lib/svgBuilder/artboardcells";
import { artboardIcons, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { assetIndexOf } from "../../lib/svgBuilder/compose";
import { deletedOn, deletedWords, openCells, withFound, type LostIcons } from "../../lib/svgBuilder/losticons";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";
import { libraryMode } from "../../state/librarymode";
import type { BuilderActionContext } from "../actiontypes";
import { storeArtboards } from "./artboards";

function store(ctx: BuilderActionContext, next: FinalArtboard[]): boolean {
  const other = next.some((a, i) => a !== ctx.model.artboards[i]);
  if (other) storeArtboards(ctx, next);
  return other;
}

/** Icons the library has (again) are on their artboards as before; true = some were. */
export const findOnArtboards = (ctx: BuilderActionContext, known: ReadonlySet<string>): boolean =>
  store(ctx, withFound(ctx.model.artboards, (id) => known.has(id)));

/** What the open artboard lost; none without one. */
export const lostOnStage = (m: Pick<BuilderActionContext["model"], "artboards" | "editingArtboardId">): LostIcons =>
  m.artboards.find((a) => a.id === m.editingArtboardId)?.lost ?? {};

/** Why no file may be made of this sheet; null = it is complete. An icon the library does not have was left out in silence before. `cells`: how many it draws. */
export function whyIncomplete(sheet: Pick<FinalArtboard, "placedIds" | "lost">, assets: readonly BuilderIconAsset[], cells: number): string | null {
  const deleted = deletedOn(sheet).map((l) => l.label);
  if (deleted.length > 0) return `${deletedWords(deleted)} ${deleted.length === 1 ? "was" : "were"} deleted — put another icon there first`;
  const open = libraryMode() === "database" ? openCells(sheet, cells) : 0;
  if (open > 0) return `${cellsWords(open)} since an icon was deleted — put an icon there first`;
  const known = assetIndexOf(assets), missing = artboardIcons(sheet).filter((id) => !known.has(id)).length;
  return missing === 0 ? null : `${missing} of its icons ${missing === 1 ? "is" : "are"} not in ${libraryMode() === "database" ? "the database" : "the opened folder"}`;
}
