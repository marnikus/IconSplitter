// reviewundo.ts — the SVG review decision's cross-tab path (RULE 12, I-41).
// A version's review lives in the pair's OWN file beside the images, so this
// module reads the remembered root handle, finds the pair file from the source
// index (id -> AI image path) and writes the version back. A mounted Generate
// SVG panel binds itself here first, so a click and an undo both land in the
// same code path.
//
// Remove in SVG to upload / Upload (2026-11-06) declines an item from another
// tab: its record names WHERE the pair file is (`at`: that tab's remembered
// folder + the path), so the write lands even when Generate SVG never listed
// it. Every applied change is announced (`onSvgReviewsWritten`) so each list
// follows a click, an undo and a redo the same way.

import { decideInDatabase } from "../library/decide";
import { libraryMode } from "../state/librarymode";
import { rootAccess, workingRoot } from "../state/tabroot";
import { withReview, type PairMeta } from "../lib/pairmeta";
import type { ReviewStatus } from "../lib/svgmodel";
import type { DirHandleLike } from "../lib/fs";
import { mapLimited } from "../lib/limiter";
import { savePairFiles, type PairSave } from "../selection/pairsave";
import { loadMetaAt, loadPairAt } from "../selection/pairstore";
import { metaFromRecord } from "../selection/pairrecord";
import { loadSourceIndex, metaPathOfEntry, type IndexEntry } from "../state/sourceindex";

export { SVG_HANDLE_KEY } from "../state/handlekeys";
import { SVG_HANDLE_KEY } from "../state/handlekeys";

/**
 * One decision a history entry carries: which source, and the ITEM status it
 * had (2026-10-20). No version: the status covers the whole row.
 */
export interface SvgReviewRec {
  id: string;
  review: ReviewStatus;
  /** Where the pair file is, when the decision comes from another tab's list. */
  at?: ReviewAt;
  /** There was no pair file when the item was removed (2026-12-26): the lists and the database follow all the same, also on Undo. */
  noFile?: boolean;
  /** Removed from Generate SVG's list on 🗄 Database: its row goes too; a plain ✕ leaves it there as declined (2026-12-28). */
  offList?: boolean;
  /** Announced only (2026-12-30): written into the database itself, not into a pair file — nothing has to follow it there. */
  database?: boolean;
}

/**
 * What became of one decision. "same": its file says so already. "gone": the folder has no file for it. "nowhere": no folder
 * is known. "locked": the browser may not read the folder — never taken for "gone". The other two changed nothing.
 */
export type ReviewResult = "written" | "same" | "gone" | "nowhere" | "locked" | "failed" | "busy";
/** By item id; filled by a write for a caller that says more than yes or no. */
export type ReviewResults = Map<string, ReviewResult>;
export const isAway = (result: ReviewResult | undefined): boolean => result === "gone" || result === "nowhere";

/** A tab's remembered folder (its handle key) and the pair file's path in it. */
export interface ReviewAt {
  handleKey: string;
  metaPath: string;
}

type ReviewListener = (recs: readonly SvgReviewRec[]) => void;
const listeners = new Set<ReviewListener>();

