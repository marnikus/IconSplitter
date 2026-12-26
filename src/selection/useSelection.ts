// useSelection.ts — UI orchestration for Selection review (RULE 2/4/5/24).
// Thin: every rule lives in tested pure modules (state.ts, pairstore.ts,
// pairing/scan/fs). View state (filter, sort, selected row, zoom…) lives in the
// store above the tabs, so a restart and an undo pressed on another tab can see
// it; each decision stays in the pair's OWN file, which is its source of truth.

import { startCompletionSound, withCompletionSound } from "../ui/completionSound";
import { withActivity } from "../lib/activity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyFilters, filterLabel, type Decision, type ListFilter, type ViewPair } from "../lib/reviewfilter";
import { sortLabel, sortPairs, type SortState } from "../lib/reviewsort";
import { bulkMessage } from "../lib/reviewbulk";
import type { ReviewRecord } from "../lib/reviewfile";
import type { DirHandleLike } from "../lib/fs";
import { fsSupported } from "../batch/picker";
import { useSortChecks } from "../state/useSortChecks";
import { useAppView } from "../state/useAppState";
import { useHistoryActions, type HistoryActions } from "../state/HistoryProvider";
import { getAppState, patchView } from "../state/appstore";
import { SCAN_IDLE } from "../lib/scanseq";
import { bindDecisionApplier, type DecisionPatch } from "./offline";
import { metaPathFor } from "../lib/pairpath";
import { savePairFiles } from "./pairsave";
import { loadPairAt } from "./pairstore";
import { metaFor, metaForRecord } from "./pairrecord";
import {
  initialSelState, nextPendingId, withBulkDecision, withDecision, withRecords,
  withReset, type BulkOut, type SelState,
} from "./state";

const WRITE_WARN = "A pair file could not be written. Your pending change is retained in memory — Retry writes exactly those pairs.";

const ACTION_WORD: Record<Decision, string> = { pending: "Reset", approved: "Approve", declined: "Decline" };

/** View toggles `patch()` may carry; the rest of SelState stays local. */
const VIEW_TOGGLES: Record<string, string> = {
  zoom: "Detail zoom", sync: "Sync selection", autoNext: "Auto-advance",
};

import { boot, chooseRoot, rescanByClick, type Ctx, type Setter } from "./rootsource";

