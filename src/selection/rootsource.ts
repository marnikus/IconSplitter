// rootsource.ts — where Selection V2's root comes from, and the one scan
// that may commit a snapshot. Moved out of useSelection so that file stays
// inside the RULE 18 size budget (it grew with the pick-time path capture).
// Owns: the remembered handle at boot, the picker every tab goes through
// (I-35: the picked folder's real path is captured from the clipboard), and the
// ticket-guarded rescan (a stale scan never commits).

import { startCompletionSound } from "../ui/completionSound";
import { readDirTree, type DirHandleLike } from "../lib/fs";
import { pairEntries, type ReviewPair } from "../lib/pairing";
import { isReviewExcludedFolder, REVIEW_EXCLUDED_FOLDERS } from "../lib/reviewfolders";
import { withoutRecordedVariants } from "../lib/imageartifact";
import type { FileEntry } from "../lib/scan";
import { walkTree } from "../lib/scan";
import { pairIdOfMetaPath } from "../lib/pairmeta";
import { directoryNames, inSplitFolder, isSplitPiece, scopeOf, scopeText, splitPairs, type ScanScope } from "../lib/splitscope";
import { log } from "../log/logstore";
import { beginScan, isCurrent, type ScanSeq } from "../lib/scanseq";
import type { ViewPair } from "../lib/reviewfilter";
import { pickFolderFor } from "../ui/pickroot";
import { retryCapture } from "../ui/rootcapture";
import { getAppState, patchV2, patchView } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { loadPairDecisions, type PairLoad } from "./pairstore";
import { inFolder } from "../state/folderscan";
import { bootTabRoot, rememberTabRoot, rescanTabRoot } from "../state/tabroot";
import { applyScan, type SelState } from "./state";
import { saveSourceIndex } from "../state/sourceindex";

export type Setter = React.Dispatch<React.SetStateAction<SelState>>;

/** Mutable context shared by the orchestration functions (grouped, RULE 3). */
export interface Ctx {
  root: { current: DirHandleLike | null };
  state: { current: SelState };
  hist: HistoryActions;
  /** Which rescan may commit (see lib/scanseq) — two rescans can overlap one. */
  seq: { current: ScanSeq };
}

type Say = (m: string, e?: boolean) => void;

/** Restores the remembered folder on mount, if the user ever picked one. */
export async function boot(ctx: Ctx, setS: Setter, say: Say): Promise<void> {
  // the one start every folder tab shares (state/tabroot): shown at once, scanned only when readable
  await bootTabRoot("selection", { show: (h) => setRoot(ctx, setS, h), scan: () => rescan(ctx, setS, () => undefined), say });
}

/** Rescan is a click: the one moment the browser may be asked to re-open a restored folder. */
export async function rescanByClick(ctx: Ctx, setS: Setter, say: Say): Promise<void> {
  await rescanTabRoot(ctx.root.current, say, () => rescan(ctx, setS, say, true));
}

/** The picker Selection V2 uses: pick, capture the path, scan (I-35). */
export async function chooseRoot(ctx: Ctx, setS: Setter, say: Say): Promise<void> {
  const picked = await pickFolderFor((h: DirHandleLike) => {
    setRoot(ctx, setS, h);
    void rememberTabRoot("selection", h);
  });
  if (!picked) return say("Folder picking needs Chrome or Edge — or was cancelled", true);
  await rescan(ctx, setS, say, true);
  if (picked.message !== null) say(picked.message);
}

export function setRoot(ctx: Ctx, setS: Setter, h: DirHandleLike): void {
  ctx.root.current = h;
  setS((p) => ({ ...p, rootName: h.name }));
}

/** Walks the root and commits one snapshot — only if it is still the newest. */
export async function rescan(ctx: Ctx, setS: Setter, say: Say, audible = false): Promise<void> {
  const root = ctx.root.current;
  if (!root) return;
  const finish = audible ? startCompletionSound() : () => undefined;
  // never awaited (2026-11-26): the helper's path search may take long — the scan must not wait for it
  void retryCapture(root).then((captured) => { if (captured !== null) say(captured); }).catch(() => undefined);
  const ticket = beginScan(ctx.seq.current);
  ctx.seq.current = ticket.seq;
  setS((p) => ({ ...p, busy: "Scanning folders…" }));
  try {
    const walked = await inFolder(root, walkAndLoad);
    if (!isCurrent(ctx.seq.current, ticket.id)) return; // a newer scan took over
    // The root's name comes from the handle that was just walked, never from a
    // state snapshot taken before the pick: React may batch a scan commit with
    // the pick's own update, and the snapshot would then carry the OLD name and
    // win (the pill would fall back to "Choose source folder…" — observed).
    commit(ctx, setS, say, { ...walked, rootName: root.name });
  } catch {
    if (isCurrent(ctx.seq.current, ticket.id)) say("Rescan failed — the folder may be unreadable", true);
  } finally {
    if (isCurrent(ctx.seq.current, ticket.id)) setS((p) => ({ ...p, busy: null }));
    finish(!isCurrent(ctx.seq.current, ticket.id));
  }
}

/** What one walk produced: the reviewable pairs, the scope and the records. */
interface Walked {
  pairs: ReviewPair[];
  scope: ScanScope;
  load: PairLoad;
}

