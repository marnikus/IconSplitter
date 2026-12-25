// actions/librarysource.ts — the SVG builder in Database mode (2026-12-18,
// stage 2 of docs/current/sor/library-db.md; user: "it starts using only
// information from the DB about these icons, not from the folder any more…
// templates saved in the DB immediately after creating or changing").
//   loadFromLibrary — the icon list, usage, similarity index, templates and
//     artboards come from the helper's database; SVG code is fetched from it
//     when a picture needs it. No folder is read.
//   leaveLibrary    — back on Folders: the database's library is let go and the
//     opened folder (if any) is scanned as always.
//   pushLibraryLists — every change of the templates / artboards is sent to the
//     database (only what changed, since the last send).
// A database that holds no templates yet never empties the lists the app has:
// they are sent up instead.
import { iconIndexes, iconSvgs, listArtboards, listIcons, listTemplates, putArtboards, putTemplates } from "../../lib/library/client";
import { libraryArtboardOf, libraryTemplateOf } from "../../lib/library/importplan";
import { parseArtboards, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { parseTemplates, type SheetTemplate } from "../../lib/svgBuilder/templates";
import { libraryMode } from "../../state/librarymode";
import { loadBridgeConfig } from "../../upload/configstore";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { saveArtboards } from "../artboardstore";
import { createLibraryRepository, discoveryFromLibrary, listDiff } from "../librarysource";
import { saveTemplates } from "../templatestore";

type Get = () => BuilderActionContext;

export function librarySourceActions(get: Get): Pick<BuilderActions, "loadFromLibrary" | "leaveLibrary" | "pushLibraryLists"> {
  return {
    loadFromLibrary: () => { void loadFromLibrary(get); },
    leaveLibrary: () => leaveLibrary(get()),
    pushLibraryLists: () => pushLibraryLists(get),
  };
}

/** What the database was last sent (id → the object), so only changes travel. */
const sent = { templates: new Map<string, SheetTemplate>(), artboards: new Map<string, FinalArtboard>() };

function markSent(templates: readonly SheetTemplate[], artboards: readonly FinalArtboard[]): void {
  sent.templates = new Map(templates.map((t) => [t.id, t]));
  sent.artboards = new Map(artboards.map((a) => [a.id, a]));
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

/** The database's templates and artboards replace the app's — unless the database has none yet (then the app's are kept and sent). */
async function adoptLists(get: Get, base: string): Promise<void> {
  const [tpls, arts] = await Promise.all([listTemplates(base), listArtboards(base)]);
  if (!tpls.ok || !arts.ok || leftDatabase()) return; // half an answer would leave the app without its artboards (2026-12-25)
  if (tpls.value.templates.length === 0) {
    markSent([], []); // this database was sent nothing yet, whatever another one was (2026-12-22)
    await pushLibraryLists(get);
    return;
  }
  const templates = parseTemplates(tpls.value.templates.map((t) => t.json));
  const artboards = parseArtboards(arts.value.artboards.map((a) => a.json), new Set(templates.map((t) => t.id)));
  get().dispatch({ templates, artboards });
  saveTemplates(templates);
  saveArtboards(artboards);
  markSent(templates, artboards);
}

export async function loadFromLibrary(get: Get): Promise<void> {
  const base = loadBridgeConfig().url;
  get().setBusy("Loading the library from the database…");
  try {
    const [icons, indexes] = await Promise.all([listIcons(base), iconIndexes(base)]);
    if (leftDatabase()) return;
    if (!icons.ok) return get().say(`Database not available — ${icons.reason}. Switch to 📁 Folders to work from a folder.`, true);
    const discovery = discoveryFromLibrary(icons.value.icons, indexes.ok ? indexes.value.indexes : {});
    get().dispatch({ discovery, libraryRepo: createLibraryRepository(discovery.assets, svgFetcher(base)), svgTexts: {} });
    await adoptLists(get, base);
    if (leftDatabase()) return;
    const n = discovery.assets.length;
    get().say(n === 0 ? "The database has no icons yet — open a folder on 📁 Folders and use 🗄 Import approved to database" : `Database: ${n} approved icon${n === 1 ? "" : "s"} loaded — no folder is read`, n === 0);
  } finally {
    get().setBusy(null);
  }
}

/** Back on Folders: the database's library goes; the opened folder is scanned as always. */
export function leaveLibrary(ctx: BuilderActionContext): void {
  if (ctx.model.libraryRepo === null) return;
  ctx.dispatch({ libraryRepo: null, discovery: null, svgTexts: {} });
  ctx.scanRefs.scanKey.current = null;
  ctx.say(ctx.model.root === null ? "Folders: open a folder to see its approved icons" : "Folders: press Rescan to read the opened folder again");
}

/** Sends the templates and artboards that changed since the last send; a refusal is said once (false) and tried again at the next change. */
async function pushLibraryLists(get: Get): Promise<boolean> {
  const m = get().model;
  if (m.libraryRepo === null) return true;
  const base = loadBridgeConfig().url;
  const t = listDiff(sent.templates, m.templates), a = listDiff(sent.artboards, m.artboards);
  if (t.changed.length + t.removed.length + a.changed.length + a.removed.length === 0) return true;
  // artboards first: a database with templates and no artboards would hand its empty list back at the next start (2026-12-25)
  const aOut = await putArtboards(a.changed.map(libraryArtboardOf), a.removed, base);
  const tOut = aOut.ok ? await putTemplates(t.changed.map(libraryTemplateOf), t.removed, base) : aOut;
  if (!tOut.ok) {
    get().say(`Not saved to the database — ${tOut.reason}. The change is kept here and sent with the next one.`, true);
    return false;
  }
  markSent(m.templates, m.artboards);
  return true;
}
