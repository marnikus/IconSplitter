// useStockUpload.ts — flat orchestration hook for the "Upload" (stockUpload) tab.

import { LIST_VIEW_KEYS, useSaveListView } from "../state/listviewstore";
import { useCallback, useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import { fsSupported } from "../batch/picker";
import type { DirHandleLike } from "../lib/fs";
import { pruneRowSelection, sameRowSelection } from "../lib/reviewselect";
import { useShownChecks } from "../ui/useShownChecks";
import { dropFromMulti } from "../lib/multifilter";
import type { StockDiscovery } from "../lib/stockupload/discovery";
import { withDeletedIcons } from "../lib/stockupload/deletedgate";
import { withFileLinks } from "../lib/stockupload/oldfiles";
import type { ExportedItem, StockPresetState } from "../lib/stockupload/types";
import { ensureHardcodedBadges, ensureNamedBadge, type RowBadgeState } from "../lib/upload/rowbadge";
import { useHistoryActions } from "../state/HistoryProvider";
import { getAppState, patchStockUpload } from "../state/appstore";
import { listTargetsKnown, rememberListTargets } from "../state/listtargets";
import { useAppSlice } from "../state/useAppState";
import { getRowBadgeState, setRowBadgeState, subscribeRowBadges } from "../upload/rowbadgestore";
import { useStockFtpActions, type StockFtpActions } from "./ftpactions";
import { autoUploadIsOn } from "./autostore";
import { hasFtpCredentials } from "./keystore";
import {
  createStockRefs, initialStockModel, reduceStockModel,
  type StockModelAction, type StockRefs, type StockUploadModel,
} from "./model";
import { useStockPanelOps, type StockPanelOps } from "./panelops";
import { useStockRenameOps, type StockRenameOps } from "./renameops";
import { getStockPresetState, subscribeStockPresets } from "./presetstore";
import { problemTest, useProblemRank } from "./problems";
import { filterAndSortItems, stockHeaderState } from "./rowlist";
import { scanFingerprint, scanStockUpload } from "./scan";
import { loadScanSnapshot } from "./scansnapshot";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import { useFileLinks } from "../library/filelinks";
import { updateFiles } from "../library/filework";
import { openPackageRoot } from "../library/packagestore";
import { isPackageRoot } from "../library/packageroot";
import { onLibraryChanged } from "../library/approvalsync";
import { onPackagesArrived } from "../library/packagenotes";
import { beginScan } from "../lib/scanseq";
import { bootTabRoot } from "../state/tabroot";
import { useLostSheets } from "../svgBuilder/lostsheets";
import { useStockRemoveAction, useStockReviewFollower } from "./removerows";
import {
  useStockRowBadgeActions, useStockSelectionActions,
  type StockBadgeApi, type StockSelectionApi,
} from "./selectionactions";

export interface StockUploadApi extends StockSelectionApi, StockBadgeApi, StockFtpActions, StockPanelOps, StockRenameOps {
  supported: boolean;
  model: StockUploadModel;
  rootRef: { current: DirHandleLike | null };
  presetState: StockPresetState;
  rowBadges: RowBadgeState;
  items: ExportedItem[];
  visible: ExportedItem[];
  checked: string[];
  activeId: string | null;
  header: "none" | "some" | "all";
  /** Remove from this list = decline the source item in Generate SVG (Undo brings it back). */
  removeItems: (ids: string[]) => void;
  /** Makes an item's files again from its icon as it is now (library/filework.ts). */
  updateFiles: (id: string) => void;
  say: (msg: string, err?: boolean) => void;
}

/**
 * Drops checks a rescan no longer knows. Writes ONLY a real prune (an unchanged selection is no gesture, so an
 * idle page finishing a scan cannot claim the snapshot), and the first scan after start that found nothing
 * prunes nothing (2026-11-08).
 */
export function commitKnownSelection(knownIds: readonly string[]): void {
  const firstScan = !listTargetsKnown("stockUpload");
  rememberListTargets("stockUpload", knownIds);
  if (knownIds.length === 0 && firstScan) return;
  const cur = getAppState().stockUpload;
  const before = { checked: cur.checked, active: cur.activeId, anchor: cur.anchorId };
  const pruned = pruneRowSelection(before, new Set(knownIds));
  if (!sameRowSelection(before, pruned)) patchStockUpload({ checked: pruned.checked, activeId: pruned.active, anchorId: pruned.anchor });
}

function applyDiscoveredItems(found: StockDiscovery, dispatch: (a: StockModelAction) => void): void {
  commitKnownSelection(found.items.map((it) => it.id));
  dispatch({ type: "patch", patch: { discovery: found } });
}

function syncPresetsBadges(presets: StockPresetState["presets"]): void {
  const start = getRowBadgeState();
  let next = ensureHardcodedBadges(start);
  for (const preset of presets) {
    next = ensureNamedBadge(next, preset.name, preset.id).state;
  }
  if (next !== start) setRowBadgeState(next);
}

/**
 * The last session's list at once (2026-12-16, scansnapshot.ts): a scan of 1 280 packages takes many seconds in the
 * browser, so the kept result is shown before the folder is read. A scan that already answered wins; an unchanged
 * folder's scan then changes nothing (the same scan key).
 */
async function showKeptScan(root: DirHandleLike, r: StockRefs, dispatch: (a: StockModelAction) => void, alive: () => boolean): Promise<void> {
  const kept = await loadScanSnapshot(root);
  if (kept === null || !alive() || r.root.current !== root || r.scan.scanKey.current !== null) return;
  r.scan.scanKey.current = scanFingerprint(root.name, kept);
  applyDiscoveredItems(kept, dispatch);
}

interface BootIo { runScan: (audible?: boolean) => void; say: (m: string, err?: boolean) => void }

function leaveSide(r: StockRefs, dispatch: (a: StockModelAction) => void): void {
  r.scan.seq = beginScan(r.scan.seq).seq; // a scan still under way shows nothing
  r.scan.scanKey.current = null;
  r.root.current = null;
  dispatch({ type: "patch", patch: { rootName: "", discovery: null, busy: null } });
}

/** The remembered folder at start — the start every folder tab shares (state/tabroot). */
function useRestoredRoot(r: StockRefs, dispatch: (a: StockModelAction) => void, io: BootIo): void {
  const { runScan, say } = io;
  const mode = useLibraryMode();
  useEffect(() => {
    let alive = true;
    // Database mode (2026-12-18, library/packagestore.ts): the packages come from the database — no folder is restored or read
    // the switch turned (2026-12-28): what the other side showed goes at once, a row would read its picture there
    if (r.root.current !== null && isPackageRoot(r.root.current) !== (mode === "database")) leaveSide(r, dispatch);
    if (mode === "database") return undefined;
    // the start every folder tab shares (state/tabroot): shown at once, scanned only when readable
    void bootTabRoot("stock", {
      show: (root) => {
        if (!alive) return;
        r.root.current = root;
        r.scan.scanKey.current = null;
        dispatch({ type: "patch", patch: { rootName: root.name } });
        void showKeptScan(root, r, dispatch, () => alive);
      },
      scan: () => { if (alive) runScan(false); },
      say: (m, err) => { if (alive) say(m, err); },
    });
    return () => { alive = false; };
  }, [r, dispatch, runScan, say, mode]);
}

function useBootEffects(r: StockRefs, presets: StockPresetState["presets"], dispatch: (a: StockModelAction) => void, io: BootIo): void {
  useRestoredRoot(r, dispatch, io);

  useEffect(() => {
    syncPresetsBadges(presets);
    let alive = true;
    for (const p of presets) {
      void hasFtpCredentials(p.id).then((saved) => { if (alive) dispatch({ type: "cred", id: p.id, saved }); });
    }
    return () => { alive = false; };
  }, [presets, dispatch]);
}

/** Database mode: the database's packages as the tab's folder, read fresh for every scan; null (said) when the database does not answer. */
async function databaseRoot(r: StockRefs, dispatch: (a: StockModelAction) => void, say: (m: string, err?: boolean) => void): Promise<DirHandleLike | null> {
  const got = await openPackageRoot();
  if (libraryMode() !== "database") return null; // a folder was opened meanwhile — a late answer never replaces it (2026-12-22)
  if (!got.ok) { say(`Database not available — ${got.reason}. Switch to 📁 Folders to work from a folder.`, true); return null; }
  r.root.current = got.root;
  dispatch({ type: "patch", patch: { rootName: got.root.name } });
  return got.root;
}

function useScanTrigger(r: StockRefs, dispatch: (a: StockModelAction) => void, say: (m: string, err?: boolean) => void) {
  return useCallback(async (audible = false) => {
    const root = libraryMode() === "database" ? await databaseRoot(r, dispatch, say) : r.root.current;
    if (!root) return;
    dispatch({ type: "patch", patch: { rootToken: Date.now() } });
    void scanStockUpload(r.scan, root, {
      setRootName: (rootName) => dispatch({ type: "patch", patch: { rootName } }),
      setDiscovery: (found) => applyDiscoveredItems(found, dispatch),
      setBusy: (busy) => dispatch({ type: "patch", patch: { busy } }),
      say,
    }, audible);
  }, [r, dispatch, say]);
}

function useToast(r: StockRefs, dispatch: (a: StockModelAction) => void) {
  return useCallback((text: string, err = false) => {
    if (r.toastTimer.current) clearTimeout(r.toastTimer.current);
    dispatch({ type: "patch", patch: { toast: { text, err } } });
    r.toastTimer.current = setTimeout(() => dispatch({ type: "patch", patch: { toast: null } }), 4000);
  }, [r, dispatch]);
}

const itemId = (item: ExportedItem): string => item.id;

/** The packages of the scan with what is wrong with their files (2026-12-26): a deleted icon on a sheet, a declined icon, a drawing changed since. */
function useListedItems(model: StockUploadModel, active: boolean): ExportedItem[] {
  const lost = useLostSheets(), known = useFileLinks(active, autoUploadIsOn), links = known?.links ?? null;
  return useMemo(() => [...withFileLinks(withDeletedIcons(model.discovery?.items ?? [], lost), links)], [model.discovery, lost, links]);
}

interface ListParts { model: StockUploadModel; checked: readonly string[]; rowBadges: RowBadgeState; presets: StockPresetState; active: boolean }

function useDerivedList({ model, checked, rowBadges, presets, active }: ListParts) {
  const items = useListedItems(model, active), rank = useProblemRank(model.sort === "problems" || model.filter.problemsOnly, presets, rowBadges);
  const visible = useMemo(() => filterAndSortItems({ items, filter: model.filter, sort: model.sort, rowBadges, checked, rank, isProblem: problemTest(rank) }),
    [items, model.filter, model.sort, rowBadges, checked, rank]);
  const header = useMemo(() => stockHeaderState(visible, checked), [visible, checked]);
  // The selection is the checked rows that are SHOWN (2026-12-08): a narrower filter narrows every count and button.
  return { items, visible, header, checked: useShownChecks(checked, visible, itemId) };
}

/** A deleted badge leaves the badge filter; the rest of the picks stay. */
function dropBadgeFromFilter(model: StockUploadModel, dispatch: (a: StockModelAction) => void, id: string): void {
  const badge = dropFromMulti(model.filter.badge, id, "all");
  if (badge !== model.filter.badge) dispatch({ type: "filter", patch: { badge } });
}

/**
 * Database mode: the packages are listed, and again when some were saved elsewhere (an export, 🗄 Save to DB; 2026-12-25)
 * or the database is another one, was imported into or reverted — never for an approved or declined icon. A hidden tab
 * waits until it is looked at — a listing reads every package's record, 27 MB — unless ⏱ Auto upload works from it.
 */
function useDatabasePackages(active: boolean, runScan: (audible?: boolean) => void): void {
  const mode = useLibraryMode();
  const shown = useRef(active), waiting = useRef(false);
  shown.current = active;
  useEffect(() => {
    if (mode !== "database") return undefined;
    const list = () => { if (shown.current || autoUploadIsOn()) runScan(false); else waiting.current = true; };
    list();
    const offs = [onPackagesArrived(list), onLibraryChanged((news) => { if (news === "all") list(); })];
    return () => { for (const off of offs) off(); };
  }, [mode, runScan]);
  useEffect(() => {
    if (!active || !waiting.current) return;
    waiting.current = false;
    if (mode === "database") runScan(false);
  }, [active, mode, runScan]);
}

export function useStockUpload(active = true): StockUploadApi {
  const [model, dispatch] = useReducer(reduceStockModel, undefined, initialStockModel);
  useSaveListView(LIST_VIEW_KEYS.stock, { filter: model.filter, sort: model.sort });
  const refs = useRef<StockRefs | null>(null);
  if (refs.current === null) refs.current = createStockRefs();
  const r = refs.current;
  const hist = useHistoryActions(), selSlice = useAppSlice("stockUpload");
  const presetState = useSyncExternalStore(subscribeStockPresets, getStockPresetState);
  const rowBadges = useSyncExternalStore(subscribeRowBadges, getRowBadgeState);
  const say = useToast(r, dispatch);
  const runScan = useScanTrigger(r, dispatch, say);
  useBootEffects(r, presetState.presets, dispatch, { runScan, say });
  useDatabasePackages(active, runScan);
  const { items, visible, header, checked } = useDerivedList({ model, checked: selSlice.checked, rowBadges, presets: presetState, active });
  const selection = useStockSelectionActions({ visible, checked }, hist, say);
  const badges = useStockRowBadgeActions(hist, say, (id) => dropBadgeFromFilter(model, dispatch, id), checked);
  const ftp = useStockFtpActions({
    presetState, bridgeUrl: model.prefs.bridgeUrl, rootRef: r.root, say,
    setCredSaved: (id, saved) => dispatch({ type: "cred", id, saved }),
    setTestStatus: (testStatus) => dispatch({ type: "patch", patch: { testStatus } }),
  });
  const ops = useStockPanelOps({ model, items, checked, presetState, rowBadges, r, dispatch, say, runScan });
  const rename = useStockRenameOps({ model, items, checked, r, dispatch, say, runScan });
  const removeItems = useRemoveItems({ model, items, r, dispatch, runScan, say, hist });
  return {
    supported: fsSupported(), model, rootRef: r.root, presetState, rowBadges,
    items, visible, checked, activeId: selSlice.activeId, header,
    ...selection, ...badges, ...ftp, ...ops, ...rename, removeItems, updateFiles: useUpdateFiles(say), say,
  };
}

const useUpdateFiles = (say: StockUploadApi["say"]) => useCallback((id: string) => { void updateFiles([id], say); }, [say]);

interface RemoveParts {
  model: StockUploadModel;
  items: ExportedItem[];
  r: StockRefs;
  dispatch: (a: StockModelAction) => void;
  runScan: (audible?: boolean) => void;
  say: (m: string, err?: boolean) => void;
  hist: ReturnType<typeof useHistoryActions>;
}

/** Remove + the list following every written item decision (a click, an undo, a redo). */
function useRemoveItems(p: RemoveParts): (ids: string[]) => void {
  const setItems = (next: ExportedItem[]) => {
    if (p.model.discovery === null) return;
    p.r.scan.scanKey.current = null; // the list no longer matches the last scan: the next one must apply
    p.dispatch({ type: "patch", patch: { discovery: { ...p.model.discovery, items: next } } });
  };
  const rescanIfOpen = () => { if (getAppState().tab === "stockUpload" && !p.model.uploading) p.runScan(false); };
  useStockReviewFollower({ items: p.items, setItems, rescanIfOpen });
  return useStockRemoveAction({ items: p.items, uploading: p.model.uploading, say: p.say, hist: p.hist });
}
