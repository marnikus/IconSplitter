// filefollower.ts — finished files (SVG + EPS) are made again by themselves after their icon was changed (2026-12-27 for
// sheets, 2026-12-28 for single icons too, docs/current/sor/library-sheets-follow.md; user: "it is already in the DB and all
// icons are linked, why does it not do so automatically?"). 🗄 Database only. The database says which files are older than a
// drawing; how they are made is each kind's own (MAKERS), always from the database, never from a page's list, which another
// window may have left behind. It begins as soon as an icon was changed (2027-01-01, user: "it should start updating artboards
// as soon as the icon relevant to this artboard was triggered"): a few are made while the mouse moves, only not while a button
// is held or right after a key; many wait until the page rests (lib/pagerest.ts), for the work is on the page's own thread. It
// waits while an upload, an export or an import runs, and in every window but one. It runs on every tab (Workbench.tsx).
// An approved icon that has no finished files gets its first ones the same way (2027-01-01, user: "if this icon is approved
// then it should save itself. Why is it some in-between?"), after those of changed icons. And what the user changes on a sheet
// or on an icon's files is saved into them as well, a moment after the last change (library-saves-itself.md): only the tab that
// has them knows of it, so the makers are asked (`edited`).
import { useEffect } from "react";
import { beginFileLoad, type FileLoad } from "../lib/fileload";
import { putPackages } from "../lib/library/client";
import { askFileLinks, isEdited, isFirst, problemMark, problemsIn, withEdited, type FileProblem } from "../lib/library/filelinks";
import { watchPageRest, type PageRest } from "../lib/pagerest";
import { markRunning, runningKeys } from "../lib/runbusy";
import { breather, sleep } from "../lib/yield";
import { log } from "../log/logstore";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { sheetFiles } from "../svgBuilder/sheetfollower";
import { loadBridgeConfig } from "../upload/configstore";
import { editedIcons } from "../upload/editedicons";
import { iconFiles } from "../upload/filesupdate";
import { onLibraryChanged } from "./approvalsync";
import { followState, forgetFailed, isFollowed, noteEdited, noteFailed, onFilesEdited, onGoOn, setFollow } from "./filefollow";
import { onPackagesChanged, packagesSaved } from "./packagenotes";
import type { PackageSave } from "./packageroot";
import { beforeDatabaseSwitch } from "./switchdb";

/** These files, as the database has their icons now. */
export interface FilesJob {
  /** Throws with the reason when they cannot be made whole. */
  make: (id: string) => Promise<PackageSave>;
  /** The new files of these are in the database. */
  saved?: (ids: ReadonlySet<string>) => Promise<void>;
}
export interface FilesMaker {
  takes: (p: FileProblem) => boolean;
  /** Something of its own is in the way for now. */
  later?: () => Promise<boolean>;
  /** What was changed in its tab since the files were made; the database cannot tell. */
  edited?: () => Promise<readonly FileProblem[]>;
  open: (ids: readonly string[], signal: AbortSignal) => Promise<FilesJob>;
}
/** In this order: files of changed icons, of sheets with one or changed themselves, of icons with another name or look, the first files of approved icons. */
const KINDS: readonly { is: (p: FileProblem) => boolean; maker: FilesMaker }[] = [
  { is: (p) => iconFiles.takes(p) && !isFirst(p), maker: iconFiles }, { is: sheetFiles.takes, maker: sheetFiles },
  { is: editedIcons.takes, maker: editedIcons }, { is: isFirst, maker: iconFiles },
];

/** After the last change; before a piece of work: free hands for up to `few` files, for more the page's rest; how often it is looked at; after a refusal of the database; how often the lists hear of new files while many are made; files sent together. */
export const followTiming = { gatherMs: 300, handsMs: 250, few: 60, restMs: 1200, lookMs: 150, againMs: 60_000, tellMs: 60_000, group: 12 };
const KEY = "finished-files", LOCK = "iconsplitter.finished-files";
/** A generation waits for its provider most of the time, and may take hours. */
const NO_HINDRANCE = new Set([KEY, "svg"]);
/** While the app moves to another database nothing is begun. */
const SWITCH_MS = 10_000;

/**
 * `news`: something changed since the database was asked; `again`: since this round began. `few`: so little is due that the user need not stop; `due`: how much in all.
 * `untold`: what has new files, which the lists have not heard of yet; `toldAt`: when they last did. `done`: as what a changed item was saved last.
 */
interface Follower { signal: AbortSignal; rest: PageRest; heldUntil: number; news: boolean; again: boolean; few: boolean; due: number; untold: string[]; toldAt: number; done: Map<string, string> }