export function useSelection() {
  const view = useAppView();
  const [core, setCore] = useState(initialSelState);
  const hist = useHistoryActions();
  const ctx = useCtx(useMerged(core, view), hist);
  const say = useCallback((msg: string, err = false) => setCore((p) => ({ ...p, toast: { msg, err } })), []);
  useEffect(() => { void boot(ctx, setCore, say); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useToastClear(ctx.state.current.toast, setCore);
  useDecisionApplier(ctx, setCore);
  const s = ctx.state.current;
  const visible = useVisiblePairs(s);
  const actions = useSelectionActions(ctx, setCore, say);
  const supported = fsSupported();
  return useMemo(() => ({
    s, visible, say, supported, rootRef: ctx.root, ...actions,
  }), [s, visible, say, supported, ctx.root, actions]);
}

/** Stable action identities: consumers memoize on this bag (D7). */
function useSelectionActions(ctx: Ctx, setCore: Setter, say: (m: string, e?: boolean) => void) {
  const onChooseRoot = useCallback(() => chooseRoot(ctx, setCore, say), [ctx, say, setCore]);
  const onRescan = useCallback(() => rescanByClick(ctx, setCore, say), [ctx, say, setCore]);
  const onDecide = useCallback((id: string, d: Decision) => decide(ctx, setCore, id, d), [ctx, setCore]);
  const onDecideBulk = useCallback((ids: string[], d: Decision) => decideBulk(ctx, setCore, ids, d), [ctx, setCore]);
  const onResetBulk = useCallback((ids: string[]) => resetBulk(ctx, setCore, ids), [ctx, setCore]);
  const onRetryWrite = useCallback(() => retryWrite(ctx, setCore), [ctx, setCore]);
  const onSelect = useCallback((id: string) => selectRow(ctx, id), [ctx]);
  const onSetFilter = useCallback((f: ListFilter, gesture = false) => editView(ctx, { patch: { filter: f }, label: filterLabel(f), id: "filter", gesture }), [ctx]);
  const onSetSort = useCallback((so: SortState) => editView(ctx, { patch: { sort: so }, label: sortLabel(so), id: "sort", gesture: false }), [ctx]);
  const onPatch = useCallback((part: Partial<SelState>) => patchState(ctx, setCore, part), [ctx, setCore]);
  return useMemo(() => ({
    chooseRoot: onChooseRoot, rescan: onRescan, decide: onDecide, decideBulk: onDecideBulk,
    resetBulk: onResetBulk, retryWrite: onRetryWrite, select: onSelect,
    setFilter: onSetFilter, setSort: onSetSort, patch: onPatch,
  }), [onChooseRoot, onRescan, onDecide, onDecideBulk, onResetBulk, onRetryWrite, onSelect, onSetFilter, onSetSort, onPatch]);
}

function useVisiblePairs(s: SelState): ViewPair[] {
  const checked = useSortChecks("v2", s.sort.by === "selected");
  return useMemo(() => sortPairs(applyFilters(s.pairs, s.filter), s.sort, checked), [s.pairs, s.filter, s.sort, checked]);
}

function useMerged(core: SelState, view: ReturnType<typeof useAppView>): SelState {
  return useMemo(() => ({ ...core, ...view }), [core, view]);
}

/** One identity for the whole panel: every action depends on `ctx`, so a fresh
 *  object per render rebound every callback and every effect that consumed it. */
function useCtx(s: SelState, hist: HistoryActions): Ctx {
  const stateRef = useRef(s);
  stateRef.current = s; // render-mirror for async callbacks (RULE 24)
  const root = useRef(null);
  const seq = useRef(SCAN_IDLE);
  return useMemo(() => ({ root, state: stateRef, hist, seq }), [hist]);
}

function decide(ctx: Ctx, setS: Setter, id: string, d: Decision): void {
  const before = ctx.state.current;
  const merged = withDecision(before, id, d, new Date().toISOString());
  const visible = sortPairs(applyFilters(before.pairs, before.filter), before.sort, getAppState().v2.checked);
  const rolled = merged.autoNext ? nextPendingId(visible, id) : null;
  const next = rolled ? { ...merged, selectedId: rolled } : merged;
  setS(next);
  if (rolled) patchView({ selectedId: rolled });
  pushDecisions(ctx, { ids: [id], before, after: next, label: `${ACTION_WORD[d]} 1 pair` });
  void persist(ctx, setS, next, [id]);
}

/** One bulk operation: one transition, one write, ONE toast, ONE history entry. */
function decideBulk(ctx: Ctx, setS: Setter, ids: string[], d: Decision): void {
  const before = ctx.state.current;
  const out = withBulkDecision(before, ids, d, new Date().toISOString());
  setS(out.state);
  if (out.applied.length === 0) return nothingApplied(setS, out, d);
  pushDecisions(ctx, { ids: out.applied, before, after: out.state, label: bulkLabel(d, out.applied.length) });
  void reportBulk(ctx, setS, out, d);
}

/** Reset to pending — undoable like any other decision (spec: reset to pending). */
function resetBulk(ctx: Ctx, setS: Setter, ids: string[]): void {
  const before = ctx.state.current;
  const out = withReset(before, ids);
  setS(out.state);
  if (out.applied.length === 0) return nothingApplied(setS, out, "pending");
  pushDecisions(ctx, { ids: out.applied, before, after: out.state, label: bulkLabel("pending", out.applied.length) });
  void reportBulk(ctx, setS, out, "pending");
}

function bulkLabel(d: Decision, applied: number): string {
  return `${ACTION_WORD[d]} ${applied} pair${applied === 1 ? "" : "s"}`;
}

/** One reversible change, as the history entry needs it. */
interface DecisionChange {
  ids: string[];
  before: SelState;
  after: SelState;
  label: string;
}

/** Minimal before/after: only the records of the pairs this action touched. */
function pushDecisions(ctx: Ctx, change: DecisionChange): void {
  ctx.hist.push({
    type: "decisions", label: change.label, origin: getAppState().tab, ids: change.ids,
    before: { recs: recordsFor(change.before, change.ids) },
    after: { recs: recordsFor(change.after, change.ids) },
  });
}

function recordsFor(s: SelState, ids: readonly string[]): ReviewRecord[] {
  const wanted = new Set(ids);
  return s.records.filter((r) => wanted.has(r.pair_id));
}

function selectRow(ctx: Ctx, id: string): void {
  const before = getAppState().view;
  if (before.selectedId === id) return;
  patchView({ selectedId: id });
  // a burst of arrow-key moves is one gesture, not one entry per row
  ctx.hist.pushGesture({ type: "view", label: "Select a row", origin: getAppState().tab, ids: ["selectedId"], before, after: { ...before, selectedId: id } });
}

interface ViewEdit {
  patch: Partial<SelState>;
  label: string;
  id: string;
  gesture: boolean;
}

function editView(ctx: Ctx, edit: ViewEdit): void {
  const before = getAppState().view;
  const after = { ...before, ...edit.patch };
  patchView(edit.patch);
  const entry = { type: "view", label: edit.label, origin: getAppState().tab, ids: [edit.id], before, after };
  if (edit.gesture) ctx.hist.pushGesture(entry);
  else ctx.hist.push(entry);
}

function patchState(ctx: Ctx, setS: Setter, part: Partial<SelState>): void {
  const core: Partial<SelState> = {};
  const view: Partial<SelState> = {};
  for (const key of Object.keys(part) as (keyof SelState)[]) {
    Object.assign(VIEW_TOGGLES[key] ? view : core, { [key]: part[key] });
  }
  if (Object.keys(core).length > 0) setS((p) => ({ ...p, ...core }));
  if (Object.keys(view).length > 0) editView(ctx, { patch: view, label: toggleLabel(view), id: "toggles", gesture: false });
}

function toggleLabel(view: Partial<SelState>): string {
  return Object.keys(view)
    .map((key) => `${VIEW_TOGGLES[key]}: ${String(view[key as keyof SelState])}`)
    .join(", ");
}

function nothingApplied(setS: Setter, out: BulkOut, d: Decision): void {
  const msg = bulkMessage({ decision: d, applied: 0, skipped: out.skipped.length, saved: true });
  setS((p) => ({ ...p, toast: { msg, err: true } })); // honest no-op, never a fake success
}

async function reportBulk(ctx: Ctx, setS: Setter, out: BulkOut, d: Decision): Promise<void> {
  const finish = startCompletionSound();
  const saved = await withActivity("selection", `Saving decisions · ${out.applied.length} item${out.applied.length === 1 ? "" : "s"}…`,
    () => persist(ctx, setS, out.state, out.applied));
  const msg = bulkMessage({ decision: d, applied: out.applied.length, skipped: out.skipped.length, saved });
  setS((p) => ({ ...p, toast: { msg, err: !saved } }));
  finish();
}

/**
 * While this panel is mounted it owns the decision apply path, so an undo from
 * any tab lands in the same reducers a click uses. Unmounting releases it and
 * the file path takes over (see selection/offline.ts).
 */
function useDecisionApplier(ctx: Ctx, setS: Setter): void {
  useEffect(() => bindDecisionApplier((touched, patch) => applyRecords(ctx, setS, touched, patch)), [ctx, setS]);
}

async function applyRecords(ctx: Ctx, setS: Setter, touched: readonly string[], patch: DecisionPatch): Promise<boolean> {
  const out = withRecords(ctx.state.current, touched, patch.recs);
  if (out.applied.length === 0) return false; // every target is gone: report it, do not fake it
  setS(out.state);
  return persist(ctx, setS, out.state, out.applied);
}

/**
 * Writes ONE file per changed pair, beside that pair's images (I-41). A pair
 * whose file could not be written is remembered by id, so Retry rewrites exactly
 * the pairs that failed instead of every pair (I-43). Resolves false when memory
 * and disk disagree.
 */
async function persist(ctx: Ctx, setS: Setter, s: SelState, changed: readonly string[]): Promise<boolean> {
  const root = ctx.root.current;
  if (!root) return true; // no root yet: in-memory review only
  const failed = await writeChanged(root, s, changed);
  if (failed.length === 0) {
    setS((p) => ({ ...p, writeWarn: null, awaitingRetry: 0, retryIds: p.retryIds.filter((id) => !changed.includes(id)) }));
    return true;
  }
  setS((p) => ({ ...p, writeWarn: WRITE_WARN, awaitingRetry: p.awaitingRetry + 1, retryIds: mergeIds(p.retryIds, failed) }));
  return false;
}

function mergeIds(prev: readonly string[], next: readonly string[]): string[] {
  return [...new Set([...prev, ...next])];
}

/** An original without a result names its file by itself: one from before is looked for (pairstore.ts `loadPairAt`). */
const fileOf = async (root: DirHandleLike, view: ViewPair): Promise<string> =>
  (view.ai === null ? (await loadPairAt(root, metaPathFor(view))).path : metaPathFor(view));

/** Writes each changed pair's file; returns the ids that could not be written. */
async function writeChanged(root: DirHandleLike, s: SelState, changed: readonly string[]): Promise<string[]> {
  const pairs = new Map(s.pairs.map((p) => [p.pairId, p]));
  const saves = (await Promise.all(changed.map(async (id) => {
    const view = pairs.get(id);
    return view === undefined ? [] : [{ id, path: await fileOf(root, view), meta: metaForRecord(s.records, view, metaFor(view)) }];
  }))).flat();
  const failed = await savePairFiles(root, saves);
  return saves.filter((x) => failed.has(x.path)).map((x) => x.id);
}

/** Retry rewrites exactly the pairs whose file failed, never the whole tree. */
async function retryWrite(ctx: Ctx, setS: Setter): Promise<void> {
  const ids = ctx.state.current.retryIds;
  await withCompletionSound(async () => {
    await withActivity("selection", "Retrying failed saves…",
      () => persist(ctx, setS, ctx.state.current, ids.length > 0 ? ids : ctx.state.current.pairs.map((p) => p.pairId)));
  });
}

function useToastClear(toast: SelState["toast"], setS: Setter): void {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setS((p) => ({ ...p, toast: null })), 4000);
    return () => clearTimeout(t);
  }, [toast, setS]);
}

export type SelectionApi = ReturnType<typeof useSelection>;
