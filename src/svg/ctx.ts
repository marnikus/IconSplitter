// ctx.ts — the one context object the Generate SVG tab's actions consume
// (RULE 24). Owns the mutable refs (root handle, pair files, abort, API key), the
// toasts, the scan bridge, the boot/autosave effects and the derived lists.
// Building it here keeps useSvgGen itself a five-line composition.

import { isSelectionSort } from "../lib/statesort";
import { useCallback, useEffect, useMemo, useRef, type Dispatch } from "react";
import { checkedInView } from "../lib/reviewselect";
import { providerLabel } from "../lib/svgconfig";
import { SCAN_IDLE } from "../lib/scanseq";
import { requestCount } from "../lib/svgbatch";
import { clampImagesPerRequest } from "../lib/svgconfig";
import { usageTotals } from "../lib/svglist";
import { useAppSlice } from "../state/useAppState";
import { useHistoryActions } from "../state/HistoryProvider";
import { readApiKey } from "./keystore";
import { isStale, loadCatalog, refreshCatalog } from "./catalog";
import { loadParamMap, paramsFor, saveParamMap, withParams } from "./paramstore";
import { resetNote, resolveModelParams } from "./modelparams";
import { saveConfig, saveConnections, savePrompt } from "./promptstore";
import { saveSvgPrefs } from "./prefsstore";
import { bootSources, scanSources, type ScanSetters } from "./scan";
import { toListRow, visibleRows, withQueued } from "./rowmodel";
import type { SvgAction, SvgModel } from "./statemodel";
import type { SvgCtx, SvgSetters } from "./actions";
import type { Discovery } from "./sources";
import type { CatalogModel } from "../lib/modelcaps";
import type { RunProgress, SvgRefs, SvgRow } from "./types";
import { sheetRows } from "./sheet/sheetrows";
import { useSmallPreview, useVisitedOnly } from "./useVisitedIcon";
import { useFolderMembership } from "./usefoldermembership";
import type { DirHandleLike } from "../lib/fs";

export function useSvgCtx(model: SvgModel, dispatch: Dispatch<SvgAction>): SvgCtx {
  const refsRef = useRef<SvgRefs | null>(null);
  if (refsRef.current === null) refsRef.current = newRefs();
  const refs = refsRef.current;
  const hist = useHistoryActions();
  const svg = useAppSlice("svg");
  const say = useSay(dispatch);
  const bridge = useScanBridge(refs, dispatch, say);
  const setCatalog = useCallback((catalog: CatalogModel[] | null) => dispatch({ type: "catalog", catalog }), [dispatch]);
  const folderOf = useFolderMembership(refs.root as { current: DirHandleLike | null }, model.rootToken, model.rows);
  const derived = useDerived(model, svg.checked, folderOf);
  useSvgBoot(refs, { ...bridge, setCatalog, baseUrl: model.config.baseUrl });
  useModelSync(model, dispatch, say);
  useSvgPersist(model);
  // D7: the tab's context value keeps its identity until a real input changes, so
  // hotkey effects and memoized rows do not re-bind on an unrelated render.
  const provider = providerLabel(model.config);
  return useMemo(() => ({
    m: model, dispatch, refs, hist, provider,
    rows: model.rows, checked: svg.checked, activeId: svg.activeId,
    say, loadAll: bridge.loadAll, refreshKey: bridge.refreshKey,
    setRootName: bridge.setRootName,
    setDiscovery: bridge.setDiscovery, setBusy: bridge.setBusy, setRootToken: bridge.setRootToken,
    setRows: bridge.setRows, setRowsFn: bridge.setRowsFn,
    setProgress: bridge.setProgress, setProgressFn: bridge.setProgressFn,
    setCurrent: bridge.setCurrent,
    ...derived,
  }), [model, dispatch, refs, hist, provider, svg.checked, svg.activeId, say, bridge, derived]);
}

/** A toast lives for a few seconds and then clears itself (RULE 9). */
function useSay(dispatch: Dispatch<SvgAction>): (msg: string, err?: boolean) => void {
  return useCallback((msg: string, err = false) => {
    dispatch({ type: "toast", toast: { msg, err } });
    window.setTimeout(() => dispatch({ type: "toast", toast: null }), 4200);
  }, [dispatch]);
}

/** The setters a scan writes through, plus the two bridges the boot needs. */
/**
 * The key's ORIGIN travels with it: "the store could not be read" must not be
 * shown as "no API key yet", or the user re-pastes a key the app already has.
 */
