import { withCompletionSound } from "../ui/completionSound";
import { withActivity } from "../lib/activity";
import { jobDone } from "../perf/pagework";
import { reserveSources, SOURCE_BUSY } from "./jobstate";
// reviewact.ts — the SVG review decision and its undo path (prompt §15, RULE 12).
// Owns: approving/declining ONE item at a time (2026-10-20). The status belongs
// to the pair, not to a version, so a decision is written once per row and
// switching the shown version cannot change it. Each pair's OWN file carries it
// (beside the images, I-41); ONE history entry covers the whole operation so an
// undo reverses every source it touched — never one at a time.

import { useEffect, useRef } from "react";
import { withReview, type PairMeta } from "../lib/pairmeta";
import { REVIEW_LABEL, type ReviewStatus } from "../lib/svgmodel";
import { nextPendingBelow } from "../lib/reviewselect";
import { getAppState, patchSvg } from "../state/appstore";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import { saveMetaAt } from "../selection/pairstore";
import { shownVersion } from "./rowmodel";
import { announceSvgReviews, bindSvgReviewApplier, writeReviewsToFiles, type SvgReviewPatch, type SvgReviewRec } from "./reviewundo";
import { metaForSource } from "./sources";
import { rebuiltRow } from "./styles";
import type { DirHandleLike } from "../lib/fs";
import type { SvgRefs, SvgRow } from "./types";
import type { SvgSource } from "./sources";

/** A mounted panel owns the review apply path, so an undo lands in the same
 *  pair-file write a click uses (RULE 12). */
export function useReviewApplier(s: ReviewCtx): void {
  const latest = useRef(s);
  latest.current = s;
  useEffect(() => bindSvgReviewApplier((patch) => applyReviewPatch(latest.current, patch)), []);
}

/** What the review actions need from the hook. */
export interface ReviewCtx {
  rows: SvgRow[];
  /** UI supplies its pinned, filtered order; headless writes need not navigate. */
  visible?: readonly SvgRow[];
  refs: SvgRefs;
  setRowsFn: (fn: (rows: SvgRow[]) => SvgRow[]) => void;
  say: (msg: string, err?: boolean) => void;
  hist: { push: (entry: {
    type: string; label: string; origin: string; ids: string[];
    before: unknown; after: unknown;
  }) => void };
}

/** The pair's record, or a fresh one when the pair has none yet. */
function metaOf(s: ReviewCtx, row: SvgRow): PairMeta {
  const m = s.refs.metas.get(row.source.id) ?? row.meta ?? metaForSource(row.source, null);
  if (m.imagePreferred !== null || m.ai.fingerprint !== "") return m;
  return { ...m, imagePreferred: m.imageVersions.find((v) => v.status === "done")?.version ?? null };
}

/** Undo/redo entry point: set the recorded item status on every named source. */
export async function applyReviewPatch(s: ReviewCtx, patch: SvgReviewPatch): Promise<boolean> {
  const release = reserveSources(s, patch.recs.map((rec) => rec.id));
  if (release === null) { s.say(SOURCE_BUSY, true); return false; }
  try { return await writeReviewPatch(s, patch); } finally { release(); }
}

async function writeReviewPatch(s: ReviewCtx, patch: SvgReviewPatch): Promise<boolean> {
  const root = s.refs.root.current as DirHandleLike | null;
  let changed = false;
  // an item this list does not show (another tab's Remove) goes straight to its file
  const unlisted = patch.recs.filter((rec) => !s.rows.some((r) => r.source.id === rec.id));
  if (unlisted.length > 0) changed = await writeReviewsToFiles(unlisted);
  for (const rec of patch.recs) {
    const row = s.rows.find((r) => r.source.id === rec.id);
    if (!row || row.review === rec.review) continue;
    // The status is the item's, so an undo needs no version: whatever version is
    // shown now, the row goes back to the status the entry recorded.
    const next = withReview(metaOf(s, row), rec.review);
    s.refs.metas.set(rec.id, next);
    if (root) await saveMetaAt(root, row.source.metaPath, next);
    s.setRowsFn((rows) => rows.map((r) => (r.source.id === rec.id ? rebuiltRow(r, next, false, (id) => s.refs.metas.get(id)) : r)));
    changed = true;
  }
  return changed;
}

/** Approve / decline the whole item for every named source. */
export async function decideReview(s: ReviewCtx, ids: string[], decision: ReviewStatus): Promise<void> {
  const release = reserveSources(s, ids);
  if (release === null) return s.say(SOURCE_BUSY, true);
  try { await saveReviewDecision(s, ids, decision); } finally { release(); }
}

/** Decisions that judge a drawn SVG; decline and reset judge the item itself (2026-11-17). */
const SVG_JUDGED = new Set<ReviewStatus>(["approved", "needs-review", "regen-overlaps", "regen-geometry", "ai-polished"]);
/** The item still has to be looked at: marking one row stays on it. */
const STILL_OPEN = new Set<ReviewStatus>(["pending", "needs-review", "ai-polished"]);