const over = (f: Follower): boolean => f.signal.aborted || followState().stopped || libraryMode() !== "database";
const mayDisturb = (f: Follower): boolean => (f.few ? f.rest.handsFree(followTiming.handsMs) : f.rest.resting(followTiming.restMs));
const hasTime = (f: Follower): boolean => Date.now() >= f.heldUntil && !runningKeys().some((key) => !NO_HINDRANCE.has(key)) && mayDisturb(f);
const mayWork = async (f: Follower, maker: FilesMaker): Promise<boolean> => !over(f) && hasTime(f) && (await maker.later?.()) !== true;

async function problemsNow(): Promise<FileProblem[]> {
  const got = await askFileLinks(loadBridgeConfig().url), links = got.ok ? got.value.links : null;
  if (typeof links !== "object" || links === null) return [];
  const edited = (await Promise.all([sheetFiles, editedIcons].map((maker) => maker.edited?.() ?? []))).flat();
  noteEdited(edited);
  return withEdited(problemsIn(new Map(Object.entries(links))), edited);
}
/** Saved as it is now, and still "changed": that would go round in a circle. The user is asked instead. */
function circles(f: Follower, p: FileProblem): boolean {
  if (!isEdited(p) || f.done.get(p.id) !== problemMark(p)) return false;
  noteFailed(p, "its files were saved, but they still differ from it");
  return true;
}
/** What is made next, of one kind. */
interface Next { maker: FilesMaker; due: readonly FileProblem[] }
/** The first kind there is; one that has something of its own in the way lets the others go first. */
async function nextOf(due: readonly FileProblem[]): Promise<Next | null> {
  const kinds = KINDS.map(({ is, maker }) => ({ maker, due: due.filter(is) })).filter((kind) => kind.due.length > 0);
  for (const kind of kinds) if ((await kind.maker.later?.()) !== true) return kind;
  return kinds[0] ?? null;
}
const newestFirst = (a: FileProblem, b: FileProblem): number => b.link.at.localeCompare(a.link.at);
/** What is due now, without the ones this round tried; of the approved icons the newest first. */
async function nextDue(f: Follower, tried: ReadonlySet<string>): Promise<Next | null> {
  if (f.signal.aborted || libraryMode() !== "database") return null;
  f.news = false;
  const now = await problemsNow(); // also while it is stopped: the line says what waits
  if (over(f)) return null;
  const due = now.filter((p) => !tried.has(p.id) && isFollowed(p, followState()) && !circles(f, p)), next = await nextOf(due);
  if (next === null) return null;
  const first = isFirst(next.due[0]);
  f.few = due.filter((p) => isFirst(p) === first).length <= followTiming.few;
  f.due = due.length;
  return first ? { ...next, due: [...next.due].sort(newestFirst) } : next;
}

/** One item's files; null = they cannot be made, the reason is noted. */
async function made(job: FilesJob, p: FileProblem, signal: AbortSignal): Promise<PackageSave | null> {
  try {
    return await job.make(p.id);
  } catch (error) {
    if (!signal.aborted) noteFailed(p, error instanceof Error ? error.message : "its files could not be made");
    return null;
  }
}

async function put(files: PackageSave[]): Promise<void> {
  const sent = await putPackages(files, [], loadBridgeConfig().url);
  if (!sent.ok) throw new Error(sent.reason);
}

/** What was removed, saved by hand or changed once more while it was made stays as it is: the database is asked right before. */
async function send(f: Follower, job: FilesJob, files: ReadonlyMap<string, PackageSave>): Promise<void> {
  if (files.size === 0 || f.signal.aborted || libraryMode() !== "database") return;
  const still = new Map((await problemsNow()).map((p) => [problemMark(p), p])), good = [...files].filter(([mark]) => still.has(mark)).map(([, files]) => files);
  if (good.length < files.size) f.news = f.again = true;
  if (good.length === 0) return;
  await put(good);
  f.untold.push(...good.map((p) => p.id));
  for (const p of still.values()) if (isEdited(p) && files.has(problemMark(p))) f.done.set(p.id, problemMark(p));
  await job.saved?.(new Set(good.map((p) => p.id)));
}

/** Makes the first ones while the page rests, sends what is made, and answers the ones that were tried. */
async function group(f: Follower, { maker, due: all }: Next, load: FileLoad): Promise<readonly FileProblem[]> {
  const due = all.slice(0, followTiming.group);
  markRunning(KEY, true); // no reload of the page and no other database until it is sent
  try {
    const job = await maker.open(due.map((p) => p.id), f.signal), files = new Map<string, PackageSave>(), breathe = breather();
    let tried = 0;
    for (; tried < due.length && await mayWork(f, maker); tried++) {
      const one = await made(job, due[tried], f.signal);
      if (one !== null) files.set(problemMark(due[tried]), one);
      load.settle();
      await breathe();
    }
    await send(f, job, files);
    return due.slice(0, tried);
  } finally {
    markRunning(KEY, false);
  }
}

