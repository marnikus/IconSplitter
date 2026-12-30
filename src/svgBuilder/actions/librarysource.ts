// actions/librarysource.ts — the SVG builder in Database mode (2026-12-18,
// stage 2 of docs/current/sor/library-db.md; user: "it starts using only
// information from the DB about these icons, not from the folder any more…
// templates saved in the DB immediately after creating or changing").
//   loadFromLibrary — the icon list, usage, similarity index, templates and
//     artboards come from the helper's database; SVG code is fetched from it
//     when a picture needs it. No folder is read.
//   loadLibraryIcons — an icon was approved or changed (2026-12-26): only it is
//     asked for, and every artboard that has it is drawn with it.
//   bringSheets     — sheets that had left with an icon are in the database again (2026-12-28).
//   leaveLibrary    — back on Folders: the database's library is let go and the
//     folder's own templates and artboards are shown again (2026-12-26,
//     sheetworlds.ts); the folder is opened again by useBuilderBoot.ts.
//   pushLibraryLists — every change of the templates / artboards is sent to the
//     database (only what changed, since the last send).
// A database that holds no templates yet never empties the lists the app has:
// they are sent up instead. Nothing is sent before the database's own lists are
// on the screen: they arrive together with its icons, or not at all.
import { iconIndexes, iconSvgs, listArtboards, listIcons, listTemplates, putArtboards, putTemplates } from "../../lib/library/client";
import { libraryArtboardOf, libraryTemplateOf } from "../../lib/library/importplan";
import { parseArtboards, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { withFound, withLost } from "../../lib/svgBuilder/losticons";
import type { SheetLists } from "../../lib/svgBuilder/removal";
import { parseTemplates, type SheetTemplate } from "../../lib/svgBuilder/templates";
import { libraryMode } from "../../state/librarymode";
import { loadBridgeConfig } from "../../upload/configstore";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import type { BuilderDiscovery } from "../discovery";
import { createLibraryRepository, discoveryFromLibrary, discoveryWith, listDiff } from "../librarysource";
import { savedLists } from "../model";
import { onDatabase } from "../sheetworld";
import { sheetsChanged } from "../../library/filefollow";
import { storeArtboards } from "./artboards";
import { listsWithStage, showLists } from "./sheetworlds";

type Get = () => BuilderActionContext;

export function librarySourceActions(get: Get): Pick<BuilderActions, "loadFromLibrary" | "loadLibraryIcons" | "bringSheets" | "leaveLibrary" | "pushLibraryLists"> {
  return {
    loadFromLibrary: () => { void loadFromLibrary(get); },
    loadLibraryIcons: (ids) => { void loadLibraryIcons(get, ids); },
    bringSheets: (ids) => { void bringSheets(get, ids); },
    leaveLibrary: () => leaveLibrary(get),
    pushLibraryLists: () => pushLibraryLists(get),
  };
}

/** What the database was last sent (id → the object), so only changes travel. */
const sent = { templates: new Map<string, SheetTemplate>(), artboards: new Map<string, FinalArtboard>() };

function markSent(templates: readonly SheetTemplate[], artboards: readonly FinalArtboard[]): void {
  sent.templates = new Map(templates.map((t) => [t.id, t]));
  sent.artboards = new Map(artboards.map((a) => [a.id, a]));
}

/** These left the database, not by this list: nothing is asked of it about them, and one that is still wanted here is sent as new. */
export function forgetSentSheets(ids: readonly string[]): void {
  for (const id of ids) sent.artboards.delete(id);
}

/** Tests: forget what was sent. */
export function resetLibrarySent(): void {
  markSent([], []);
}

const svgFetcher = (base: string) => async (ids: readonly string[]): Promise<Record<string, string>> => {
  const got = await iconSvgs(ids, base);
  return got.ok ? got.value.svgs : {};
};

/** The app went to Folders while the database was asked: a late answer never replaces the folder's library (2026-12-22). */
const leftDatabase = (): boolean => libraryMode() !== "database";

export interface Arrived { templates: SheetTemplate[]; artboards: FinalArtboard[]; removed: Readonly<Record<string, string>> }

/** The database's lists as they are in it; the reason when it did not give both: half an answer would leave the app without its artboards (2026-12-25). */
export async function listsFrom(base: string): Promise<Arrived | string> {
  const [tpls, arts] = await Promise.all([listTemplates(base), listArtboards(base)]);
  if (!tpls.ok) return tpls.reason;
  if (!arts.ok) return arts.reason;
  const templates = parseTemplates(tpls.value.templates.map((t) => t.json));
  return { templates, artboards: parseArtboards(arts.value.artboards.map((a) => a.json), new Set(templates.map((t) => t.id))), removed: arts.value.removed ?? {} };
}

/** Icons deleted while the builder was not open: the database knows which of them are on an artboard (2026-12-26, losticons.ts). */
function withLostNotes(got: Arrived, discovery: BuilderDiscovery): FinalArtboard[] {
  const known = new Set(discovery.assets.map((a) => a.id)), gone = Object.entries(got.removed).filter(([id]) => !known.has(id));
  return withFound(withLost(got.artboards, new Map(gone), new Date().toISOString()), (id) => known.has(id));
}

/** The database's icons and its templates and artboards take the screen in one step. An empty database is given what the app has. */
function adopt(get: Get, got: Arrived, discovery: BuilderDiscovery, base: string): void {
  const ctx = get(), icons = { discovery, libraryRepo: createLibraryRepository(discovery.assets, svgFetcher(base)), svgTexts: {} };
  if (got.templates.length > 0) {
    markSent(got.templates, got.artboards); // a new note goes to the database with the next send
    return showLists(ctx, "database", { templates: got.templates, artboards: withLostNotes(got, discovery) }, icons);
  }
  const lists = ctx.model.templates.length > 0 ? listsWithStage(ctx) : savedLists();
  markSent([], []); // this database was sent nothing yet, whatever another one was (2026-12-22)
  showLists(ctx, "database", lists, icons);
  void sendLists(get, lists);
}

const unavailable = (reason: string): string => `Database not available — ${reason}. Switch to 📁 Folders to work from a folder.`;

export async function loadFromLibrary(get: Get): Promise<void> {
  const base = loadBridgeConfig().url;
  get().setBusy("Loading the library from the database…");
  try {
    await sending; // the last changes of a moment ago are in it before it is read
    const [icons, indexes, lists] = await Promise.all([listIcons(base), iconIndexes(base), listsFrom(base)]);
    if (leftDatabase()) return;
    if (!icons.ok) return get().say(unavailable(icons.reason), true);
    if (typeof lists === "string") return get().say(unavailable(lists), true);
    const discovery = discoveryFromLibrary(icons.value.icons, indexes.ok ? indexes.value.indexes : {});
    adopt(get, lists, discovery, base);
    const n = discovery.assets.length;
    // 2026-12-30: no more "approve them again by hand" — an approval goes to the database by itself (library/approvalretry.ts)
    get().say(n === 0 ? "The database has no icons yet" : `Database: ${n} approved icon${n === 1 ? "" : "s"} loaded`, n === 0);
  } finally {
    get().setBusy(null);
  }
}

/** "“Apple” is saved in the database — 3 artboards show the new drawing" — nothing when no artboard has it. */
function sayRedrawn(ctx: BuilderActionContext, redrawn: readonly BuilderIconAsset[]): void {
  const ids = new Set(redrawn.map((a) => a.id)), on = ctx.model.artboards.filter((a) => a.placedIds.some((id) => ids.has(id))).length;
  if (on === 0) return;
  const what = redrawn.length === 1 ? `“${redrawn[0].label}” is` : `${redrawn.length} icons are`;
  ctx.say(`${what} saved in the database — ${on} artboard${on === 1 ? " shows" : "s show"} the new drawing${redrawn.length === 1 ? "" : "s"}. Finished files follow by themselves`);
}

/**
 * An artboard names its icons, so exchanging the icon here is all it takes: the stage, the pictures and the next export
 * draw the current one (docs/current/sor/library-db-linked.md).
 */
async function loadLibraryIcons(get: Get, ids: readonly string[]): Promise<void> {
  const base = loadBridgeConfig().url;
  const [icons, indexes] = await Promise.all([listIcons(base, ids), iconIndexes(base, ids)]);
  if (leftDatabase()) return;
  const { discovery, libraryRepo, svgTexts } = get().model;
  if (!icons.ok || discovery === null || libraryRepo === null) return loadFromLibrary(get); // it says why
  const had = new Map(discovery.assets.map((a) => [a.id, a])), next = discoveryWith(discovery, icons.value.icons, indexes.ok ? indexes.value.indexes : {});
  const redrawn = next.assets.filter((a) => { const old = had.get(a.id); return old !== undefined && old !== a && (old.fingerprint !== a.fingerprint || old.version !== a.version); });
  const changed = new Set(redrawn.map((a) => a.id));
  get().dispatch({ svgTexts: Object.fromEntries(Object.entries(svgTexts).filter(([id]) => !changed.has(id))) });
  get().dispatch({ discovery: next, libraryRepo: libraryRepo.renewed(next.assets, changed) });
  sayRedrawn(get(), redrawn);
}

/** They join the list as the database has them (library/iconleaves.ts): an icon they had is approved again. */
async function bringSheets(get: Get, ids: readonly string[]): Promise<void> {
  const got = await listsFrom(loadBridgeConfig().url), ctx = get(), { artboards, discovery } = ctx.model, had = new Set(artboards.map((a) => a.id));
  if (leftDatabase() || typeof got === "string" || discovery === null) return;
  const back = got.artboards.filter((a) => ids.includes(a.id) && !had.has(a.id));
  if (back.length === 0) return;
  for (const a of back) sent.artboards.set(a.id, a);
  const known = new Set(discovery.assets.map((a) => a.id)); // the icon came back a moment ago: the list here may still say it is lost (2026-12-30)
  storeArtboards(ctx, [...withFound(artboards, (id) => known.has(id)), ...withLostNotes({ ...got, artboards: back }, discovery)]);
}

/**
 * Back on Folders: what the stage shows is saved in the database first, then its library goes and the folder's own lists
 * are shown; the remembered folder is opened and scanned by the tab's start (useBuilderBoot.ts).
 */
export function leaveLibrary(get: Get): void {
  const ctx = get(), live = ctx.model.libraryRepo !== null;
  if (live && onDatabase()) void sendLists(get, listsWithStage(ctx));
  if (onDatabase()) showLists(ctx, "folder", savedLists(), live ? { libraryRepo: null, discovery: null, svgTexts: {} } : {});
  if (live) ctx.scanRefs.scanKey.current = null;
}

/** Sends the templates and artboards that changed since the last send; a refusal is said once (false) and tried again at the next change. */
export async function pushLibraryLists(get: Get): Promise<boolean> {
  const m = get().model;
  return m.libraryRepo === null || !onDatabase() ? true : sendLists(get, m);
}

/** One send at a time, in order. */
let sending: Promise<unknown> = Promise.resolve();
function sendLists(get: Get, lists: SheetLists): Promise<boolean> {
  const run = sending.then(() => sendNow(get, lists));
  sending = run.catch(() => undefined);
  return run;
}

async function sendNow(get: Get, lists: SheetLists): Promise<boolean> {
  const base = loadBridgeConfig().url;
  const t = listDiff(sent.templates, lists.templates), a = listDiff(sent.artboards, lists.artboards);
  if (t.changed.length + t.removed.length + a.changed.length + a.removed.length === 0) return true;
  // artboards first: a database with templates and no artboards would hand its empty list back at the next start (2026-12-25)
  const aOut = await putArtboards(a.changed.map(libraryArtboardOf), a.removed, base);
  const tOut = aOut.ok ? await putTemplates(t.changed.map(libraryTemplateOf), t.removed, base) : aOut;
  if (!tOut.ok) {
    get().say(`Not saved to the database — ${tOut.reason}. ${onDatabase() ? "The change is kept here and sent with the next one." : "The last change made on 🗄 Database is not in it."}`, true);
    return false;
  }
  markSent(lists.templates, lists.artboards);
  sheetsChanged(a.changed.filter((x) => x.lost !== undefined).map((x) => x.id)); // one that waited for an icon may be complete now
  return true;
}
