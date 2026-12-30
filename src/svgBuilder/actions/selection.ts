// actions/selection.ts — the reference selection behaviour. Placement changes
// are ONE global selection entry each; the recipe, seed and locks are working
// state (as in the reference) and do not add undo entries of their own.
import { notReadYet } from "../../ui/databasewords";
import { recipeCaption, refillOne, reshuffleSheet, resizeSheet, shortfallMessage, type SheetPick } from "../../lib/svgBuilder/selection";
import { ALL_EMPTY_SLOTS, emptySlotFor, isEmptySlot, placedOnly, trimTrailingEmpty } from "../../lib/svgBuilder/slots";
import type { BuilderListView, SelectionRecipe } from "../../lib/svgBuilder/types";
import { saveBuilderListView } from "../listview";
import { rememberListTargets } from "../../state/listtargets";
import { findOnArtboards, lostOnStage } from "./losticons";
import { restoreEmptied } from "./restoreicons";
import { fitStyleSet, isStyleSet, reshuffleStyleSet, showStyleSetOf, styleSetOf } from "./stylesetsheet";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";

type SelectionActions = Pick<BuilderActions,
  "setRecipe" | "reshuffle" | "toggleAsset" | "toggleLock" | "clearSelection" | "setCategory" | "setGroup" | "dropGroupPick" | "autoPlace" | "fitSelection"
  | "excludeAsset" | "restoreExcluded">;

export const FULL_MESSAGE = "Every cell is filled. Deselect an icon first, or add a row to the grid.";

export function selectionActions(get: () => BuilderActionContext): SelectionActions {
  return {
    setRecipe: (patch) => setRecipe(get(), patch),
    reshuffle: () => reshuffle(get(), get().model.recipe, { toast: true }),
    toggleAsset: (id) => toggleAsset(get(), id),
    toggleLock: (id) => toggleLock(get(), id),
    clearSelection: () => { get().dispatch({ lockedIds: [] }); place(get(), [], "Clear the sheet"); },
    setCategory: (category) => setCategory(get(), category),
    setGroup: (group) => setGroup(get(), group),
    dropGroupPick: (group) => setListView(get(), { group }),
    autoPlace: () => autoPlace(get()),
    fitSelection: () => fitSelection(get()),
    excludeAsset: (id, keepEmpty) => excludeAsset(get(), id, keepEmpty === true),
    restoreExcluded: () => { get().dispatch({ excludedIds: [] }); get().say("Excluded icons can be picked again"); },
  };
}

/** 🗄 Database: Filtered draws from the groups picked in the library's GROUP filter; a category is a folder's name (2026-12-30). */
export const recipeNow = (libraryRepo: unknown, listView: BuilderListView, recipe: SelectionRecipe): SelectionRecipe => (libraryRepo === null ? recipe : { ...recipe, group: listView.group });

export function pickOf(ctx: BuilderActionContext, recipe: SelectionRecipe, seed: number): SheetPick {
  return { assets: ctx.pickable, profiles: ctx.profiles, recipe: recipeNow(ctx.model.libraryRepo, ctx.model.listView, recipe), seed, capacity: ctx.layout.capacity, // only the STYLES the sheet allows (2026-11-23)
    current: ctx.placedIds, lockedIds: ctx.model.lockedIds, score: ctx.reference.image === null ? undefined : ctx.scoreOf,
    excludedIds: ctx.model.excludedIds };
}

export const NO_REFERENCE = "Similar needs an indexed reference: run Icons indexing, then lock (or place) an icon to compare against.";

function place(ctx: BuilderActionContext, ids: readonly string[], label: string): void {
  const checked = trimTrailingEmpty(ids);
  ctx.setChecked({ checked, anchor: null, active: placedOnly(checked)[0] ?? null }, label);
}

/** A mode / profile / threshold / category change re-picks with seed + 1 (threshold: no toast). */
function setRecipe(ctx: BuilderActionContext, patch: Partial<SelectionRecipe>): void {
  const recipe = { ...ctx.model.recipe, ...patch };
  ctx.dispatch({ recipe });
  reshuffle(ctx, recipe, { toast: patch.threshold === undefined && patch.textWeight === undefined });
}