function useKeyRefresh(refs: SvgRefs, dispatch: Dispatch<SvgAction>): () => void {
  return useCallback(() => {
    void readApiKey()
      .then((read) => {
        refs.key.current = read.key;
        dispatch({ type: "key", key: read.key, source: read.source });
      })
      .catch(() => dispatch({ type: "key", key: null, source: "unreadable" }));
  }, [dispatch, refs]);
}

function useScanBridge(refs: SvgRefs, dispatch: Dispatch<SvgAction>, say: SvgCtx["say"]): SvgSetters {
  const setters = useRef<ScanSetters | null>(null);
  const loadAll = useCallback(() => {
    const target = setters.current;
    if (target !== null) void scanSources(refs, target);
  }, [refs]);
  const refreshKey = useKeyRefresh(refs, dispatch);
  // Every writer is memoised on [dispatch]: an unstable one would re-run the
  // boot effect on every render (RULE 24).
  const setRootName = useCallback((name: string) => dispatch({ type: "root", name }), [dispatch]);
  const setDiscovery = useCallback((discovery: Discovery | null) => dispatch({ type: "discovery", discovery }), [dispatch]);
  const setBusy = useCallback((busy: string | null) => dispatch({ type: "busy", busy }), [dispatch]);
  const setRootToken = useCallback(() => dispatch({ type: "root-token" }), [dispatch]);
  const setRows = useCallback((rows: SvgRow[]) => dispatch({ type: "rows", rows }), [dispatch]);
  const setRowsFn = useCallback((fn: (rows: SvgRow[]) => SvgRow[]) => dispatch({ type: "rows-fn", fn }), [dispatch]);
  const setProgress = useCallback((progress: RunProgress | null) => dispatch({ type: "progress", progress }), [dispatch]);
  const setProgressFn = useCallback((fn: (p: RunProgress | null) => RunProgress | null) => dispatch({ type: "progress-fn", fn }), [dispatch]);
  const setCurrent = useCallback((id: string | null) => dispatch({ type: "current", id }), [dispatch]);
  setters.current = { setRootName, setRows, setDiscovery, setBusy, setRootToken, say, setCurrent } as any;
  // One identity per dependency set: the boot effect depends on these members,
  // and a fresh bag per render would re-run it (RULE 24, D7).
  return useMemo(() => ({
    loadAll, refreshKey, say, setRootName, setDiscovery, setBusy, setRootToken,
    setRows, setRowsFn, setProgress, setProgressFn, setCurrent,
  }), [loadAll, refreshKey, say, setRootName, setDiscovery, setBusy, setRootToken,
    setRows, setRowsFn, setProgress, setProgressFn, setCurrent]);
}

/**
 * Once per mount: restore the remembered folder, the stored key and the cached
 * model list. A stale cache is refreshed in the background — the tab never waits
 * for the network, and a failed refresh leaves the family rules in charge.
 */
function useSvgBoot(refs: SvgRefs, bridge: BootBridge): void {
  const { loadAll, refreshKey, setRootName, setCatalog, baseUrl, say } = bridge;
  useEffect(() => {
    void bootSources(refs, { setRootName, loadAll, refreshKey, say });
    const cached = loadCatalog();
    if (cached !== null) setCatalog(cached.models);
    if (cached === null || isStale(cached)) {
      void refreshCatalog(baseUrl, refs.key.current)
        .then((models) => setCatalog(models))
        .catch(() => undefined);
    }
  }, [refs, loadAll, refreshKey, setRootName, setCatalog, baseUrl]);
}

interface BootBridge {
  loadAll: () => void;
  refreshKey: () => void;
  setRootName: (name: string) => void;
  say: (msg: string, err?: boolean) => void;
  setCatalog: (catalog: CatalogModel[] | null) => void;
  baseUrl: string;
}

/**
 * The one place a model's settings are (re)resolved: on mount, when the model
 * id changes, and when a fresh model list arrives. Whatever the new model
 * refuses is dropped and named in a warning — never silently kept, and never
 * guessed at. Runs once per (model, catalog) pair, so editing a value is safe.
 */
function useModelSync(model: SvgModel, dispatch: Dispatch<SvgAction>, say: SvgCtx["say"]): void {
  const applied = useRef("");
  const key = `${model.config.model}#${model.catalog === null ? "-" : model.catalog.length}`;
  const latest = useRef({ model, dispatch, say, key });
  latest.current = { model, dispatch, say, key };
  useEffect(() => {
    const now = latest.current;
    if (applied.current === now.key) return;
    applied.current = now.key;
    const target = now.model;
    const model_ = target.config.model;
    const { caps, params, reset } = resolveModelParams(model_, target.catalog, paramsFor(loadParamMap(), model_));
    now.dispatch({ type: "caps", caps });
    now.dispatch({ type: "params", params });
    saveParamMap(withParams(loadParamMap(), model_, params));
    const note = resetNote(model_, reset);
    if (note !== null) {
      now.dispatch({ type: "param-note", note });
      now.say(note, true);
    }
  }, [key]);
}

