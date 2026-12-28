// svgedit.ts — Finish edit and its undo (2026-11-06). The path editor rewrites
// the icon file ONCE, on Finish, and records ONE "svgEdit" history entry whose
// two sides are the complete SVG text before and after the session: Undo writes
// the old text back, Redo the finished one. The session itself is gone by then,
// so a later undo never reopens anchors. The write goes to the mounted panel's
// folder (or the remembered Generate SVG folder) and every preview of that file
// reads it again. The panel lends its folder AND its history push once
// (`useSvgEditBinding`), so a row never subscribes to the history itself — a
// checkbox click must not re-render every row.

import { useEffect } from "react";
import { isPackageRoot } from "../library/packageroot";
import { listedDatabaseRoot } from "../library/svgroot";
import { libraryMode } from "../state/librarymode";
import { storedRoot } from "../state/tabroot";
import { probePath, writeFileOverwrite, type DirHandleLike } from "../lib/fs";
import { isRecord } from "../lib/isrecord";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { SVG_HANDLE_KEY } from "../state/handlekeys";
import { bumpSvgFile } from "./usesvgtext";
import { applySvgReviewPatch } from "./reviewundo";
import type { ReviewStatus } from "../lib/svgmodel";

/** One side of an edit entry: which file, and its whole text. */
export interface SvgEditSide { svgPath: string; markup: string }

interface Binding { root: () => DirHandleLike | null; push: HistoryActions["push"] }
let live: Binding | null = null;

/** A mounted Generate SVG panel lends its folder and its history push to Finish and to undo/redo. */
export function useSvgEditBinding(rootRef: { current: DirHandleLike | null }, hist: Pick<HistoryActions, "push">): void {
  const push = hist.push;
  useEffect(() => {
    // while the list is still changing between 📁 Folders and 🗄 Database nothing is written: it would land on the wrong side
    const b: Binding = { root: () => (isPackageRoot(rootRef.current) === (libraryMode() === "database") ? rootRef.current : null), push };
    live = b;
    return () => { if (live === b) live = null; };
  }, [rootRef, push]);
}

/** Overwrites the SVG at `relPath` with `markup`, then refreshes its previews. */
export async function writeSvgMarkup(root: DirHandleLike, relPath: string, markup: string): Promise<void> {
  const at = relPath.lastIndexOf("/");
  const dir = await probePath(root, at < 0 ? "" : relPath.slice(0, at));
  if (dir === null) throw new Error("the SVG's folder is gone");
  await writeFileOverwrite(dir, relPath.slice(at + 1), new Blob([markup], { type: "image/svg+xml" }));
  bumpSvgFile(relPath);
}

function isSide(value: unknown): value is SvgEditSide {
  return isRecord(value) && typeof value.svgPath === "string" && value.svgPath !== "" && typeof value.markup === "string";
}

/** One side of an entry: a single file (an edit session) or several (a tail-cutter run, 2026-11-06). */
function sidesOf(value: unknown): SvgEditSide[] | null {
  if (isSide(value)) return [value];
  if (!isRecord(value) || !Array.isArray(value.files) || value.files.length === 0) return null;
  return value.files.every(isSide) ? (value.files as SvgEditSide[]) : null;
}

/** Undo / redo: write that side's text back — into the database on 🗄 Database (2026-12-28). False (cursor stays) when it cannot be written. */
export async function applySvgEdit(value: unknown): Promise<boolean> {
  const sides = sidesOf(value);
  if (sides === null) return false;
  const root = libraryMode() === "database" ? await listedDatabaseRoot() : live?.root() ?? await storedRoot(SVG_HANDLE_KEY);
  if (root === null) return false;
  try {
    for (const side of sides) await writeSvgMarkup(root, side.svgPath, side.markup);
    return true;
  } catch {
    return false;
  }
}

export interface SvgEditFile { id: string; svgPath: string; before: string; after: string }

/** Several files rewritten as ONE undo step; returns how many were written (a failed one is left out). */
export async function saveSvgEdits(files: readonly SvgEditFile[], label: string): Promise<number> {
  const b = live;
  const root = b?.root() ?? null;
  if (b === null || root === null) return 0;
  const done: SvgEditFile[] = [];
  for (const f of files) {
    if (f.before === f.after) continue;
    try { await writeSvgMarkup(root, f.svgPath, f.after); done.push(f); } catch { /* left out of the entry */ }
  }
  if (done.length === 0) return 0;
  b.push({
    type: "svgEdit", label, origin: getAppState().tab, ids: done.map((f) => f.id),
    before: { files: done.map((f) => ({ svgPath: f.svgPath, markup: f.before })) },
    after: { files: done.map((f) => ({ svgPath: f.svgPath, markup: f.after })) },
  });
  return done.length;
}

export interface FinishArgs {
  id: string;
  svgPath: string;
  label: string;
  before: string;
  after: string;
}

/** Finish edit: one write, one history entry; false when the file could not be written (nothing recorded). */
export async function finishSvgEdit(a: FinishArgs): Promise<boolean> {
  const b = live;
  const root = b?.root() ?? null;
  if (b === null || root === null || a.before === a.after) return false;
  try { await writeSvgMarkup(root, a.svgPath, a.after); } catch { return false; }
  b.push({
    type: "svgEdit", label: `Edit ${a.label}`, origin: getAppState().tab, ids: [a.id],
    before: { svgPath: a.svgPath, markup: a.before }, after: { svgPath: a.svgPath, markup: a.after },
  });
  return true;
}

/** "Save changes after edit": the file is written, nothing is recorded yet (`recordSvgEdit` does that once, when the image is left). */
export async function autosaveSvgEdit(svgPath: string, markup: string): Promise<boolean> {
  const root = live?.root() ?? null;
  if (root === null) return false;
  try { await writeSvgMarkup(root, svgPath, markup); return true; } catch { return false; }
}

/** One history entry for an edit that is written already (an autosaved session): opened text → last written text. */
export function recordSvgEdit(a: FinishArgs): void {
  if (live === null || a.before === a.after) return;
  live.push({
    type: "svgEdit", label: `Edit ${a.label}`, origin: getAppState().tab, ids: [a.id],
    before: { svgPath: a.svgPath, markup: a.before }, after: { svgPath: a.svgPath, markup: a.after },
  });
}

export type EditedSvgDecision = "approved" | "declined";

/**
 * Ctrl+Shift+S ("approved") and Ctrl+Shift+X ("declined") in edit mode: marks
 * the item in Generate SVG through its review path as its OWN svgReview undo
 * step. An item that already carries `decision` records nothing.
 */
export async function reviewEditedSvg(id: string, before: ReviewStatus, decision: EditedSvgDecision, label: string): Promise<boolean> {
  if (before === decision) return true;
  const ok = await applySvgReviewPatch({ recs: [{ id, review: decision }] });
  if (!ok) return false;
  const verb = decision === "approved" ? "Approve" : "Decline";
  live?.push({
    type: "svgReview", label: `${verb} ${label}`, origin: getAppState().tab, ids: [id],
    before: { recs: [{ id, review: before }] }, after: { recs: [{ id, review: decision }] },
  });
  return true;
}

export const approveEditedSvg = (id: string, before: ReviewStatus, label: string): Promise<boolean> =>
  reviewEditedSvg(id, before, "approved", label);

export const declineEditedSvg = (id: string, before: ReviewStatus, label: string): Promise<boolean> =>
  reviewEditedSvg(id, before, "declined", label);
