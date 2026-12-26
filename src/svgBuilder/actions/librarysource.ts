// actions/librarysource.ts — the SVG builder in Database mode (2026-12-18,
// stage 2 of docs/current/sor/library-db.md; user: "it starts using only
// information from the DB about these icons, not from the folder any more…
// templates saved in the DB immediately after creating or changing").
//   loadFromLibrary — the icon list, usage, similarity index, templates and
//     artboards come from the helper's database; SVG code is fetched from it
//     when a picture needs it. No folder is read.
//   loadLibraryIcons — an icon was approved or changed (2026-12-26): only it is
//     asked for, and every artboard that has it is drawn with it.
//   leaveLibrary    — back on Folders: the database's library is let go and the
//     opened folder (if any) is scanned as always.
//   pushLibraryLists — every change of the templates / artboards is sent to the
//     database (only what changed, since the last send).
// A database that holds no templates yet never empties the lists the app has:
// they are sent up instead.
import { iconIndexes, iconSvgs, listArtboards, listIcons, listTemplates, putArtboards, putTemplates } from "../../lib/library/client";
import { libraryArtboardOf, libraryTemplateOf } from "../../lib/library/importplan";
import { parseArtboards, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { withFound, withLost } from "../../lib/svgBuilder/losticons";
import { parseTemplates, type SheetTemplate } from "../../lib/svgBuilder/templates";
import { libraryMode } from "../../state/librarymode";
import { loadBridgeConfig } from "../../upload/configstore";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { saveArtboards } from "../artboardstore";
import { createLibraryRepository, discoveryFromLibrary, discoveryWith, listDiff } from "../librarysource";
import { saveTemplates } from "../templatestore";

type Get = () => BuilderActionContext;

export function librarySourceActions(get: Get): Pick<BuilderActions, "loadFromLibrary" | "loadLibraryIcons" | "leaveLibrary" | "pushLibraryLists"> {
  return {
    loadFromLibrary: () => { void loadFromLibrary(get); },
    loadLibraryIcons: (ids) => { void loadLibraryIcons(get, ids); },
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
  const had = parseArtboards(arts.value.artboards.map((a) => a.json), new Set(templates.map((t) => t.id)));
  // icons deleted while the builder was not open: the database knows which of them are on an artboard (2026-12-26, losticons.ts)
  const known = new Set(get().discovery?.assets.map((a) => a.id)), gone = Object.entries(arts.value.removed ?? {}).filter(([id]) => !known.has(id));
  const artboards = withFound(withLost(had, new Map(gone), new Date().toISOString()), (id) => known.has(id));
  get().dispatch({ templates, artboards });
  saveTemplates(templates);
  saveArtboards(artboards);
  markSent(templates, had); // a new note goes to the database with the next send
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

/** "“Apple” is a new drawing now — on 3 artboards" — nothing when no artboard has it. */
function sayRedrawn(ctx: BuilderActionContext, redrawn: readonly BuilderIconAsset[]): void {
  const ids = new Set(redrawn.map((a) => a.id)), on = ctx.model.artboards.filter((a) => a.placedIds.some((id) => ids.has(id))).length;
  if (on === 0) return;
  const what = redrawn.length === 1 ? `“${redrawn[0].label}” is a new drawing now` : `${redrawn.length} icons are new drawings now`;
  ctx.say(`${what} — ${on} artboard${on === 1 ? "" : "s"} drawn with ${redrawn.length === 1 ? "it" : "them"}. Files made before: save or export them again`);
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
