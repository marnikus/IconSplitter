// actions.ts — what the user can do on the "SVG to upload" tab (RULE 2/4/24).
// Every action is a small hook over one context object: the current model
// snapshot, the dispatch that changes it, the mutable refs (root handle, key,
// aborts, journal) and the shared history. The batch runners live in
// metaactions/exportactions; the selection, dialog and clipboard actions in
// uiactions. This file owns the source, view, settings, provider and key
// actions. Selection uses `uploadChecked`; settings use `uploadSettings` for
// bulk apply and per-icon overrides. Global defaults stay persisted but not
// undoable (the same class as presets).

import { useCallback, useMemo, useRef, type Dispatch } from "react";
import type { DirHandleLike } from "../lib/fs";
import type { SelectIntent } from "../lib/reviewselect";
import type { PreviewBackground } from "../lib/svgbackground";
import { parsePreviewBackground } from "../lib/svgbackground";
import type { GeminiConfig } from "../lib/upload/gemini";
import { parseGeminiConfig } from "../lib/upload/gemini";
import type { IconMetadata } from "../lib/upload/meta";
import {
  normalizeSettings, type SettingsOverrides, type UploadSettings,
} from "../lib/upload/settings";
import type { HistoryActions } from "../state/HistoryProvider";
import { pickFolderFor } from "../ui/pickroot";
import { retryCapture } from "../ui/rootcapture";
import { clearGeminiKey, saveGeminiKey } from "./keystore";
import type { UploadDiscovery } from "./discovery";
import { rememberTabRoot, rescanTabRoot } from "../state/tabroot";
import type { UploadCounts } from "./rowmodel";
import { useMetaActions } from "./metaactions";
import { usePromptActions, type PromptActions } from "./promptactions";
import { useRenameActions } from "./renameactions";
import { useModelCheckActions } from "./modelcheck";
import { useDbSaveActions } from "./dbsave";
import { useExportActions } from "./exportactions";
import { useDownloadActions } from "./downloadactions";
import { useUiActions } from "./uiactions";
import { useShadowActions } from "./shadowactions";
import { useBadgeActions } from "./badgeactions";
import { useRowBadgeActions } from "./rowbadgeactions";
import { useSizeGuideActions } from "./sizeguideactions";
import { useSelectedSettingsActions } from "./settingsreset";
import { useOverrideActions, useOverrideResetActions } from "./overrideactions";
import { onlyDatabase, setOnlyDatabase } from "./onlydatabase";
import { useUploadRemoveAction, useUploadReviewFollower } from "./removerows";
import { getAppState } from "../state/appstore";
import type { UploadAction, UploadModel } from "./statemodel";
import {
  ALL_UPLOAD_FILTER,
  type UploadListFilter, type UploadRow, type UploadSort, type UploadRefs,
} from "./types";

/** Everything an action may touch. One object, passed everywhere. */
export interface UploadCtx {
  m: UploadModel;
  dispatch: Dispatch<UploadAction>;
  refs: UploadRefs;
  hist: HistoryActions;
  rows: UploadRow[];
  visible: UploadRow[];
  checked: string[];
  activeId: string | null;
  header: "none" | "some" | "all";
  counts: UploadCounts;
  say: (msg: string, err?: boolean) => void;
  loadAll: (audible?: boolean) => void;
  setRootName: (name: string) => void;
  setDiscovery: (d: UploadDiscovery | null) => void;
  setBusy: (b: string | null) => void;
}

/**
 * The public action surface of the tab, in the order the panel uses them. The
 * prompt panel's gestures are part of it (promptactions owns their rules), so
 * the panel reads ONE surface and never reaches into a store.
 */
