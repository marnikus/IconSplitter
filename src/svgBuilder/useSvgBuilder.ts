// useSvgBuilder.ts — the only hook the builder panel calls. It composes the
// boot, persistence, computed projection and action slices into one API.
import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { toSlots } from "../lib/svgBuilder/merges";
import { useAppSlice } from "../state/useAppState";
import { useOptionalHistory } from "../state/HistoryProvider";
import type { BuilderIconAsset, BuilderListView, SelectionRecipe, SheetConfig, SheetDocument, SheetLayout } from "../lib/svgBuilder/types";
import { builderReducer, initialBuilderModel, type BuilderModel } from "./model";
import { useBuilderBoot } from "./useBuilderBoot";
import { useBuilderPersistence } from "./useBuilderPersistence";
import { useBuilderComputed, type BuilderComputed } from "./useBuilderComputed";
import { useBuilderActions } from "./useBuilderActions";
import { bindBuilderSvgEdit } from "./iconedit";
import { useArtboardUndo } from "./useArtboardUndo";
import { useSheetFileMirror } from "./useSheetFileMirror";
import type { BuilderActions } from "./actiontypes";
import { AUTO_SAVE_PAUSE_MS } from "./actions/autosave";
import { useLibrarySource } from "./useLibrarySource";
import { useVisitedSheet } from "./useVisitedSheet";

export interface BuilderApi extends BuilderModel, BuilderComputed {
  checked: readonly string[];
  activeId: string | null;
  anchorId: string | null;
  actions: BuilderActions;
}

/** `active`: the builder is the tab that is shown. */
export function useSvgBuilder(active = true): BuilderApi {
  const [model, rawDispatch] = useReducer(builderReducer, undefined, initialBuilderModel);
  const patch = useCallback((value: Partial<BuilderModel>) => rawDispatch({ type: "patch", patch: value }), []);
  const stored = useAppSlice("builder");
  // big icons (2026-11-23): the app stores placements by grid position; everything here sees slots (merges.ts)
  const slots = useMemo(() => toSlots(stored.checked, model.config.grid), [stored.checked, model.config.grid]);
  const slice = useMemo(() => ({ ...stored, checked: slots as string[] }), [stored, slots]);
  const hist = useOptionalHistory();
  const boot = useBuilderBoot(patch, model.supported);
  useBuilderPersistence(model, patch);
  const computed = useBuilderComputed(model, slice.checked, patch);
  const actions = useBuilderActions({ model, computed, boot, slice, hist, patch });
  // the grid's size, not the drawn cells: combining / breaking a big icon never grows or truncates the sheet (2026-11-23)
  useAutoPlacement(actions, computed.assets, model.config.grid.columns * model.config.grid.rows);
  useIconEditBinding(model, computed, { patch, say: boot.say });
  useArtboardUndo(model, actions);
  useSheetJsonSync(model, slice.checked, actions);
  useSheetFileMirror(model, actions); // before auto-register: a folder's first full file check is queued first
  useAutoRegister(model, actions);
  useLibrarySource(model, actions, active);
  useAutoSave(model, slice.checked, actions);
  useTextNames(model, actions);
  useLeaveSteps(model.dialog, actions);
  useVisitedSheet(model, actions, active);
  return {
    ...model, ...computed,
    checked: slice.checked, activeId: slice.activeId, anchorId: slice.anchorId, actions,
  };
}

/** First scan → draw the recipe once (and prune stale ids); a cell-count change → grow / truncate. */
function useAutoPlacement(actions: BuilderActions, assets: readonly BuilderIconAsset[], capacity: number): void {
  useEffect(() => { actions.autoPlace(); }, [actions, assets]);
  const lastCapacity = useRef(capacity);
  useEffect(() => {
    if (lastCapacity.current === capacity) return;
    lastCapacity.current = capacity;
    actions.fitSelection();
  }, [actions, capacity]);
}

/** The open artboard's sheet.json follows the edits (2026-11-16), one write per pause. */
function useSheetJsonSync(model: BuilderModel, placedIds: readonly string[], actions: BuilderActions): void {
  const folder = model.artboards.find((a) => a.id === model.editingArtboardId)?.folder ?? null;
  useEffect(() => {
    if (folder === null) return;
    const t = setTimeout(() => actions.syncSheetJson(), 600);
    return () => clearTimeout(t);
  }, [actions, folder, model.config, placedIds, model.lockedIds, model.seed, model.recipe, model.metadata]);
}

/** After each scan, with "Automatic register" on: hand-added folders join the lists (2026-11-16). Never in Database mode: its lists are the database's. */
function useAutoRegister(model: BuilderModel, actions: BuilderActions): void {
  const on = model.autoRegister && model.libraryRepo === null, scannedAssets = model.discovery?.assets ?? null;
  useEffect(() => { if (on && scannedAssets !== null) actions.registerSheets(true); }, [on, scannedAssets, actions]);
  useEffect(() => { if (scannedAssets !== null) actions.purgeTrash(); }, [scannedAssets, actions]); // the trash keeps 24 hours (2026-12-01)
}

/** Auto-save (2026-11-30): a pause after an edit saves the open artboard or edited template. */
function useAutoSave(model: BuilderModel, placedIds: readonly string[], actions: BuilderActions): void {
  const on = model.prefs.autoSave;
  useEffect(() => {
    if (!on) return undefined;
    const t = setTimeout(() => actions.autoSaveEdits(), AUTO_SAVE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [on, actions, model.config, placedIds, model.lockedIds, model.metadata, model.editingArtboardId, model.editingTemplateId]);
}

/** A sheet's text names it, when the builder is idle (2027-01-01). */
function useTextNames(model: BuilderModel, actions: BuilderActions): void {
  const idle = model.busy === null && model.artboardMeta === null && model.discovery !== null;
  useEffect(() => { if (idle) actions.nameByTexts(); }, [idle, model.artboards, actions]);
}

/** The leave flow's hidden steps (2026-11-30): Auto-save saves; after any save the next step runs on the fresh store. */
function useLeaveSteps(dialog: BuilderModel["dialog"], actions: BuilderActions): void {
  useEffect(() => {
    if (dialog === "leave-auto") actions.leaveSave();
    else if (dialog === "leave-go") actions.leaveGo();
  }, [dialog, actions]);
}

export type { BuilderIconAsset, BuilderListView, SelectionRecipe, SheetConfig, SheetDocument, SheetLayout };

/** The artboard icon editor writes into this folder; a written icon redraws at once (2026-11-15). */
function useIconEditBinding(model: BuilderModel, computed: { assets: readonly BuilderIconAsset[]; repository: { invalidate(): void } | null },
  { patch, say }: { patch: (value: Partial<BuilderModel>) => void; say: (line: string, bad?: boolean) => void }): void {
  const live = useRef({ model, computed, say });
  live.current = { model, computed, say };
  const iconAt = (svgPath: string) => live.current.computed.assets.find((a) => a.svgPath === svgPath);
  useEffect(() => bindBuilderSvgEdit({
    root: () => live.current.model.root,
    say: (line, bad) => live.current.say(line, bad),
    icon: (svgPath) => { const a = iconAt(svgPath); return a === undefined ? null : { id: a.id, label: a.label, svgPath }; },
    written: (svgPath, markup) => {
      const asset = iconAt(svgPath);
      live.current.computed.repository?.invalidate();
      if (asset !== undefined) patch({ svgTexts: { ...live.current.model.svgTexts, [asset.id]: markup } });
    },
  }), [patch]);
}
