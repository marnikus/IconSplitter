// actions/decline.ts — 🗑 decline an icon (2026-11-13) and follow a decline
// written to files (declineasset.ts). Following is not an edit of its own: the
// cells empty quietly; the "svgReview" history entry is what Undo reverses.
// On 🗄 Database a sheet that has no other icon left leaves with it (2026-12-28,
// library/iconleaves.ts): the database decides that and names it (`sheets`).
import { withLost } from "../../lib/svgBuilder/losticons";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { saveArtboards } from "../artboardstore";
import { declineBuilderAsset, withoutAssets } from "../declineasset";
import { forgetSentSheets } from "./librarysource";
import { listsPatch, moveStage } from "./sheetlists";

export function declineActions(get: () => BuilderActionContext): Pick<BuilderActions, "declineAsset" | "dropAssets"> {
  return {
    declineAsset: (id) => { void declineBuilderAsset(get(), id); },
    dropAssets: (ids, sheets) => dropAssets(get(), ids, sheets ?? []),
  };
}

/** The open sheet is being worked on and has other icons on the stage by now, only not saved yet. */
function inWork(ctx: BuilderActionContext, sheet: string, drop: ReadonlySet<string>): boolean {
  const known = new Set(ctx.assets.map((a) => a.id));
  return ctx.model.editingArtboardId === sheet && ctx.placedIds.some((id) => known.has(id) && !drop.has(id));
}

/** The sheets that left with the icons are taken off the list; every other one that has such an icon notes it and is not valid until it is fixed (2026-12-26). */
function followOnSheets(ctx: BuilderActionContext, drop: ReadonlySet<string>, sheets: readonly string[]): BuilderActionContext {
  const names = new Map(ctx.assets.map((a) => [a.id, a.label])), had = ctx.model.artboards;
  const left = new Set(sheets.filter((id) => !inWork(ctx, id, drop)));
  forgetSentSheets(sheets); // what is not there any more is not removed again; what stays here is sent again
  const artboards = withLost(had.filter((a) => !left.has(a.id)), new Map([...drop].map((id) => [id, names.get(id) ?? ""])), new Date().toISOString());
  if (artboards.length === had.length && artboards.every((a, i) => a === had[i])) return ctx;
  const patch = listsPatch(ctx.model, { templates: [...ctx.model.templates], artboards });
  ctx.dispatch(patch);
  saveArtboards(artboards);
  return { ...ctx, model: { ...ctx.model, ...patch } };
}

function dropAssets(ctx: BuilderActionContext, ids: readonly string[], sheets: readonly string[]): void {
  const drop = new Set(ids), after = followOnSheets(ctx, drop, sheets);
  forgetIcons(ctx, drop);
  if (after.model.editingArtboardId !== ctx.model.editingArtboardId) return moveStage(ctx.model, after, []); // the open sheet left: another one takes the stage
  if (ctx.discovery === null) return;
  const open = after.model.artboards.find((a) => a.id === after.model.editingArtboardId), kept = new Set(open?.placedIds ?? []);
  const off = new Set(ids.filter((id) => !kept.has(id))); // the open artboard's own icon keeps its cell, marked (SvgBuilderDeleted.tsx)
  if (ctx.placedIds.some((id) => off.has(id))) ctx.setCheckedQuiet(withoutAssets(ctx.placedIds, off));
}

/** They leave the library and the marks. */
function forgetIcons(ctx: BuilderActionContext, drop: ReadonlySet<string>): void {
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
}