export interface UploadActions extends PromptActions {
  chooseRoot: () => void;
  rescan: () => void;
  setThumb: (px: number) => void;
  setBg: (bg: PreviewBackground) => void;
  setProviderOpen: (open: boolean) => void;
  setFilter: (patch: Partial<UploadListFilter>) => void;
  setSort: (sort: UploadSort) => void;
  clearFilters: () => void;
  setDefaults: (patch: Partial<UploadSettings>) => void;
  setOverride: (id: string, patch: SettingsOverrides) => void;
  resetOverride: (id: string) => void;
  /** Bulk: clear every checked icon's overrides — one undoable entry. */
  resetOverridesSelected: (ids: string[]) => void;
  /** Freeze current global settings as local pins on the checked batch. */
  applySettingsSelected: (ids: string[]) => void;
  toggleShadowSelected: (ids: string[]) => void;
  setShadowSelected: (ids: string[], patch: Partial<Pick<UploadSettings, "shadowWidthPct" | "shadowGapPct">>) => void;
  toggleBadgeSelected: (ids: string[]) => void;
  toggleSizeGuideSelected: (ids: string[]) => void;
  setGemini: (patch: Partial<GeminiConfig>) => void;
  checkModel: () => void;
  saveKey: (key: string) => void;
  forgetKey: () => void;
  toggleCheck: (id: string) => void;
  selectVisible: () => void;
  /** Replace the checks with N random listed items (checked-only pool when some are checked). */
  selectRandom: (count: number) => void;
  invertVisible: () => void;
  uncheckVisible: () => void;
  deselectAll: () => void;
  checkActive: () => void;
  uncheckActive: () => void;
  selectRow: (id: string, intent: SelectIntent) => void;
  setActive: (id: string) => void;
  openSettings: (id: string | null) => void;
  openRowBadges: () => void;
  addRowBadge: (name: string, color?: string) => void;
  removeRowBadge: (id: string) => void;
  renameRowBadge: (id: string, name: string) => void;
  recolorRowBadge: (id: string, color: string) => void;
  toggleRowBadge: (pairId: string, badgeId: string) => void;
  removeRowBadgeSelected: (badgeId: string) => void;
  applyRowBadgeSelected: (ids: string[], badgeId: string) => void;
  dismissDialog: () => void;
  requestMetadata: (ids: string[]) => void;
  /** Bulk: every selected icon that still needs metadata gets one paid call. */
  generateMetadataSelected: (ids: string[]) => void;
  /** Bulk: replace metadata only for selected icons that already have it. */
  regenerateMetadataSelected: (ids: string[]) => void;
  /** Bulk: generate the missing metadata FIRST, then export the whole selection. */
  exportSelected: (ids: string[]) => void;
  confirmMetadata: () => void;
  cancelMetadata: () => void;
  acceptMetadata: (id: string) => void;
  /** Bulk: validate/accept selected drafts locally, then re-embed existing exports. */
  acceptMetadataSelected: (ids: string[]) => void;
  editMetadata: (id: string, patch: Partial<IconMetadata>) => void;
  copyMeta: (id: string, field: "title" | "description" | "tags") => void;
  /** Bulk: the selection's committed SVG/JPG/EPS copied into one folder the user picks (2026-10-08). */
  downloadSelected: (ids: string[]) => void;
  cancelDownload: () => void;
  exportRows: (ids: string[]) => void;
  exportRow: (id: string) => void;
  cancelExport: () => void;
  /** 🗄 The finished SVG + EPS to the library database, without an export (2026-12-25, dbsave.ts). */
  saveToDb: (ids: string[]) => void;
  openLocation: (id: string) => void;
  /** Remove from this list = decline the item in Generate SVG (Undo brings it back). */
  removeRows: (ids: string[]) => void;
  /** Upload file naming (`workName` stays; exported files use `uploadName`). */
  setRowUploadName: (id: string, next: string | null) => void;
  renameSelectedForUpload: (ids: string[]) => void;
}

/** One hook's share of the action surface, so the composition stays typed. */
export type Slice<K extends keyof UploadActions> = Pick<UploadActions, K>;

export function useUploadActions(ctx: UploadCtx): UploadActions {
  // Every slice reads `ctx` through a ref and returns stable callbacks, so the
  // flattened bag only changes when the context does (D7). Hooks are called at
  // the top level; the spread itself is memoized.
  const source = useSourceActions(ctx);
  const view = useViewActions(ctx);
  const defaults = useDefaultsActions(ctx);
  const overrides = useOverrideActions(ctx);
  const resets = useOverrideResetActions(ctx);
  const selected = useSelectedSettingsActions(ctx);
  const shadow = useShadowActions(ctx);
  const badge = useBadgeActions(ctx);
  const rowBadge = useRowBadgeActions(ctx);
  const sizeGuide = useSizeGuideActions(ctx);
  const gemini = useGeminiActions(ctx);
  const modelCheck = useModelCheckActions(ctx);
  const key = useKeyActions(ctx);
  const ui = useUiActions(ctx);
  const meta = useMetaActions(ctx);
  const exp = useExportActions(ctx);
  const dbSave = useDbSaveActions(ctx);
  const download = useDownloadActions(ctx);
  const prompt = usePromptActions(ctx);
  const remove = useRemoveRows(ctx);
  const rename = useRenameActions(ctx);
  return useMemo(() => ({
    ...source, ...view, ...defaults, ...overrides, ...resets, ...selected, ...shadow, ...badge, ...rowBadge,
    ...sizeGuide, ...gemini, ...modelCheck, ...key, ...ui, ...meta, ...exp, ...dbSave, ...download, ...prompt, ...remove, ...rename,
  }), [source, view, defaults, overrides, resets, selected, shadow, badge, rowBadge, sizeGuide, gemini, modelCheck, key, ui, meta, exp, dbSave, download, prompt, remove, rename]);
}

