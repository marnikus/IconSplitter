// offline.ts — how a decision reaches its store when the Selection panel is not
// mounted (design doc §3, I-41/I-43).
//
// Workbench renders one panel at a time, so an undo pressed from the Sheets tab
// has no hook to call. Every decision lives in the pair's OWN file beside its
// images, so this module writes exactly the files a history entry names: the
// ones the patch carries get its decision, and a pair that goes back to pending
// is located through the id -> path index (the same cache the SVG undo uses).
// A pair whose images are not under the remembered root is skipped — an undo
// never creates a file in a folder the pair does not live in. When a panel IS
// mounted it binds itself here first, which keeps one canonical mutation path
// either way (RULE 12).

import { ROOT_KEYS, storedRoot } from "../state/tabroot";
import { resolveFile } from "./handles";
import { withDecision } from "../lib/pairmeta";
import type { ReviewRecord } from "../lib/reviewfile";
import { loadSourceIndex } from "../state/sourceindex";
import type { DirHandleLike } from "../lib/fs";
import { mapLimited } from "../lib/limiter";
import { savePairFiles, type PairSave } from "./pairsave";
import { loadPairAt, saveMetaAt } from "./pairstore";
import { metaFromRecord, metaPathOf } from "./pairrecord";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import type { Decision } from "../lib/reviewfilter";
import { bounded, StallError } from "../lib/bounded";

export const SELECTION_HANDLE_KEY = ROOT_KEYS.selection;

/**
 * What a history entry carries for a decision change: the records for exactly
 * the touched pairs in that state. A pair that is pending has no record (I-13),
 * so it is simply absent — that is how an undo back to pending is expressed.
 */
export interface DecisionPatch {
  recs: ReviewRecord[];
}

export type DecisionApplier = (touched: readonly string[], patch: DecisionPatch) => Promise<boolean>;

let live: DecisionApplier | null = null;

/** A mounted Selection/V2 panel claims the apply path; unmount releases it. */
export function bindDecisionApplier(apply: DecisionApplier): () => void {
  live = apply;
  return () => {
    if (live === apply) live = null;
  };
}

/** True when a panel is mounted and will apply the change itself. */
export function hasLiveApplier(): boolean {
  return live !== null;
}

/** Apply a decision change. False means "nothing changed" — never a partial write. */
export async function applyDecisionPatch(touched: readonly string[], patch: DecisionPatch): Promise<boolean> {
  if (live) return live(touched, patch);
  return applyToFiles(touched, patch);
}

/** One pair decision that reached its file. */
export interface WrittenDecision {
  id: string;
  decision: Decision;
}

const writtenListeners = new Set<(written: WrittenDecision[]) => void>();

/**
 * Decisions written to files since the last scan read them (2026-11-17): a
 * style switch rebuilds the rows from the scan's records, which still call a
 * pair removed meanwhile approved — this overlay keeps such a pair out of every
 * rebuild until the next scan (or an undo) says otherwise.
 */
const writtenSinceScan = new Map<string, Decision>();
export function isGoneSinceScan(id: string): boolean {
  const d = writtenSinceScan.get(id);
  return d !== undefined && d !== "approved";
}
/** A scan has read every pair file fresh: the overlay has nothing to add. */
export function clearDecisionsSinceScan(): void { writtenSinceScan.clear(); }

/**
 * Hears every decision written to files here — a Generate SVG Remove, or an
 * undo/redo pressed while no Selection panel is mounted — so another tab's list
 * can follow (a pair that is no longer approved leaves Generate SVG).
 */
export function onDecisionsWritten(listener: (written: WrittenDecision[]) => void): () => void {
  writtenListeners.add(listener);
  return () => { writtenListeners.delete(listener); };
}

/**
 * The folders a pair file may live under: Selection's own, then Generate SVG's
 * (a decline made from Generate SVG when Selection V2 was never opened there).
 */
async function decisionRoots(): Promise<DirHandleLike[]> {
  const roots: DirHandleLike[] = [];
  for (const key of [SELECTION_HANDLE_KEY, SVG_HANDLE_KEY]) {
    const root = await storedRoot(key); // bounded: a store that never answers must not hold an undo
    if (root !== null && !roots.includes(root)) roots.push(root);
  }
  return roots;
}

async function applyToFiles(touched: readonly string[], patch: DecisionPatch): Promise<boolean> {
  const roots = await decisionRoots();
  if (roots.length === 0 || touched.length === 0) return false;
  return (await writeDecisions(roots, touched, patch)).written.length > 0;
}

/** What one decision write did: the pairs that reached their files, and the step that stalled (or null). */
export interface DecisionWrite {
  written: WrittenDecision[];
  stalled: string | null;
}

