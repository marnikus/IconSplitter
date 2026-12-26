// actions/decline.ts — 🗑 decline an icon (2026-11-13) and follow a decline
// written to files (declineasset.ts). Following is not an edit of its own: the
// cells empty quietly; the "svgReview" history entry is what Undo reverses.
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { declineBuilderAsset, withoutAssets } from "../declineasset";
import { loseOnArtboards } from "./losticons";

export function declineActions(get: () => BuilderActionContext): Pick<BuilderActions, "declineAsset" | "dropAssets"> {
  return {
    declineAsset: (id) => { void declineBuilderAsset(get(), id); },
    dropAssets: (ids) => dropAssets(get(), ids),
  };
}

function dropAssets(ctx: BuilderActionContext, ids: readonly string[]): void {
  const drop = new Set(ids), names = new Map(ctx.assets.map((a) => [a.id, a.label]));
  loseOnArtboards(ctx, new Map(ids.map((id) => [id, names.get(id) ?? ""]))); // every artboard that has one is not valid until it is fixed (2026-12-26)
  const discovery = ctx.discovery;
  if (discovery === null) return;
  // the library no longer matches the last scan: the next scan must be taken even when the folder reads the same
  // (2026-11-30: Undo of a decline rescans, and that scan was skipped as "nothing changed")
  ctx.scanRefs.scanKey.current = null;
  // not `setDiscovery`: that is a folder scan's result and lets the database go — a decline in Database mode did that
  // silently, and templates and artboards changed after it were not sent any more (2026-12-25)
  ctx.dispatch({
    discovery: { ...discovery, assets: discovery.assets.filter((a) => !drop.has(a.id)), rows: discovery.rows.filter((r) => !drop.has(r.id)) }, svgTexts: {},
  });
  ctx.dispatch({ lockedIds: ctx.model.lockedIds.filter((id) => !drop.has(id)), excludedIds: ctx.model.excludedIds.filter((id) => !drop.has(id)) });
  const open = ctx.model.artboards.find((a) => a.id === ctx.model.editingArtboardId), kept = new Set(open?.placedIds ?? []);
  const off = new Set(ids.filter((id) => !kept.has(id))); // the open artboard's own icon keeps its cell, marked (SvgBuilderDeleted.tsx)
  if (ctx.placedIds.some((id) => off.has(id))) ctx.setCheckedQuiet(withoutAssets(ctx.placedIds, off));
}