async function saveReviewDecision(s: ReviewCtx, ids: string[], decision: ReviewStatus): Promise<void> {
  const rows = ids.map((id) => rowOf(s, id)).filter((r): r is SvgRow => canDecide(r, decision));
  if (rows.length === 0) return s.say("No generated SVG to review yet", true);
  const recs = rows.map((r) => recOf(r, decision));
  const activeBefore = getAppState().svg.activeId, began = performance.now();
  await withCompletionSound(async () => {
    await withActivity("svg", `Saving review decision · ${rows.length} item${rows.length === 1 ? "" : "s"}…`, () => writeAll(s, rows, decision));
    patchRows(s, rows, decision);
    if (decision === "approved") jobDone("Approve icons", rows.length, performance.now() - began);
    pushEntry(s, rows, decision, recs);
    announceSvgReviews(recs);
    if (getAppState().svg.activeId === activeBefore) advanceSvgReview(s, ids, decision);
  });
}

/** Re-reads the written pair files into the list without touching other rows. */
function patchRows(s: ReviewCtx, rows: SvgRow[], decision: ReviewStatus): void {
  void decision; // the new status is already inside the written pair file
  s.setRowsFn((all) => all.map((r) => {
    const hit = rows.find((x) => x.source.id === r.source.id);
    const meta = s.refs.metas.get(r.source.id);
    return hit && meta ? rebuiltRow(r, meta, false, (id) => s.refs.metas.get(id)) : r;
  }));
}

function pushEntry(s: ReviewCtx, rows: SvgRow[], decision: ReviewStatus, recs: SvgReviewRec[]): void {
  const before = rows.map((r) => recOf(r, r.review));
  const n = recs.length;
  const noun = rows.every((r) => shownVersion(r) !== null) ? `SVG${n === 1 ? "" : "s"}` : `item${n === 1 ? "" : "s"}`;
  s.say(decision === "pending" ? `${n} ${noun} reset to no decision` : `${n} ${noun} marked ${decision}`);
  s.hist.push({
    type: "svgReview",
    label: `${decisionVerb(decision)} ${n} ${noun}`,
    origin: getAppState().tab, ids: recs.map((r) => r.id),
    before: { recs: before }, after: { recs },
  });
}

/** The history label's verb; the two regenerate marks use their own names. */
function decisionVerb(decision: ReviewStatus): string {
  if (decision === "approved") return "Approve";
  if (decision === "declined") return "Decline";
  if (decision === "pending") return "Reset";
  if (decision === "needs-review") return "Needs review";
  return `Mark ${REVIEW_LABEL[decision]} on`;
}

function rowOf(s: ReviewCtx, id: string): SvgRow | undefined {
  return s.rows.find((r) => r.source.id === id);
}

function canDecide(row: SvgRow | undefined, decision: ReviewStatus): row is SvgRow {
  return row !== undefined && (!SVG_JUDGED.has(decision) || shownVersion(row) !== null);
}

/**
 * One history record per row: which source, the item status it had, and its pair file. The place matters for a style
 * row: the source index knows base rows only, so its approval never reached the library database (2026-12-24).
 */
function recOf(row: SvgRow, review: ReviewStatus): SvgReviewRec {
  return { id: row.source.id, review, at: { handleKey: SVG_HANDLE_KEY, metaPath: row.source.metaPath } };
}

/** Writes one pair file per source; a failed write never blocks the others. */
async function writeAll(s: ReviewCtx, rows: SvgRow[], decision: ReviewStatus): Promise<void> {
  const root = s.refs.root.current as DirHandleLike | null;
  for (const row of rows) {
    if (SVG_JUDGED.has(decision) && shownVersion(row) === null) continue; // SVG-judged rows need one; a rescan may race
    const next = withReview(metaOf(s, row), decision);
    s.refs.metas.set(row.source.id, next);
    try {
      if (root) await saveMetaAt(root, row.source.metaPath, next);
    } catch {
      s.say(`Could not save the review for ${row.source.name}`, true);
    }
  }
}

/** Kept for the hook's import graph: the sources a review record names. */
export type { SvgSource };

/** Use the displayed order captured before writing; never navigate for bulk/reset. */
function advanceSvgReview(s: ReviewCtx, ids: string[], decision: ReviewStatus): void {
  // a real decision moves on to the next pending row; pending and the re-review marks stay
  if (ids.length !== 1 || !s.visible || STILL_OPEN.has(decision)) return;
  const next = nextPendingBelow(s.visible, ids[0], (r) => r.source.id, (r) => (s.refs.metas.get(r.source.id)?.review ?? r.review) === "pending" && shownVersion(r) !== null);
  if (next) patchSvg({ activeId: next });
}