/** How long one disk step may take before the write gives up on it (2026-11-27). */
export const FILE_STEP_MS = 10_000;

/**
 * Writes the touched pairs' decisions under the given folders and announces
 * what landed. The one writer behind every decision change made without a
 * mounted panel (RULE 12). A disk step that never answers stops the write
 * and is named in `stalled` — it never spins without end. Many are read and
 * written together (2026-12-26, pairsave.ts), a group after another.
 */
export async function writeDecisions(roots: readonly DirHandleLike[], touched: readonly string[], patch: DecisionPatch): Promise<DecisionWrite> {
  const recs = recordsOf(touched, patch), done = new Set<ReviewRecord>();
  let stalled: string | null = null;
  try {
    for (let i = 0; i < recs.length; i += GROUP) await writeGroup(roots, recs.slice(i, i + GROUP), done);
  } catch (error) {
    if (!(error instanceof StallError)) throw error;
    stalled = error.message;
  }
  const written = recs.filter((r) => done.has(r)).map((r) => ({ id: r.pair_id, decision: r.decision }));
  announce(written);
  return { written, stalled };
}
/** Pairs whose files are written together, and files the browser reads at a time. */
const GROUP = 250, READ_AT_ONCE = 16;

function announce(written: readonly WrittenDecision[]): void {
  if (written.length === 0) return;
  for (const w of written) writtenSinceScan.set(w.id, w.decision);
  for (const listener of writtenListeners) listener([...written]);
}

/** The touched pairs' records. A pair going back to pending has none: the index still knows the file it lives in. */
function recordsOf(touched: readonly string[], patch: DecisionPatch): ReviewRecord[] {
  const named = new Map(patch.recs.map((r) => [r.pair_id, r]));
  const index = touched.every((id) => named.has(id)) ? null : loadSourceIndex();
  return touched.flatMap((id) => {
    const rec = named.get(id), entry = index?.get(id);
    if (rec !== undefined) return [rec];
    return entry === undefined ? [] : [{ pair_id: id, source: null, ai_result: entry.relPath, decision: "pending" as const, reviewed_at: new Date().toISOString() }];
  });
}

/** The first folder that holds a pair takes its write; what is written is added to `done`, also when a step stalls (which is thrown). */
async function writeGroup(roots: readonly DirHandleLike[], recs: readonly ReviewRecord[], done: Set<ReviewRecord>): Promise<void> {
  for (const root of roots) {
    const saves = (await mapLimited(recs.filter((r) => !done.has(r)), READ_AT_ONCE, async (rec) => ({ rec, save: await saveOf(root, rec) }))).filter((x): x is { rec: ReviewRecord; save: PairSave } => x.save !== null);
    const failed = await savePairFiles(root, saves.map((x) => x.save), untilStall());
    for (const { rec, save } of saves) if (!failed.has(save.path)) done.add(rec);
    const stall = [...failed.values()].find((error) => error instanceof StallError);
    if (stall !== undefined) throw stall; // the caller names it; any other failure only leaves its pair out: a failed apply must not move the history cursor
  }
}

/** The browser's writer with a time limit: after a write that never answered, no other is begun. */
function untilStall(): typeof saveMetaAt {
  let stall: StallError | null = null;
  return async (root, path, meta) => {
    if (stall !== null) throw stall;
    try { await bounded("writing the pair file", saveMetaAt(root, path, meta), FILE_STEP_MS); } catch (error) { if (error instanceof StallError) stall = error; throw error; }
  };
}

/** The pair's file with this decision; null when the pair does not live under this folder. */
async function saveOf(root: DirHandleLike, rec: ReviewRecord): Promise<PairSave | null> {
  const path = metaPathOf(rec);
  if (path === "") return null;
  try {
    const read = await bounded("reading the pair file", loadPairAt(root, path), FILE_STEP_MS);
    // No pair file yet: only write one where the images really are.
    if (read.meta === null && !(await bounded("finding the images", imagesHere(root, rec), FILE_STEP_MS))) return null;
    return { path: read.path, meta: withDecision(read.meta ?? metaFromRecord(rec), rec.decision, rec.reviewed_at) };
  } catch (error) {
    if (error instanceof StallError) throw error;
    return null;
  }
}

/** True when the pair's AI image (or its reference) exists under this root. */
async function imagesHere(root: DirHandleLike, rec: ReviewRecord): Promise<boolean> {
  for (const relPath of [rec.ai_result, rec.source]) {
    if (relPath !== null && relPath !== "" && (await resolveFile(root, relPath)) !== null) return true;
  }
  return false;
}