/** Zoom, the card's minimized state, the preview background/stroke and the prompt are
    remembered locally (RULE 6). */
function useSvgPersist(model: SvgModel): void {
  useEffect(() => saveSvgPrefs({
    thumbHeight: model.thumb, providerOpen: model.providerOpen, previewBg: model.bg, previewStroke: model.stroke,
  }), [model.thumb, model.providerOpen, model.bg, model.stroke]);
  useEffect(() => saveConfig(model.config), [model.config]);
  useEffect(() => saveConnections({ list: model.connections, activeId: model.activeConn }), [model.connections, model.activeConn]);
  useEffect(() => savePrompt(model.prompt), [model.prompt]);
}

function checkedVisibleFast(visibleIds: readonly string[], orderMap: ReadonlyMap<string, number>, checked: readonly string[]): string[] {
  if (checked.length === 0 || visibleIds.length === 0) return [];
  if (checked.length * 4 >= visibleIds.length) return checkedInView(visibleIds, checked);
  const hits: { id: string; idx: number }[] = [];
  const seen = new Set<string>();
  for (const id of checked) {
    if (seen.has(id)) continue;
    seen.add(id);
    const idx = orderMap.get(id);
    if (idx !== undefined) hits.push({ id, idx });
  }
  hits.sort((a, b) => a.idx - b.idx);
  return hits.map((h) => h.id);
}

/**
 * What the list shows, and what is `visible` — the scope of every selection, key and count. They differ only while the
 * small preview is open (2026-12-24): then a declined or SVG-less row, which it does not show, is not selected, walked
 * to or marked either. A tick it got before stays, as with a filter; the sheet says how many (sheetrows.ts).
 */
function useShown(filtered: SvgRow[], queue: SvgModel["queue"]): Pick<SvgCtx, "listed" | "visible"> & { shown: SvgRow[] } {
  const small = useSmallPreview();
  const listed = useMemo(() => withQueued(filtered, queue), [filtered, queue]);
  const shown = useMemo(() => (small ? sheetRows(filtered) : filtered), [small, filtered]);
  const visible = useMemo(() => (small ? sheetRows(listed) : listed), [small, listed]);
  return { listed, visible, shown };
}

/** The filtered/sorted view, its totals and the request count, derived only. */
function useDerived(model: SvgModel, checked: string[], folderOf?: ReadonlyMap<string, number>): Pick<SvgCtx, "listed" | "visible" | "totals" | "header" | "affected" | "requests"> {
  const sortChecks = isSelectionSort(model.sort) ? checked : undefined;
  const matching = useMemo(
    () => visibleRows(model.rows, model.filter, model.sort, { order: model.order, checked: sortChecks, dir: model.sortDir, folderOf }),
    [model.rows, model.filter, model.sort, model.sortDir, model.order, sortChecks, folderOf],
  );
  const filtered = useVisitedOnly(model.rows, matching);
  const { listed, visible, shown } = useShown(filtered, model.queue);
  const totals = useMemo(() => usageTotals(filtered.map(toListRow)), [filtered]);
  const visibleIds = useMemo(() => shown.map((r) => r.source.id), [shown]);
  const orderMap = useMemo(() => new Map(visibleIds.map((id, idx) => [id, idx])), [visibleIds]);
  const affected = useMemo(() => checkedVisibleFast(visibleIds, orderMap, checked), [visibleIds, orderMap, checked]);
  const header = useMemo((): "none" | "some" | "all" => {
    if (visibleIds.length === 0 || affected.length === 0) return "none";
    return affected.length === visibleIds.length ? "all" : "some";
  }, [visibleIds.length, affected.length]);
  const requests = useMemo(
    () => requestCount(checked.length, clampImagesPerRequest(model.config.imagesPerRequest)),
    [checked.length, model.config.imagesPerRequest],
  );
  return useMemo(() => ({ listed, visible, totals, header, affected, requests }), [listed, visible, totals, header, affected, requests]);
}

function newRefs(): SvgRefs {
  return {
    root: { current: null }, metas: new Map(), abort: { current: null }, key: { current: null },
    queue: { current: [] }, scanKey: { current: null }, seq: { current: SCAN_IDLE },
  };
}

/** Re-exported so the panel can name the row type without a second import. */
export type { SvgRow };
