// actions/losticons.ts — the builder's side of deleted icons (2026-12-26, lib/svgBuilder/losticons.ts): its artboards
// remember an icon that is taken out, forget it when the icon is back, and one that is not complete makes no files.
import { artboardIcons, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { assetIndexOf } from "../../lib/svgBuilder/compose";
import { deletedOn, deletedWords, withFound, withLost, type LostIcons } from "../../lib/svgBuilder/losticons";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";
import { libraryMode } from "../../state/librarymode";
import type { BuilderActionContext } from "../actiontypes";
import { storeArtboards } from "./artboards";

function store(ctx: BuilderActionContext, next: FinalArtboard[]): boolean {
  const other = next.some((a, i) => a !== ctx.model.artboards[i]);
  if (other) storeArtboards(ctx, next);
  return other;
}

/** `gone`: icon id → its name. */
export const loseOnArtboards = (ctx: BuilderActionContext, gone: ReadonlyMap<string, string>): boolean =>
  store(ctx, withLost(ctx.model.artboards, gone, new Date().toISOString()));

/** Icons the library has (again) are on their artboards as before; true = some were. */
export const findOnArtboards = (ctx: BuilderActionContext, known: ReadonlySet<string>): boolean =>
  store(ctx, withFound(ctx.model.artboards, (id) => known.has(id)));

/** What the open artboard lost; none without one. */
export const lostOnStage = (m: Pick<BuilderActionContext["model"], "artboards" | "editingArtboardId">): LostIcons =>
  m.artboards.find((a) => a.id === m.editingArtboardId)?.lost ?? {};

/** Why no file may be made of this sheet; null = it is complete. An icon the library does not have was left out in silence before. */
export function whyIncomplete(sheet: Pick<FinalArtboard, "placedIds" | "lost">, assets: readonly BuilderIconAsset[]): string | null {
  const deleted = deletedOn(sheet).map((l) => l.label);
  if (deleted.length > 0) return `${deletedWords(deleted)} ${deleted.length === 1 ? "was" : "were"} deleted — put another icon there first`;
  const known = assetIndexOf(assets), missing = artboardIcons(sheet).filter((id) => !known.has(id)).length;
  return missing === 0 ? null : `${missing} of its icons ${missing === 1 ? "is" : "are"} not in ${libraryMode() === "database" ? "the database" : "the opened folder"}`;
}