function reshuffle(ctx: BuilderActionContext, recipe: SelectionRecipe, opts: { toast: boolean }): void {
  if (ctx.assets.length === 0) return ctx.say(notReadYet("Open a folder with approved SVGs first"), true);
  if (ctx.pickable.length === 0) return ctx.say("No icon has a checked style — pick more in STYLES", true);
  if (isStyleSet(ctx)) return reshuffleStyleSet(ctx); // one icon in its styles, never a mix (2026-11-30)
  if (recipe.mode === "similar" && ctx.reference.image === null) return ctx.say(NO_REFERENCE, true);
  const seed = ctx.model.seed + 1;
  const result = reshuffleSheet(pickOf(ctx, recipe, seed));
  ctx.dispatch({ seed });
  place(ctx, result.ids, `Reshuffle ${result.ids.length} icons`);
  if (result.shortfall !== null && opts.toast) ctx.say(shortfallMessage(recipe, result.shortfall), true);
  else ctx.say(`${result.ids.length} icons · ${recipeCaption(recipeNow(ctx.model.libraryRepo, ctx.model.listView, recipe))} · seed ${seed}`);
}

/** Library click: in the sheet → remove (and unlock), later cells shift up; else append to the first free cell. */
function toggleAsset(ctx: BuilderActionContext, id: string): void {
  if (ctx.placedIds.includes(id)) {
    ctx.dispatch({ lockedIds: ctx.model.lockedIds.filter((x) => x !== id) });
    return place(ctx, ctx.placedIds.filter((x) => x !== id), "Remove an icon from the sheet");
  }
  const lost = lostOnStage(ctx.model), gone = ctx.placedIds.findIndex((x) => lost[x] !== undefined); // a deleted icon's cell first
  const hole = gone >= 0 ? gone : ctx.placedIds.findIndex(isEmptySlot);
  if (hole < 0 && ctx.placedIds.length >= ctx.layout.capacity) return ctx.say(FULL_MESSAGE, true);
  if (ctx.model.excludedIds.includes(id)) ctx.dispatch({ excludedIds: ctx.model.excludedIds.filter((x) => x !== id) });
  if (isStyleSet(ctx)) return showStyleSetOf(ctx, id);
  place(ctx, hole < 0 ? [...ctx.placedIds, id] : ctx.placedIds.map((x, i) => (i === hole ? id : x)), "Add an icon to the sheet");
}

/**
 * Artboard ×: the icon leaves its cell (unlocked). Plain click → excluded from later picks and the SAME cell
 * is refilled at once from the recipe; Shift+click → only removed, the cell stays empty (a placeholder id).
 */
function excludeAsset(ctx: BuilderActionContext, id: string, keepEmpty: boolean): void {
  const at = ctx.placedIds.indexOf(id);
  if (at < 0) return;
  const lockedIds = ctx.model.lockedIds.filter((x) => x !== id);
  if (keepEmpty || isStyleSet(ctx)) { // a Style set sheet never draws another icon into the cell (2026-11-30)
    ctx.dispatch({ lockedIds });
    place(ctx, ctx.placedIds.map((x, i) => (i === at ? emptySlotFor(ctx.placedIds) : x)), "Remove an icon, keep its cell empty");
    return ctx.say("Icon removed — its cell is left empty");
  }
  const excludedIds = ctx.model.excludedIds.includes(id) ? ctx.model.excludedIds : [...ctx.model.excludedIds, id];
  ctx.dispatch({ lockedIds, excludedIds });
  const next = refillOne({ ...pickOf(ctx, ctx.model.recipe, ctx.model.seed + at + excludedIds.length), excludedIds });
  place(ctx, ctx.placedIds.map((x, i) => (i === at ? next ?? emptySlotFor(ctx.placedIds) : x)), "Exclude an icon and refill its cell");
  ctx.say(next === null ? "Icon excluded — no other icon is available, the cell stays empty" : "Icon excluded — its cell was refilled");
}