const counted = (n: number, one: string, many: string): string[] => (n === 0 ? [] : [`${n} ${n === 1 ? one : many}`]);
function noteRound(tried: readonly FileProblem[]): void {
  if (tried.length === 0) return;
  const { failed } = followState(), bad = tried.filter((p) => failed.has(p.id)), good = tried.filter((p) => !failed.has(p.id)), first = good.filter(isFirst).length, edited = good.filter(isEdited).length;
  log({ level: bad.length > 0 ? "warn" : "info", feature: "library", action: "files-followed", detail: [
    ...counted(good.length - first - edited, "finished file of a changed icon was made again", "finished files of changed icons were made again"),
    ...counted(edited, "changed artboard was saved again", "changed artboards were saved again"),
    ...counted(first, "approved icon got its finished files", "approved icons got their finished files"),
    ...(bad.length === 0 ? [] : [`${bad.length} could not be made: ${failed.get(bad[0].id)?.reason}`]),
  ].join(" · ") });
}

/** The lists hear of the new files when the work ends, or waits: the Upload tab lists all and draws its pictures anew each time. */
function tell(f: Follower): void {
  f.toldAt = Date.now();
  if (f.untold.length > 0) packagesSaved(f.untold.splice(0));
}
/** While many are made the work waits whenever the user moves: then not each time. */
function tellNow(f: Follower): void {
  if (f.few || Date.now() - f.toldAt >= followTiming.tellMs) tell(f);
}

/** false = there is nothing to wait for any more: it was stopped, or something changed and the database has to be asked anew. */
async function waited(f: Follower, maker: FilesMaker): Promise<boolean> {
  while (!over(f) && !f.news) {
    tellNow(f);
    await sleep(followTiming.lookMs);
    if (await mayWork(f, maker)) return true;
  }
  return false;
}

const barOf = (f: Follower, next: FileProblem): FileLoad =>
  beginFileLoad("files-follow", isFirst(next) ? "Making the finished files of approved icons" : isEdited(next) ? "Saving the changed artboards" : "Making the finished files of changed icons again", { total: f.due, delayMs: 1000 });

/** Each of them once. What is due is asked before every group: much may have been done by hand while it waited. */
async function round(f: Follower): Promise<void> {
  const all: FileProblem[] = [], tried = new Set<string>();
  let next = await nextDue(f, tried), load: FileLoad | null = null;
  try {
    while (next !== null) {
      if (await mayWork(f, next.maker)) {
        load ??= barOf(f, next.due[0]);
        const now = await group(f, next, load);
        for (const p of now) tried.add(p.id);
        all.push(...now);
      } else if (!(await waited(f, next.maker))) return;
      next = await nextDue(f, tried);
    }
  } finally {
    load?.end();
    tell(f);
    noteRound(all);
  }
}

/** Two windows of the app never make the same files: the second waits, and then finds nothing to do. */
async function alone(work: () => Promise<void>): Promise<void> {
  const locks = navigator.locks as LockManager | null | undefined; // none on a page that is not local or https
  if (!locks) return work();
  await locks.request(LOCK, work); // one that was ended meanwhile gets its turn and does nothing
}

/** One round; null = all is well, else why the new files were not saved. */
async function tried(f: Follower): Promise<string | null> {
  const reason = await alone(() => round(f)).then(() => null, (error: unknown) => (error instanceof Error ? error.message : "the database does not answer"));
  if (reason !== null && !f.signal.aborted) log({ level: "warn", feature: "library", action: "files-follow-failed", detail: `New finished files were not saved — ${reason}. Tried again in a minute` });
  return reason;
}

/** What the work begins at. */
const wakers = (wake: (ms?: number) => void): (() => void)[] => [
  onLibraryChanged((news) => { if (news === "all" || news.saved.length > 0) wake(); }), onGoOn(() => wake(0)), onFilesEdited(() => wake(0)),
  onPackagesChanged((news) => { forgetFailed(news.saved); if (news.removed.length > 0) wake(); }), // an approved icon is never left without
];

/** From now on, until the answer is called. */
function followFiles(): () => void {
  const end = new AbortController(), f: Follower = { signal: end.signal, rest: watchPageRest(), heldUntil: 0, news: false, again: false, few: false, due: 0, untold: [], toldAt: 0, done: new Map() };
  let timer: ReturnType<typeof setTimeout> | null = null, busy = false;
  const wake = (ms = followTiming.gatherMs) => {
    f.news = f.again = true;
    if (busy) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void run(); }, ms);
  };
  const run = async () => {
    busy = true;
    f.again = false;
    const reason = await tried(f);
    busy = false;
    if (f.again && !over(f)) wake(); else if (reason !== null && !f.signal.aborted) wake(followTiming.againMs);
  };
  const offs = [...wakers(wake), beforeDatabaseSwitch(async () => { f.heldUntil = Date.now() + SWITCH_MS; return true; })];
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

/** On 🗄 Database finished files follow their icons, whatever tab is open. */
export function useFilesFollow(): void {
  const on = useLibraryMode() === "database";
  useEffect(() => (on ? followFiles() : undefined), [on]);
}