/** Remove + the list following every written item decision (a click, an undo, a redo). */
function useRemoveRows(ctx: UploadCtx): Slice<"removeRows"> {
  const rescanIfOpen = () => {
    if (getAppState().tab === "upload" && ctx.rows.every((r) => r.running === null)) ctx.loadAll();
  };
  const setRowsFn = (fn: (rows: UploadRow[]) => UploadRow[]) => {
    ctx.refs.scanKey.current = null; // the list no longer matches the last scan: the next one must apply
    ctx.dispatch({ type: "rows-fn", fn });
  };
  useUploadReviewFollower({ rows: ctx.rows, setRowsFn, rescanIfOpen });
  const removeRows = useUploadRemoveAction(ctx);
  return useMemo(() => ({ removeRows }), [removeRows]);
}

function useSourceActions(ctx: UploadCtx): Slice<"chooseRoot" | "rescan"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const chooseRoot = useCallback(() => {
    void (async () => {
      const c = latest.current;
      const picked = await pickFolderFor((h) => {
        c.refs.root.current = h;
        c.dispatch({ type: "root", name: h.name });
        void rememberTabRoot("upload", h);
        setOnlyDatabase(false); // a folder the user opens is worked from
      });
      if (!picked) return c.say("Folder picking needs Chrome or Edge — or was cancelled", true);
      c.loadAll(true);
      c.say(picked.message ?? `Approved SVGs scanned from ${picked.handle.name}`);
    })();
  }, []);
  const rescan = useCallback(() => {
    const c = latest.current;
    // before any await: the click's own gesture is what allows the read (I-52)
    if (onlyDatabase()) return c.loadAll(true); // no folder is read
    const root = c.refs.root.current as DirHandleLike | null;
    void retryCapture(root).then((captured) => { if (captured !== null) c.say(captured); }).catch(() => undefined);
    // the click is the one moment the browser may be asked to re-open a restored folder
    void rescanTabRoot(root, c.say, () => c.loadAll(true));
  }, []);
  return { chooseRoot, rescan };
}

function useViewActions(ctx: UploadCtx): Slice<"setThumb" | "setBg" | "setProviderOpen" | "setFilter" | "setSort" | "clearFilters"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const setThumb = useCallback((px: number) => latest.current.dispatch({ type: "thumb", px }), []);
  // validated on the way in as well as on the way out (RULE 13)
  const setBg = useCallback((bg: PreviewBackground) => latest.current.dispatch({ type: "bg", bg: parsePreviewBackground(bg) }), []);
  const setProviderOpen = useCallback((open: boolean) => latest.current.dispatch({ type: "provider-open", open }), []);
  const setFilter = useCallback((patch: Partial<UploadListFilter>) => latest.current.dispatch({ type: "filter", patch }), []);
  const setSort = useCallback((sort: UploadSort) => latest.current.dispatch({ type: "sort", sort }), []);
  const clearFilters = useCallback(() => latest.current.dispatch({ type: "filter", patch: ALL_UPLOAD_FILTER }), []);
  return { setThumb, setBg, setProviderOpen, setFilter, setSort, clearFilters };
}

/** Global defaults: persisted, never on the undo timeline (design §6). */
function useDefaultsActions(ctx: UploadCtx): Slice<"setDefaults"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const setDefaults = useCallback((patch: Partial<UploadSettings>) => {
    const c = latest.current;
    const defaults = normalizeSettings({ ...c.m.defaults, ...patch });
    c.dispatch({ type: "defaults", defaults });
  }, []);
  return { setDefaults };
}

/** The provider config (persisted locally, validated on read). */
function useGeminiActions(ctx: UploadCtx): Slice<"setGemini"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const setGemini = useCallback((patch: Partial<GeminiConfig>) => {
    const c = latest.current;
    const gemini = parseGeminiConfig({ ...c.m.gemini, ...patch });
    c.dispatch({ type: "gemini", gemini });
  }, []);
  return { setGemini };
}

/** The API key: IndexedDB secrets, masked in the UI, never logged (RULE 20). */
function useKeyActions(ctx: UploadCtx): Slice<"saveKey" | "forgetKey"> {
  const latest = useRef(ctx);
  latest.current = ctx;
  const saveKey = useCallback((key: string) => {
    void (async () => {
      const c = latest.current;
      // An empty field is a slip, not a deletion: it never touches the stored
      // key (the Save button is disabled for it too), and the toast says how to
      // really clear one. Never throws.
      const outcome = await saveGeminiKey(key);
      if (outcome === "empty") return c.say("Type the key first — an empty field does not erase the stored one", true);
      const trimmed = key.trim();
      c.refs.key.current = trimmed;
      c.dispatch({ type: "key", key: trimmed, source: outcome });
      c.say(outcome === "device"
        ? "Gemini API key stored on this device"
        : "Gemini API key kept for this session only — storage refused the write", outcome === "session");
    })();
  }, []);
  const forgetKey = useCallback(() => {
    void (async () => {
      const c = latest.current;
      await clearGeminiKey();
      c.refs.key.current = null;
      c.dispatch({ type: "key", key: null, source: "none" });
      c.say("Gemini API key cleared from this device");
    })();
  }, []);
  return { saveKey, forgetKey };
}

