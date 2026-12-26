// actions/sheetworlds.ts — the top bar's switch exchanges the builder's templates and artboards (2026-12-26, sheetworld.ts,
// docs/current/sor/library-db-sheets.md). An edit that is still only on the stage goes to its own side first. The sheet
// that was open is opened again from the other list: its icons have other ids there.
import type { SheetLists } from "../../lib/svgBuilder/removal";
import { lookOf } from "../../lib/svgBuilder/templates";
import type { LibraryMode } from "../../state/librarymode";
import type { BuilderActionContext } from "../actiontypes";
import { artboardFromStage } from "../artboarddraft";
import { saveArtboards } from "../artboardstore";
import { reopened, type BuilderModel } from "../model";
import { setSheetWorld, setStageWorld, stageWorld } from "../sheetworld";
import { saveTemplates } from "../templatestore";
import { openArtboard } from "./artboards";
import { unsavedSubject } from "./leaveguard";
import { listsPatch, moveStage } from "./sheetlists";
import { showTemplate } from "./templates";

/** The lists on the screen, with what the stage shows of the open artboard or template saved in them. */
export function listsWithStage(ctx: BuilderActionContext): SheetLists {
  const { templates, artboards, editingArtboardId, editingTemplateId, config } = ctx.model;
  const subject = unsavedSubject(ctx), updated = new Date().toISOString();
  if (subject === null) return { templates, artboards };
  if (subject.kind === "template") return { artboards, templates: templates.map((t) => (t.id === editingTemplateId ? { ...t, config: lookOf(config), updated } : t)) };
  return { templates, artboards: artboards.map((a) => (a.id === editingArtboardId ? { ...artboardFromStage(a, ctx.model, ctx.placedIds), updated } : a)) };
}

/** `lists` are the ones of `world` and take the screen, with `more` (the icons that belong to them) in the same step. */
export function showLists(ctx: BuilderActionContext, world: LibraryMode, lists: SheetLists, more: Partial<BuilderModel> = {}): void {
  const kept = listsPatch(ctx.model, { templates: [...lists.templates], artboards: [...lists.artboards] });
  const nothingOpen = kept.editingArtboardId === null && kept.editingTemplateId === null;
  const patch = { ...more, ...kept, ...(nothingOpen ? reopened(kept) : {}) }; // after a restart: what was open before it
  const after = { ...ctx, model: { ...ctx.model, ...patch } };
  setSheetWorld(world);
  ctx.dispatch(patch);
  saveTemplates(lists.templates);
  saveArtboards(lists.artboards);
  if (stageWorld() !== world) openAgain(ctx.model, after);
  setStageWorld(world);
}

/** The stage came from the other side: what is open there is drawn anew from this side's list. */
function openAgain(before: BuilderModel, ctx: BuilderActionContext): void {
  const artboard = ctx.model.artboards.find((a) => a.id === ctx.model.editingArtboardId);
  if (artboard !== undefined) return openArtboard(ctx, artboard);
  if (ctx.model.editingTemplateId !== null) return showTemplate(ctx, ctx.model.editingTemplateId);
  moveStage(before, ctx, []);
}
