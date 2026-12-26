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

import { storedRoot } from "../state/tabroot";
import { withReview, type PairMeta } from "../lib/pairmeta";
import type { ReviewStatus } from "../lib/svgmodel";
import type { DirHandleLike } from "../lib/fs";
import { mapLimited } from "../lib/limiter";
import { savePairFiles, type PairSave } from "../selection/pairsave";
import { loadMetaAt } from "../selection/pairstore";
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
}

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

/** Tells every list which item decisions just reached their files. */
export function announceSvgReviews(recs: readonly SvgReviewRec[]): void {
  if (recs.length === 0) return;
  for (const fn of [...listeners]) fn(recs);
}

export interface SvgReviewPatch {
  recs: SvgReviewRec[];
}

export type SvgReviewApplier = (patch: SvgReviewPatch) => Promise<boolean>;

let live: SvgReviewApplier | null = null;

/** A mounted Generate SVG panel claims the apply path; unmount releases it. */
export function bindSvgReviewApplier(apply: SvgReviewApplier): () => void {
  live = apply;
  return () => {
    if (live === apply) live = null;
  };
}

/** Apply a review change. False means "nothing changed" — never a partial write. */
export async function applySvgReviewPatch(patch: SvgReviewPatch): Promise<boolean> {
  const changed = live ? await live(patch) : await writeReviewsToFiles(patch.recs);
  if (changed) announceSvgReviews(patch.recs);
  return changed;
}

/** Writes each decision straight into its pair file (no list involved). */
export async function writeReviewsToFiles(recs: readonly SvgReviewRec[]): Promise<boolean> {
  const placeOf = createPlaces(), byRoot = new Map<DirHandleLike, PairSave[]>();
  const next = await mapLimited(recs, READ_AT_ONCE, async (rec) => {
    const place = await placeOf(rec), meta = place === null ? null : await metaWith(place, rec);
    return place === null || meta === null ? null : { root: place.root, save: { path: place.relPath, meta } };
  });
  for (const n of next) if (n !== null) byRoot.set(n.root, [...(byRoot.get(n.root) ?? []), n.save]);
  let failed = 0;
  for (const [root, saves] of byRoot) failed += (await savePairFiles(root, saves)).size;
  if (failed > 0) throw new Error(`${failed} decision(s) could not be saved`);
  return byRoot.size > 0;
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
    const root = roots.get(key) ?? storedRoot(key);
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

/** The pair's record with this decision; null when there is nothing to change. */
async function metaWith(place: Place, rec: SvgReviewRec): Promise<PairMeta | null> {
  const meta = (await loadMetaAt(place.root, place.relPath)).meta ?? place.rebuild;
  return meta === null || meta.review === rec.review ? null : withReview(meta, rec.review);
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
