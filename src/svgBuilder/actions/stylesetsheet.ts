// actions/stylesetsheet.ts — a "Style set" sheet stays a style set (2026-11-30):
// ONE icon in its different styles, whatever fills the sheet. Reshuffle draws
// another icon, a library click shows the clicked icon, a grid change re-fits the
// same icon, and switching the layout on fills the sheet from its first icon.
// The styles used are the ones checked in SET STYLES (lib/svgBuilder/styleset.ts).
import { mulberry32 } from "../../lib/svgBuilder/selection";
import { placedOnly, trimTrailingEmpty } from "../../lib/svgBuilder/slots";
import { styleSetIds, type StyleSetPick } from "../../lib/svgBuilder/styleset";
import type { BuilderActionContext } from "../actiontypes";

export const isStyleSet = (ctx: BuilderActionContext): boolean => ctx.model.config.grid.styleSet;

const NONE = "No icon has the styles checked in SET STYLES — check more of them beside ＋ Artboard";

/** One icon in its wanted styles for this sheet; `pick` names the icon, the one to avoid, the draw or the cell count. */
export function styleSetOf(ctx: BuilderActionContext, pick: Partial<StyleSetPick>): string[] {
  return styleSetIds({ assets: ctx.assets, want: ctx.model.prefs.setStyles, capacity: ctx.layout.capacity, rand: Math.random,
    excluded: ctx.model.excludedIds, ...pick });
}

function place(ctx: BuilderActionContext, ids: readonly string[], label: string): void {
  const checked = trimTrailingEmpty(ids);
  ctx.setChecked({ checked, anchor: null, active: placedOnly(checked)[0] ?? null }, label);
}

/** ↻ Reshuffle: ANOTHER icon (seeded), shown in its styles. */
export function reshuffleStyleSet(ctx: BuilderActionContext): void {
  const seed = ctx.model.seed + 1;
  const ids = styleSetOf(ctx, { rand: mulberry32(seed), avoid: placedOnly(ctx.placedIds)[0] });
  if (ids.length === 0) return ctx.say(NONE, true);
  ctx.dispatch({ seed, lockedIds: [] });
  place(ctx, ids, "Reshuffle the style set");
  ctx.say(`One icon in ${ids.length} style(s) · seed ${seed}`);
}

/** A library click: the sheet shows the clicked icon in its styles. */
export function showStyleSetOf(ctx: BuilderActionContext, id: string): void {
  const ids = styleSetOf(ctx, { of: id });
  if (ids.length === 0) return ctx.say("That icon has none of the styles checked in SET STYLES", true);
  ctx.dispatch({ lockedIds: [] });
  place(ctx, ids, "Show an icon in its styles");
  ctx.say(`One icon in ${ids.length} style(s); the other cells stay empty`);
}

/** The cell count changed: the same icon's styles, as many as fit — never another icon (no undo entry). */
export function fitStyleSet(ctx: BuilderActionContext): void {
  const first = placedOnly(ctx.placedIds)[0];
  if (first === undefined) return;
  const next = styleSetOf(ctx, { of: first });
  if (next.length > 0 && (next.length !== ctx.placedIds.length || next.some((id, i) => id !== ctx.placedIds[i]))) ctx.setCheckedQuiet(next);
}

/** The Style set layout was switched on: the sheet's first icon in its styles, else a drawn one. */
export function fillStyleSet(ctx: BuilderActionContext, capacity: number): void {
  const first = placedOnly(ctx.placedIds)[0];
  const own = first === undefined ? [] : styleSetOf(ctx, { of: first, capacity });
  const ids = own.length > 0 ? own : styleSetOf(ctx, { capacity });
  if (ids.length === 0) return ctx.say(`Style set layout applied — ${NONE.charAt(0).toLowerCase()}${NONE.slice(1)}`, true);
  place(ctx, ids, "Fill the style set");
  ctx.say(`Style set layout applied — one icon in ${ids.length} style(s); Reshuffle shows another icon`);
}