async function walkAndLoad(root: DirHandleLike): Promise<Walked> {
  if (isReviewExcludedFolder(root.name)) return emptyWalk();
  const tree = await readDirTree(root, REVIEW_EXCLUDED_FOLDERS);
  const entries = walkTree(tree, REVIEW_EXCLUDED_FOLDERS);
  const load = await loadPairDecisions(root, entries);
  const rule = scopeOf(directoryNames(tree), root.name);
  const discoverable = batchPieces(reviewablePairs(entries, load), root.name);
  const { pairs, outside } = splitPairs(discoverable, rule);
  return { pairs, scope: { split: rule.split, outside: outside.length }, load };
}

/**
 * Selection V2 reviews what the Batch wrote (2026-11-02): inside a split folder
 * the only result is the piece that folder was made for, beside the reference
 * copy the Batch put there. Registered variants, `_v2` PNGs and stray images in
 * that folder are that pair's history, so they never become rows — while a
 * folder that never saw a Batch keeps every pair it has.
 */
function batchPieces(pairs: readonly ReviewPair[], rootName: string): ReviewPair[] {
  return pairs.filter((p) => keepsBatchPiece(p, rootName));
}

function keepsBatchPiece(pair: ReviewPair, rootName: string): boolean {
  const ai = pair.ai?.relPath ?? null;
  const source = pair.source?.relPath ?? null;
  const inBatch = [ai, source].some((p) => p !== null && inSplitFolder(p, rootName));
  if (!inBatch) return true;
  return ai !== null && isSplitPiece(ai, rootName);
}

/** What a walk of an excluded folder (the app's own output) finds: nothing. */
function emptyWalk(): Walked {
  return {
    pairs: [], scope: { split: false, outside: 0 },
    load: { metas: new Map(), records: [], corruptFiles: [], legacy: false, legacyCorrupt: false },
  };
}

/**
 * The pairs the list may show. An image the registration pass took in as a pair's
 * own AI-source version is that pair's history, not a new pair: without this a
 * folder whose sources were just registered grew phantom rows to review (2026-11-02).
 */
function reviewablePairs(entries: FileEntry[], load: PairLoad): ReviewPair[] {
  return withoutRecordedVariants(pairEntries(entries), load.metas.values());
}

/** The single commit: state, then the cache the undo paths read, then the report. */
function commit(
  ctx: Ctx, setS: Setter, say: Say,
  w: Walked & { rootName: string },
): void {
  const scanLoad = {
    records: w.load.records, corrupt: w.load.legacyCorrupt,
    corruptIds: w.load.corruptFiles.map(pairIdOfMetaPath).filter((id) => id !== ""),
    corruptFiles: w.load.corruptFiles,
  };
  const prevScope = ctx.state.current.scope; // read before the commit, to compare
  const next = { ...applyScan(ctx.state.current, w.pairs, scanLoad, Date.now()), rootName: w.rootName, scope: w.scope };
  setS(next);
  patchView({ selectedId: next.selectedId });
  savePairIndex(next.pairs); // the undo paths find each pair's own file by id
  pruneChecked(next.pairs); // a restored check must not point at a removed pair
  announce(prevScope, w.scope, say);
  reportReads(w.load, say);
}

/** The id -> AI path cache every cross-tab undo reads (state/sourceindex). */
function savePairIndex(pairs: readonly ViewPair[]): void {
  try {
    saveSourceIndex(pairs.flatMap((p) => (p.ai === null ? [] : [{
      id: p.pairId, relPath: p.ai.relPath, name: p.ai.relPath.split("/").pop() ?? p.ai.relPath,
      fingerprint: `${p.ai.size}:${p.ai.mtime}`,
    }])));
  } catch {
    // the index is a cache: its failure must never fail a scan
  }
}

/** An unreadable pair file is named, never silently turned into "pending" (I-43). */
function reportReads(load: PairLoad, say: Say): void {
  if (load.corruptFiles.length > 0) {
    const files = load.corruptFiles.slice(0, 3).join(", ");
    say(`${load.corruptFiles.length} pair file(s) could not be read: ${files} — their decisions kept in memory`, true);
    log({ level: "warn", feature: "selection", action: "pair-file-unreadable", detail: load.corruptFiles.join(", ") });
  }
  if (load.legacyCorrupt) say("review-decisions.json is corrupt — kept previous decisions in memory", true);
}

/**
 * Says the scope once per change — a quiet re-scan never repeats it, while a
 * fresh pick explains why the list is short (I-40).
 */
function announce(before: ScanScope, scope: ScanScope, say: Say): void {
  if (before.split === scope.split && before.outside === scope.outside) return;
  if (!scope.split) return;
  say(scopeText(scope));
  log({ feature: "selection", action: "scan-scope", detail: scopeText(scope) });
}

function pruneChecked(pairs: ViewPair[]): void {
  const { checked, anchorId } = getAppState().v2;
  const known = new Set(pairs.map((p) => p.pairId));
  // A completed empty scan is authoritative, unlike a not-yet-restored session.
  const kept = checked.filter((id) => known.has(id));
  const anchor = anchorId !== null && known.has(anchorId) ? anchorId : null;
  if (kept.length !== checked.length || anchor !== anchorId) patchV2({ checked: kept, anchorId: anchor });
}
