// actions/batchartboards.ts — "＋ N Artboards" (2026-11-30): the count beside
// ＋ Artboard (pref `addCount`, 1–50). N = 1 is the single start artboard
// (artboards.ts); N ≥ 2 makes N FULL artboards of the template in one click —
// all icons different, least used first, least similar on a tie
// (lib/svgBuilder/batchpick.ts) — as ONE undo step, and opens the first. Their
// folders are then written with a live, cancellable progress bar (RULE 27).
import { ARTBOARD_LIMIT, newArtboard, pendingUse, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import type { SheetTemplate } from "../../lib/svgBuilder/templates";
import { batchSheets, styleSetSheets, type BatchResult } from "../../lib/svgBuilder/batchpick";
import { addManySides } from "../../lib/svgBuilder/removal";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { ADD_COUNT_MAX } from "../prefsstore";
import { beginBuilderExport, builderExportSlot } from "../exportprogress";
import { addArtboard, artboardId, openArtboard, storeArtboards } from "./artboards";
import { prefs } from "./config";
import { blockLeave } from "./leaveguard";
import { seedArtboardFolder } from "./sheetexport";
import { sheetsRoot } from "./sheetsroot";

export function batchArtboardActions(get: () => BuilderActionContext): Pick<BuilderActions, "addArtboard" | "setAddCount"> {
  return { addArtboard: (templateId) => { void seedFolders(get, addArtboards(get(), templateId)); }, setAddCount: (n) => setAddCount(get(), n) };
}

function setAddCount(ctx: BuilderActionContext, n: number): void {
  const addCount = Math.min(ADD_COUNT_MAX, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));
  prefs(ctx, { addCount });
  ctx.say(addCount === 1 ? "＋ Artboard adds one artboard" : `＋ Artboard adds ${addCount} full artboards of different icons`);
}

/** Saved (exported) + pending (on artboards, not exported) use per icon. */
function usesOf(ctx: BuilderActionContext): Map<string, number> {
  const out = pendingUse(ctx.model.artboards);
  for (const [id, r] of ctx.discovery?.usage ?? []) out.set(id, (out.get(id) ?? 0) + r.used);
  return out;
}

function pickBatch(ctx: BuilderActionContext, template: SheetTemplate, count: number): BatchResult {
  const capacity = template.config.grid.columns * template.config.grid.rows;
  const input = { count, capacity, uses: usesOf(ctx), excluded: ctx.model.excludedIds, seed: Math.floor(Math.random() * 2 ** 31),
    vectorOf: (id: string) => ctx.index.get(id)?.vectors.image ?? null };
  return template.config.grid.styleSet
    ? styleSetSheets({ ...input, assets: ctx.assets, want: ctx.model.prefs.setStyles })
    : batchSheets({ ...input, assets: ctx.pickable });
}

/** ＋ Artboard with the count: the ids made (none when stopped). */
export function addArtboards(ctx: BuilderActionContext, templateId: string, guard = true): string[] {
  const want = ctx.model.prefs.addCount;
  const template = ctx.model.templates.find((t) => t.id === templateId);
  if (want <= 1 || template === undefined) { const id = addArtboard(ctx, templateId, guard); return id === null ? [] : [id]; }
  if (guard && blockLeave(ctx, { kind: "add-artboard", id: templateId })) return [];
  const room = ARTBOARD_LIMIT - ctx.model.artboards.length;
  if (room <= 0) { ctx.say(`At most ${ARTBOARD_LIMIT} artboards — remove some first`, true); return []; }
  const picked = pickBatch(ctx, template, Math.min(want, room));
  const made = makeArtboards(ctx, template, picked.sheets.filter((s) => s.length > 0));
  if (made.length === 0) { ctx.say(`No full artboard is possible — ${shortWhy(template)}`, true); return []; }
  ctx.dispatch({ templateSel: { ...ctx.model.templateSel, active: templateId } });
  openArtboard(ctx, made[0]);
  ctx.dispatch({ artboardSel: { ...ctx.model.artboardSel, active: made[0].id, anchor: made[0].id } });
  ctx.say(batchNote({ made: made.length, want, room, why: shortWhy(template) }), made.length < want);
  return made.map((a) => a.id);
}

function makeArtboards(ctx: BuilderActionContext, template: SheetTemplate, sheets: readonly string[][]): FinalArtboard[] {
  const now = new Date().toISOString();
  const made: FinalArtboard[] = [];
  for (const placedIds of sheets) made.push(newArtboard(template, [...ctx.model.artboards, ...made], { now, id: artboardId(), placedIds }));
  if (made.length === 0) return made;
  const { before, after } = addManySides({ templates: ctx.model.templates, artboards: ctx.model.artboards }, made);
  storeArtboards(ctx, [...ctx.model.artboards, ...made]);
  ctx.hist?.push({ type: "builderArtboards", label: `Add ${made.length} artboards`, origin: "svgBuilder", ids: ["artboards"], before, after });
  return made;
}

/** Why fewer full artboards than asked (2026-11-30: only full ones are made). */
function shortWhy(template: SheetTemplate): string {
  const cells = template.config.grid.columns * template.config.grid.rows;
  return template.config.grid.styleSet
    ? `only those objects have a style checked in SET STYLES for each of the ${cells} cells (fewer cells or more styles make more)`
    : `not enough different icons to fill all ${cells} cells of more`;
}

function batchNote(n: { made: number; want: number; room: number; why: string }): string {
  const head = `${n.made} full artboard(s) added — all icons different, least used first`;
  if (n.made < Math.min(n.want, n.room)) return `⚠ Only ${n.made} of ${n.want} made: ${n.why} · ${head}`;
  return n.want > n.room ? `${head} · only ${n.room} fit: at most ${ARTBOARD_LIMIT} artboards (the limit)` : head;
}

/** Several folders to write now? Never while an export runs — it is not cancelled for this; they are made on first use (2026-11-30). */
function canSeed(get: () => BuilderActionContext, ids: readonly string[]): boolean {
  if (ids.length === 0 || sheetsRoot(get(), true) === null) return false;
  if (builderExportSlot.value?.status !== "running") return true;
  get().say("New artboards' folders are made on first use — an export is running");
  return false;
}

/** Each new artboard's folder, one by one, with a live, cancellable progress bar when there are several. */
export async function seedFolders(get: () => BuilderActionContext, ids: readonly string[]): Promise<void> {
  if (ids.length === 1) { await seedArtboardFolder(get, ids[0]); return; }
  if (!canSeed(get, ids)) return;
  const run = beginBuilderExport(ids.length, "create");
  try {
    for (const id of ids) {
      if (run.isCancelled()) break;
      run.startItem(get().model.artboards.find((a) => a.id === id)?.name ?? id);
      const folder = await seedArtboardFolder(get, id);
      run.advance(folder === null ? [`${id}: folder not written`] : []);
    }
  } finally {
    run.finish();
  }
}
