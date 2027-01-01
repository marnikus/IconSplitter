// sheetfollower.ts — how a finished sheet's SVG and EPS are made again by themselves after an icon on it was changed
// (2026-12-27, docs/current/sor/library-sheets-follow.md), or after the sheet itself was (2027-01-01, editedsheets.ts);
// when it is done is library/filefollower.ts, for single icons too.
// Each sheet is taken from the database with its icons, never from this page's lists, which another window may have left
// behind. The SVG builder need not have been opened; when it is, it says what it is busy with and what was changed in it.
import { drawnIcons, uncounted, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { cellsIn } from "../lib/svgBuilder/artboardcells";
import { withLost } from "../lib/svgBuilder/losticons";
import { DEFAULT_SEED, DEFAULT_SELECTION_RECIPE } from "../lib/svgBuilder/selection";
import { iconSvgs, listIcons, putArtboards } from "../lib/library/client";
import { isOldSheet } from "../lib/library/filelinks";
import { libraryArtboardOf } from "../lib/library/importplan";
import { textFontsReady } from "../lib/upload/textoutline";
import type { FilesMaker } from "../library/filefollower";
import { loadBridgeConfig, loadGeminiConfig } from "../upload/configstore";
import { listsFrom, pushLibraryLists } from "./actions/librarysource";
import { noteFinished, packageOf, type SheetMake } from "./actions/sheetdbsave";
import { sheetDbSettings, type SheetSource } from "./actions/sheetmake";
import type { BuilderActionContext } from "./actiontypes";
import { editedSheets } from "./editedsheets";
import { recordsOf } from "./keptfiles";
import { assetOfLibrary } from "./librarysource";
import { loadBuilderPrompt } from "./promptstore";

type Get = () => BuilderActionContext;

/** The builder, while its tab was opened and it has the database's sheets. */
let builder: Get | null = null;
export function joinFollower(get: Get): () => void {
  builder = get;
  return () => { if (builder === get) builder = null; };
}
/** null = its tab was not opened yet, or it works from a folder. */
export const builderNow = (): BuilderActionContext | null => builder?.() ?? null;

/** Words become shapes with the computer's fonts: a page behind another window does not get them, and waits until it is seen. */
const fontsLater = async (): Promise<boolean> => sheetDbSettings().expandText && !(await textFontsReady()) && document.hidden;

/** These sheets, their templates and their icons as the database has them now. */
async function fromDatabase(ids: readonly string[], signal: AbortSignal): Promise<SheetMake> {
  const base = loadBridgeConfig().url;
  if (builder !== null) await pushLibraryLists(builder); // what was changed there a moment ago is in it first
  const got = await listsFrom(base);
  if (typeof got === "string") throw new Error(got);
  const lists = { ...got, artboards: withLost(got.artboards, new Map(Object.entries(got.removed)), new Date().toISOString()) }; // a banner's icon that was declined gives way to the first one
  const icons = [...new Set(lists.artboards.filter((a) => ids.includes(a.id)).flatMap(drawnIcons))];
  const [rows, svgs, had] = await Promise.all([listIcons(base, icons), iconSvgs(icons, base), recordsOf(ids, base)]);
  if (!rows.ok) throw new Error(rows.reason);
  if (!svgs.ok) throw new Error(svgs.reason);
  const model = { templates: lists.templates, artboards: lists.artboards, prompt: loadBuilderPrompt(), gemini: loadGeminiConfig(), seed: DEFAULT_SEED, recipe: DEFAULT_SELECTION_RECIPE };
  const source: SheetSource = { model, assets: rows.value.icons.map(assetOfLibrary) };
  return { get: () => source, settings: sheetDbSettings(), texts: svgs.value.svgs, signal, had };
}

/** An icon put on a sheet since it was finished counts as used from now on, as after 🗄 Save to DB. Mostly there is none. */
async function countUse(source: SheetSource, ids: ReadonlySet<string>): Promise<void> {
  const cells = cellsIn(source.model.templates), at = new Date().toISOString();
  const fresh = source.model.artboards.flatMap((a): FinalArtboard[] => {
    const icons = ids.has(a.id) ? uncounted(a, cells(a)) : [];
    return icons.length === 0 ? [] : [{ ...a, exportedAt: at, countedIds: [...a.countedIds, ...icons] }];
  });
  if (fresh.length === 0) return;
  if (builder !== null) noteFinished(builder, fresh.map((a) => a.id)); // its list is sent by itself
  else await putArtboards(fresh.map(libraryArtboardOf), [], loadBridgeConfig().url);
}

/** The finished files of a sheet follow the icons on it, and the sheet, by themselves. */
export const sheetFiles: FilesMaker = {
  takes: (p) => isOldSheet(p) || p.kind === "sheetEdited",
  edited: async () => (builder === null ? [] : editedSheets(builder)),
  later: async () => (builder?.().model.busy ?? null) !== null || fontsLater(),
  open: async (ids, signal) => {
    const make = await fromDatabase(ids, signal);
    return { make: (id) => packageOf(make, id), saved: (done) => countUse(make.get(), done) };
  },
};