function toggleLock(ctx: BuilderActionContext, id: string): void {
  const has = ctx.model.lockedIds.includes(id);
  ctx.dispatch({ lockedIds: has ? ctx.model.lockedIds.filter((x) => x !== id) : [...ctx.model.lockedIds, id] });
}

function setListView(ctx: BuilderActionContext, patch: Partial<BuilderListView>): void {
  const listView = { ...ctx.model.listView, ...patch };
  ctx.dispatch({ listView });
  saveBuilderListView(listView);
}

/** Category chips filter the library; in Filtered mode they also re-pick. */
function setCategory(ctx: BuilderActionContext, category: string): void {
  setListView(ctx, { category });
  if (ctx.model.recipe.mode === "filtered") setRecipe(ctx, { category });
  else ctx.dispatch({ recipe: { ...ctx.model.recipe, category } });
}

/** 🗄 Database: the Group filter of the library; in Filtered mode it also re-picks, as a category does. */
function setGroup(ctx: BuilderActionContext, group: BuilderListView["group"]): void {
  setListView(ctx, { group });
  if (ctx.model.recipe.mode === "filtered") setRecipe({ ...ctx, model: { ...ctx.model, listView: { ...ctx.model.listView, group } } }, {});
}

/** First scan with an empty sheet: draw the current recipe once, without an undo entry. */
function autoPlace(ctx: BuilderActionContext): void {
  if (ctx.assets.length === 0) return;
  const known = new Set(ctx.assets.map((a) => a.id));
  pruneMarks(ctx, known);
  // an undo may bring back any icon an artboard has, also one this library does not have
  rememberListTargets("svgBuilder", [...known, ...ALL_EMPTY_SLOTS, ...ctx.model.artboards.flatMap((a) => a.placedIds)]);
  // 2026-11-30: a scan NEVER takes icons off saved artboards (it emptied whole sets of finished sheets when another
  // folder, or a partial scan, was the library). An icon the library does not have now is kept and just not drawn.
  if (!findOnArtboards(ctx, known)) restoreEmptied(ctx); // one change of the list at a time: the other comes with the next scan
  const open = ctx.model.editingArtboardId !== null; // the open artboard's stage keeps its icons too
  const kept = open ? ctx.placedIds : ctx.placedIds.filter((id) => known.has(id) || isEmptySlot(id));
  if (kept.length !== ctx.placedIds.length) return ctx.setCheckedQuiet(kept.length > 0 ? kept : firstDraw(ctx, ctx.model.recipe));
  if (ctx.placedIds.length > 0) return;
  ctx.setCheckedQuiet(firstDraw(ctx, ctx.model.recipe.mode === "similar" ? { ...ctx.model.recipe, mode: "random" as const } : ctx.model.recipe));
}

/** An empty sheet's icons: the recipe's draw — on a Style set sheet, one icon in its styles. */
function firstDraw(ctx: BuilderActionContext, recipe: SelectionRecipe): string[] {
  return isStyleSet(ctx) ? styleSetOf(ctx, {}) : reshuffleSheet(pickOf(ctx, recipe, ctx.model.seed)).ids;
}

/** Locks / exclusions of icons the scan no longer has are dropped (they would persist forever otherwise). */
function pruneMarks(ctx: BuilderActionContext, known: ReadonlySet<string>): void {
  const lockedIds = ctx.model.lockedIds.filter((id) => known.has(id));
  const excludedIds = ctx.model.excludedIds.filter((id) => known.has(id));
  if (lockedIds.length !== ctx.model.lockedIds.length || excludedIds.length !== ctx.model.excludedIds.length) ctx.dispatch({ lockedIds, excludedIds });
}

/** The grid's cell count changed: shrink truncates, grow appends seeded picks (no undo entry, no seed change). */
function fitSelection(ctx: BuilderActionContext): void {
  if (ctx.assets.length === 0 || ctx.placedIds.length === 0) return;
  if (isStyleSet(ctx)) return fitStyleSet(ctx);
  const next = resizeSheet(pickOf(ctx, ctx.model.recipe, ctx.model.seed));
  if (next.length !== ctx.placedIds.length || next.some((id, i) => id !== ctx.placedIds[i])) ctx.setCheckedQuiet(next);
}
