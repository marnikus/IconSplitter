// sheetfollower.ts — a finished sheet's SVG and EPS are made again by themselves after an icon on it was changed
// (2026-12-27, docs/current/sor/library-sheets-follow.md; user: "it is already in the DB and all icons are linked, why does
// it not do so automatically?"). 🗄 Database only. The database says which files are older than a drawing; each sheet is
// taken from the database with its icons, never from this page's lists, which another window may have left behind. The work
// is on the page's own thread, so it waits while the page is used (lib/pagerest.ts), while an upload, an export or an
// import runs, and in every window but one. It runs on every tab: the SVG builder need not have been opened (Workbench.tsx);
// when it is, it says what it is busy with and what was changed in it.
import { useEffect } from "react";
import { drawnIcons, uncounted, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { cellsIn } from "../lib/svgBuilder/artboardcells";
import { DEFAULT_SEED, DEFAULT_SELECTION_RECIPE } from "../lib/svgBuilder/selection";
import { beginFileLoad, type FileLoad } from "../lib/fileload";
import { iconSvgs, listIcons, putArtboards, putPackages } from "../lib/library/client";
import { askFileLinks, problemsIn, type FileProblem } from "../lib/library/filelinks";
import { libraryArtboardOf } from "../lib/library/importplan";
import { watchPageRest, type PageRest } from "../lib/pagerest";
import { markRunning, runningKeys } from "../lib/runbusy";
import { breather, sleep } from "../lib/yield";
import { textFontsReady } from "../lib/upload/textoutline";
import { onLibraryChanged } from "../library/approvalsync";
import { packagesSaved } from "../library/packagenotes";
import type { PackageSave } from "../library/packageroot";
import { followState, isFollowed, noteFailed, onGoOn, setFollow } from "../library/sheetfollow";
import { beforeDatabaseSwitch } from "../library/switchdb";
import { log } from "../log/logstore";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { loadBridgeConfig, loadGeminiConfig } from "../upload/configstore";
import { listsFrom, pushLibraryLists } from "./actions/librarysource";
import { noteFinished, packageOf, sheetDbSettings, type SheetMake } from "./actions/sheetdbsave";
import type { SheetSource } from "./actions/sheetmake";
import type { BuilderActionContext } from "./actiontypes";
import { recordsOf } from "./keptfiles";
import { assetOfLibrary } from "./librarysource";
import { loadBuilderPrompt } from "./promptstore";

type Get = () => BuilderActionContext;

/** After the last change; the page's rest before a sheet; how often it is looked at; after a refusal of the database; sheets sent together. */
export const followTiming = { gatherMs: 1200, restMs: 1200, lookMs: 300, againMs: 60_000, group: 12 };
const KEY = "sheet-files", LOCK = "iconsplitter.sheet-files";
/** A generation waits for its provider most of the time, and may take hours. */
const NO_HINDRANCE = new Set([KEY, "svg"]);
/** While the app moves to another database nothing is begun. */
const SWITCH_MS = 10_000;

/** `untold`: sheets that have new files, which the lists have not heard of yet. */
interface Follower { signal: AbortSignal; rest: PageRest; heldUntil: number; untold: string[] }

/** The builder, while its tab was opened and it has the database's sheets. */
let builder: Get | null = null;
export function joinFollower(get: Get): () => void {
  builder = get;
  return () => { if (builder === get) builder = null; };
}

const over = (f: Follower): boolean => f.signal.aborted || followState().stopped || libraryMode() !== "database";
function hasTime(f: Follower): boolean {
  if ((builder?.().model.busy ?? null) !== null || Date.now() < f.heldUntil) return false;
  return !runningKeys().some((key) => !NO_HINDRANCE.has(key)) && f.rest.resting(followTiming.restMs);
}

/** Words become shapes with the computer's fonts: a page behind another window does not get them, and waits until it is seen. */
const fontsLater = async (): Promise<boolean> => sheetDbSettings().expandText && !(await textFontsReady()) && document.hidden;

/** The finished sheets that show an older drawing and were not tried yet. */
async function dueSheets(): Promise<FileProblem[]> {
  const got = await askFileLinks(loadBridgeConfig().url), links = got.ok ? got.value.links : null;
  return typeof links === "object" && links !== null ? problemsIn(new Map(Object.entries(links))).filter((p) => isFollowed(p, followState())) : [];
}

/** These sheets, their templates and their icons as the database has them now. */
async function fromDatabase(f: Follower, ids: readonly string[]): Promise<SheetMake> {
  const base = loadBridgeConfig().url;
  if (builder !== null) await pushLibraryLists(builder); // what was changed there a moment ago is in it first
  const lists = await listsFrom(base);
  if (typeof lists === "string") throw new Error(lists);
  const icons = [...new Set(lists.artboards.filter((a) => ids.includes(a.id)).flatMap(drawnIcons))];
  const [rows, svgs, had] = await Promise.all([listIcons(base, icons), iconSvgs(icons, base), recordsOf(ids, base)]);
  if (!rows.ok) throw new Error(rows.reason);
  if (!svgs.ok) throw new Error(svgs.reason);
  const model = { templates: lists.templates, artboards: lists.artboards, prompt: loadBuilderPrompt(), gemini: loadGeminiConfig(), seed: DEFAULT_SEED, recipe: DEFAULT_SELECTION_RECIPE };
  const source: SheetSource = { model, assets: rows.value.icons.map(assetOfLibrary) };
  return { get: () => source, settings: sheetDbSettings(), texts: svgs.value.svgs, signal: f.signal, had, itself: true };
}

/** One sheet's files; null = they cannot be made, the reason is noted. */
async function made(make: SheetMake, p: FileProblem): Promise<PackageSave | null> {
  try {
    const files = await packageOf(make, p.id);
    noteFailed(p, null);
    return files;
  } catch (error) {
    if (!make.signal.aborted) noteFailed(p, error instanceof Error ? error.message : "its files could not be made");
    return null;
  }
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

async function send(f: Follower, source: SheetSource, files: readonly PackageSave[]): Promise<void> {
  if (files.length === 0 || f.signal.aborted || libraryMode() !== "database") return;
  const sent = await putPackages(files, [], loadBridgeConfig().url);
  if (!sent.ok) throw new Error(sent.reason);
  f.untold.push(...files.map((p) => p.id));
  await countUse(source, new Set(files.map((p) => p.id)));
}

/** Makes these while the page rests, sends what is made, and answers how many were taken. */
async function group(f: Follower, due: readonly FileProblem[], load: FileLoad): Promise<number> {
  markRunning(KEY, true); // no reload of the page and no other database until it is sent
  try {
    const make = await fromDatabase(f, due.map((p) => p.id)), files: PackageSave[] = [], breathe = breather();
    let taken = 0;
    for (; taken < due.length && !over(f) && hasTime(f); taken++) {
      const one = await made(make, due[taken]);
      if (one !== null) files.push(one);
      load.settle();
      await breathe();
    }
    await send(f, make.get(), files);
    return taken;
  } finally {
    markRunning(KEY, false);
  }
}

function noteRound(tried: readonly FileProblem[]): void {
  if (tried.length === 0) return;
  const { failed } = followState(), bad = tried.filter((p) => failed.has(p.id)), n = tried.length - bad.length;
  log({ level: bad.length > 0 ? "warn" : "info", feature: "library", action: "sheets-followed",
    detail: `An icon was changed: the files of ${n} sheet${n === 1 ? "" : "s"} were made again${bad.length === 0 ? "" : ` · ${bad.length} could not be made: ${failed.get(bad[0].id)?.reason}`}` });
}

/** The lists hear of the new files once, when the work ends or waits: the Upload tab lists all and draws its pictures anew each time. */
function tell(f: Follower): void {
  if (f.untold.length > 0) packagesSaved(f.untold.splice(0));
}

async function round(f: Follower): Promise<void> {
  const asked = over(f) ? [] : await dueSheets(), due = [...asked];
  if (due.length === 0) return;
  const load = beginFileLoad("sheets-follow", "Making the files of sheets with a changed icon again", { total: asked.length, delayMs: 1000 });
  try {
    while (due.length > 0 && !over(f)) {
      if (hasTime(f) && !(await fontsLater())) due.splice(0, await group(f, due.slice(0, followTiming.group), load));
      else { tell(f); await sleep(followTiming.lookMs); }
    }
  } finally {
    load.end();
    tell(f);
    noteRound(asked.slice(0, asked.length - due.length));
  }
}

/** Two windows of the app never make the same files: the second waits, and then finds nothing to do. */
async function alone(work: () => Promise<void>): Promise<void> {
  const locks = navigator.locks as LockManager | null | undefined; // none on a page that is not local or https
  if (!locks) return work();
  await locks.request(LOCK, work); // one that was ended meanwhile gets its turn and does nothing
}

/** From now on, until the answer is called. */
function followSheets(): () => void {
  const end = new AbortController(), f: Follower = { signal: end.signal, rest: watchPageRest(), heldUntil: 0, untold: [] };
  let timer: ReturnType<typeof setTimeout> | null = null, busy = false, again = false;
  const wake = (ms = followTiming.gatherMs) => {
    if (busy) { again = true; return; }
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void run(); }, ms);
  };
  const run = async () => {
    busy = true;
    const reason = await alone(() => round(f)).then(() => null, (error: unknown) => (error instanceof Error ? error.message : "the database does not answer"));
    busy = false;
    if (f.signal.aborted) return;
    if (reason !== null) log({ level: "warn", feature: "library", action: "sheets-follow-failed", detail: `Files of changed sheets were not saved — ${reason}. Tried again in a minute` });
    if (again) { again = false; wake(); } else if (reason !== null) wake(followTiming.againMs);
  };
  const offs = [
    onLibraryChanged((news) => { if (news === "all" || news.saved.length > 0) wake(); }), onGoOn(() => wake(0)),
    beforeDatabaseSwitch(async () => { f.heldUntil = Date.now() + SWITCH_MS; return true; }),
  ];
  setFollow({ on: true });
  wake();
  return () => {
    end.abort();
    if (timer !== null) clearTimeout(timer);
    for (const off of offs) off();
    f.rest.end();
    setFollow({ on: false });
  };
}

/** On 🗄 Database the finished sheets follow their icons, whatever tab is open. */
export function useSheetsFollow(): void {
  const on = useLibraryMode() === "database";
  useEffect(() => (on ? followSheets() : undefined), [on]);
}