/** Every list that shows items by their Generate SVG decision follows this. */
export function onSvgReviewsWritten(fn: ReviewListener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Decisions just written into the database, until they are announced: said by where they were written, not by the switch now (2026-12-30). */
const inDatabase = new Set<string>();

/** Tells every list which item decisions just reached their files (or the database: `database`). */
export function announceSvgReviews(recs: readonly SvgReviewRec[]): void {
  if (recs.length === 0) return;
  const told = recs.map((rec) => (inDatabase.delete(rec.id) ? { ...rec, database: true } : rec));
  for (const fn of [...listeners]) fn(told);
}

export interface SvgReviewPatch {
  recs: SvgReviewRec[];
}

export type SvgReviewApplier = (patch: SvgReviewPatch, results: ReviewResults) => Promise<boolean>;

let live: SvgReviewApplier | null = null;

/** A mounted Generate SVG panel claims the apply path; unmount releases it. */
export function bindSvgReviewApplier(apply: SvgReviewApplier): () => void {
  live = apply;
  return () => {
    if (live === apply) live = null;
  };
}

/** The decisions that hold now, as the lists hear them: written or so already, and those that never had a file. */
function settled(recs: readonly SvgReviewRec[], results: ReviewResults, changed: boolean): SvgReviewRec[] {
  return recs.flatMap((rec) => {
    const result = results.get(rec.id);
    if (isAway(result)) return rec.noFile === true ? [rec] : [];
    if (result === "written" || result === "same" || (result === undefined && changed)) return [{ ...rec, ...(rec.noFile === undefined ? {} : { noFile: undefined }) }];
    return [];
  });
}

/** Apply a review change. False means "nothing changed". A decision that cannot be saved throws; the ones that were saved are told all the same. */
export async function applySvgReviewPatch(patch: SvgReviewPatch, results: ReviewResults = new Map()): Promise<boolean> {
  let changed = false;
  try {
    changed = live ? await live(patch, results) : await writeReviews(patch.recs, results);
  } finally {
    announceSvgReviews(settled(patch.recs, results, changed));
  }
  return changed || patch.recs.some((rec) => rec.noFile === true && isAway(results.get(rec.id)));
}

/** Writes decisions where the app works now, no list involved: into the database on 🗄 Database (2026-12-28), else into the pair files. */
export const writeReviews = (recs: readonly SvgReviewRec[], results: ReviewResults = new Map()): Promise<boolean> =>
  libraryMode() === "database" ? writeReviewsToDatabase(recs, results) : writeReviewsToFiles(recs, results);

/** No folder is looked for: ✕ takes the icon out of the database, ✓ brings it back. One it did not take throws. */
async function writeReviewsToDatabase(recs: readonly SvgReviewRec[], results: ReviewResults): Promise<boolean> {
  const { done, reason } = await decideInDatabase(recs);
  for (const rec of recs) results.set(rec.id, done.has(rec.id) ? "written" : "failed");
  for (const id of done) inDatabase.add(id);
  if (done.size < recs.length) throw new Error(`${recs.length - done.size} decision(s) could not be saved — ${reason ?? "the database refused"}`);
  return done.size > 0;
}

/** Writes each decision straight into its pair file (no list involved). */
export async function writeReviewsToFiles(recs: readonly SvgReviewRec[], results: ReviewResults = new Map()): Promise<boolean> {
  const placeOf = createPlaces(), byRoot = new Map<DirHandleLike, Array<PairSave & { id: string }>>();
  const next = await mapLimited(recs, READ_AT_ONCE, async (rec) => ({ id: rec.id, next: await saveOf(await placeOf(rec), rec) }));
  for (const { id, next: n } of next) {
    if (typeof n === "string") results.set(id, n); else byRoot.set(n.root, [...(byRoot.get(n.root) ?? []), { id, ...n.save }]);
  }
  for (const [root, saves] of byRoot) {
    const failed = await savePairFiles(root, saves);
    for (const { id, path } of saves) results.set(id, failed.has(path) ? await lostBecause(root, path) : "written");
  }
  const lost = [...byRoot.values()].flat().filter(({ id }) => results.get(id) === "failed" || results.get(id) === "locked").length;
  if (lost > 0) throw new Error(`${lost} decision(s) could not be saved`);
  return [...results.values()].includes("written");
}

/** Why a pair file could not be read or written: it is there, the browser may not look, or it is gone. */
export async function lostBecause(root: DirHandleLike, relPath: string): Promise<ReviewResult> {
  if (!(await loadMetaAt(root, relPath)).missing) return "failed";
  return (await rootAccess(root)) === "locked" ? "locked" : "gone";
}

/** Pair files the browser reads at a time. */
const READ_AT_ONCE = 16;

/** A pair file to write: the folder, the path, and the record to rebuild if it is gone. */
interface Place { root: DirHandleLike; relPath: string; rebuild: PairMeta | null }

/**
 * The remembered folders for ONE piece of work, each fetched once: the browser's store hands out a new object every time,
 * and the same folder would look like another one for every icon (2026-12-26: 1,407 icons were 1,407 requests).
 */
function createRoots(): (key: string) => Promise<DirHandleLike | null> {
  const roots = new Map<string, Promise<DirHandleLike | null>>();
  return (key) => {
    const root = roots.get(key) ?? workingRoot(key);
    roots.set(key, root);
    return root;
  };
}

/** Where decisions' pair files are: folder and path (the library database follows approvals from there, 2026-12-18). For one piece of work. */
export function createReviewPlaces(): (rec: SvgReviewRec) => Promise<{ root: DirHandleLike; metaPath: string } | null> {
  const rootOf = createRoots(), placeOf = createPlaces(rootOf);
  return async (rec) => {
    if (isAt(rec.at)) { // the place itself: no need of the index, which is long
      const root = await rootOf(rec.at.handleKey);
      return root === null ? null : { root, metaPath: rec.at.metaPath };
    }
    const place = await placeOf(rec);
    return place === null ? null : { root: place.root, metaPath: place.relPath };
  };
}

/** The record's own place first; else Generate SVG's folder through the source index. */
function createPlaces(rootOf = createRoots()): (rec: SvgReviewRec) => Promise<Place | null> {
  let index: ReturnType<typeof loadSourceIndex> | null = null;
  return async (rec) => {
    index ??= loadSourceIndex();
    const entry = index.get(rec.id);
    if (isAt(rec.at)) {
      const root = await rootOf(rec.at.handleKey);
      const rebuild = rec.at.handleKey === SVG_HANDLE_KEY && entry !== undefined ? metaFromIndex(entry, rec) : null;
      return root === null ? null : { root, relPath: rec.at.metaPath, rebuild };
    }
    const root = await rootOf(SVG_HANDLE_KEY);
    if (root === null || entry === undefined) return null;
    const relPath = metaPathOfEntry(entry);
    return relPath === "" ? null : { root, relPath, rebuild: metaFromIndex(entry, rec) };
  };
}

/** History payloads are validated on use (RULE 13). */
function isAt(at: unknown): at is ReviewAt {
  const v = at as Partial<ReviewAt> | null | undefined;
  return typeof v?.handleKey === "string" && typeof v.metaPath === "string" && v.metaPath !== "";
}

/** The pair's record with this decision, or why there is nothing to write. */
async function saveOf(place: Place | null, rec: SvgReviewRec): Promise<{ root: DirHandleLike; save: PairSave } | ReviewResult> {
  if (place === null) return "nowhere";
  const { path, ...read } = await loadPairAt(place.root, place.relPath), meta = read.meta ?? place.rebuild;
  if (meta === null) return lostBecause(place.root, path);
  return meta.review === rec.review ? "same" : { root: place.root, save: { path, meta: withReview(meta, rec.review) } };
}

/** A pair file rebuilt from the index when the real one is gone or unreadable. */
function metaFromIndex(entry: IndexEntry, rec: SvgReviewRec): PairMeta {
  return metaFromRecord({
    pair_id: rec.id, source: null, ai_result: entry.relPath,
    decision: "pending", reviewed_at: new Date(0).toISOString(),
  });
}

/** The item's review status right now (a history entry's `before`). */
export async function currentReview(root: DirHandleLike, source: { id: string }): Promise<ReviewStatus | null> {
  const entry = loadSourceIndex().get(source.id);
  if (!entry) return null;
  const read = await loadMetaAt(root, metaPathOfEntry(entry));
  return read.meta ? read.meta.review : null;
}

export type { PairMeta };
