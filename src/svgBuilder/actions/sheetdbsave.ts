// actions/sheetdbsave.ts — 🗄 Save to DB in the SVG builder (2026-12-25, docs/current/sor/library-save-to-db.md; user:
// "add option Save to DB — it save it in EPS + SVG versions"). The picked artboards' finished SVG + EPS go to the library
// database: no folder has to be open and nothing is written into one. Artboards the database already has as they are now are
// left alone. Since 2026-12-26 (sheetworld.ts) only on 🗄 Database, where it IS the export: the date is noted, and the use of
// its icons is counted. An artboard on 📁 Folders is another one with the same id, and is never saved over the database's.
import { cellsIn, cellsOn } from "../../lib/svgBuilder/artboardcells";
import { artboardIcons, uncounted, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { drawingsOf } from "../../lib/library/drawingmark";
import { artboardFolder, sheetStem } from "../../lib/svgBuilder/sheetfolders";
import { artboardSheetJson } from "../../lib/svgBuilder/sheetsync";
import type { ExportRecord } from "../../lib/upload/export";
import type { UploadSettings } from "../../lib/upload/settings";
import { warmTextFonts } from "../../lib/upload/textoutline";
import { refreshPackages, savedPackageOf } from "../../library/packagenotes";
import type { PackageSave } from "../../library/packageroot";
import { b64 } from "../../library/packagestore";
import { logSaved, NO_DATABASE, saveItems, saveLine } from "../../library/saveitems";
import { withDrawnPicture } from "../../library/sheetpicture";
import { loadBridgeConfig } from "../../upload/configstore";
import { artboardDbState } from "../artboarddbstate";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { beginBuilderExport, SAVING_TO_DB } from "../exportprogress";
import { keptFiles, recordsOf } from "../keptfiles";
import { buildSheetPackage } from "../sheetpackage";
import { onDatabase } from "../sheetworld";
import { svgTextsFor } from "./artboardmeta";
import { storeArtboards } from "./artboards";
import { whyIncomplete } from "./losticons";
import { epsOf, sheetDocumentOf, sheetKeyOf, sheetSettings, wantedStemOf, type SheetSource } from "./sheetmake";
import { withUse } from "./usage";

type Get = () => BuilderActionContext;

export function sheetDbSaveActions(get: Get): Pick<BuilderActions, "saveArtboardsToDb"> {
  return { saveArtboardsToDb: (ids) => { void saveArtboardsToDb(get, ids); } };
}

/** Always both files, and no picture: the Upload tab draws one when it is needed. */
export const sheetDbSettings = (): UploadSettings => ({ ...sheetSettings(), includeSvg: true, includeEps: true, includeJpeg: false });

/** One sheet is drawn while another one is sent: all of it is work on the page's own thread, more at once only freeze it. */
const LANES = 2;

export interface SheetMake {
  get: () => SheetSource; settings: UploadSettings; texts: Record<string, string>; signal: AbortSignal;
  /** The records of the files there are (keptfiles.ts); `itself`: made again after an icon's change, only the drawings are new. */
  had: ReadonlyMap<string, ExportRecord>; itself?: boolean;
}

function sheetOf(ctx: SheetSource, id: string) {
  const artboard = ctx.model.artboards.find((a) => a.id === id);
  if (artboard === undefined) throw new Error("it was removed");
  const template = ctx.model.templates.find((t) => t.id === artboard.templateId);
  if (template === undefined) throw new Error("its template is gone");
  if (artboardIcons(artboard).length === 0) throw new Error("it has no icons yet");
  const why = whyIncomplete(artboard, ctx.assets, cellsOn(template, artboard));
  if (why !== null) throw new Error(why);
  return { ctx, artboard, template };
}

/** The built-in EPS takes no text, only outlines: an export may go without its EPS, the database may not. */
const whyOf = (problems: readonly string[]): string =>
  problems.map((p) => (/<text> is outside the EPS subset/.test(p) ? "EPS: the sheet has words — turn on “Expand text to fills” in ⚙ Export settings" : p)).join("; ") || "its files could not be made";

/** One artboard's whole package; throws with the reason: it is saved whole or not at all. */
export async function packageOf(run: SheetMake, id: string): Promise<PackageSave> {
  const sheet = sheetOf(run.get(), id), { ctx, artboard, template } = sheet, now = new Date();
  const folder = artboardFolder({ artboard, artboards: ctx.model.artboards, template, now });
  const workName = sheetStem(folder), kept = keptFiles(artboard, wantedStemOf(artboard, workName), run.had.get(id) ?? null, run.itself === true), { stem } = kept;
  const doc = sheetDocumentOf(sheet, run.texts);
  if (doc.brokenIds.length > 0) throw new Error(`${doc.brokenIds.length} of its icons could not be read`);
  if (run.settings.expandText) await warmTextFonts(doc.svg);
  const made = await buildSheetPackage({ svg: doc.svg, metadata: kept.metadata, settings: run.settings, folder, workName, stem, pairId: id,
    sheetState: sheetKeyOf({ ...sheet, artboard: { ...artboard, metadata: kept.key.metadata } }, kept.key.name), icons: await drawingsOf(artboard, run.texts), now: now.toISOString(), prompt: ctx.model.prompt, model: ctx.model.gemini.model }, { eps: epsOf(run.settings.epsConverter, run.signal) });
  const bytes = (ext: string) => made.files.find((f) => f.name === `${stem}.${ext}`)?.bytes;
  const svg = bytes("svg"), eps = bytes("eps");
  if (made.problems.length > 0 || svg === undefined || eps === undefined) throw new Error(whyOf(made.problems));
  if (kept.block !== null) made.record.metadata = kept.block;
  const code = new TextDecoder().decode(svg);
  return { id, kind: "sheet", exportDir: `${folder}/export`, stem, record: withDrawnPicture(made.record, code, stem), svg: code, epsBase64: b64(eps),
    sheet: artboardSheetJson(artboard, template, { assets: ctx.assets, seed: ctx.model.seed, recipe: ctx.model.recipe }) };
}

/** What the database lacks or has older. Throws when it does not answer. */
async function lackingOf(ctx: BuilderActionContext, asked: readonly FinalArtboard[]): Promise<FinalArtboard[]> {
  if (savedPackageOf(asked[0].id) === undefined) await refreshPackages();
  if (savedPackageOf(asked[0].id) === undefined) throw new Error(NO_DATABASE);
  return asked.filter((artboard) => artboardDbState({ artboard, artboards: ctx.model.artboards, templates: ctx.model.templates, assets: ctx.assets, saved: savedPackageOf(artboard.id) }) !== "in");
}

/** These artboards are finished — when, and which icons count as used by them from now on. */
export function noteFinished(get: Get, ids: readonly string[]): void {
  const ctx = get(), { artboards, discovery, templates } = ctx.model, at = new Date().toISOString(), cells = cellsIn(templates);
  const fresh = new Map(artboards.filter((a) => ids.includes(a.id)).map((a) => [a.id, uncounted(a, cells(a))]));
  if (fresh.size === 0) return;
  storeArtboards(ctx, artboards.map((a) => (fresh.has(a.id) ? { ...a, exportedAt: at, countedIds: [...a.countedIds, ...fresh.get(a.id)!] } : a)));
  if (discovery !== null) ctx.dispatch({ discovery: withUse(discovery, ctx.assets, [...fresh].map(([artboard, icons]) => ({ ids: icons, artboard, at }))) });
}

async function saveThem(get: Get, asked: readonly FinalArtboard[]): Promise<void> {
  const todo = await lackingOf(get(), asked), names = new Map(todo.map((a) => [a.id, a.name])), settings = sheetDbSettings();
  const run = todo.length === 0 ? null : beginBuilderExport(todo.length, "database");
  const signal = run?.signal ?? new AbortController().signal;
  try {
    const [texts, had] = await Promise.all([svgTextsFor(get(), todo), todo.length === 0 ? new Map() : recordsOf([...names.keys()], loadBridgeConfig().url)]);
    const { saved, failed } = await saveItems({ ids: [...names.keys()], lanes: settings.epsConverter === "inkscape" ? 1 : LANES, signal,
      make: (id) => { run?.startItem(names.get(id) ?? id); return packageOf({ get, settings, texts, signal, had }, id); },
      step: (id, reason) => run?.advance(reason === null ? [] : [`${names.get(id) ?? id}: ${reason}`]) });
    noteFinished(get, saved);
    const line = saveLine({ what: "artboard", saved: saved.length, failed, already: asked.length - todo.length, stopped: signal.aborted });
    if (run !== null) logSaved(line, failed > 0);
    get().say(line, failed > 0);
  } finally {
    run?.finish();
  }
}

export async function saveArtboardsToDb(get: Get, ids: readonly string[]): Promise<void> {
  const ctx = get(), asked = ctx.model.artboards.filter((a) => ids.includes(a.id));
  if (!onDatabase()) return ctx.say("The database has its own artboards — switch to 🗄 Database to save their finished files", true);
  if (asked.length === 0) return ctx.say("Check the artboards to save first", true);
  if (ctx.model.busy !== null) return ctx.say("The builder is busy — save to the database when it is done", true);
  if (ctx.model.discovery === null) return ctx.say("The icons are not loaded yet — open the folder or the database first", true);
  ctx.setBusy(`${SAVING_TO_DB}…`);
  try {
    await saveThem(get, asked);
  } catch (error) {
    get().say(error instanceof Error ? error.message : NO_DATABASE, true);
  } finally {
    get().setBusy(null);
  }
}
