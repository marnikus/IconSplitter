// actiontypes.ts — the narrow context all builder actions see. Presentation
// never reads the store directly; it calls these stable interfaces.
import type { HistoryActions } from "../state/HistoryProvider";
import type { Multi } from "../lib/multifilter";
import type { RowSelection } from "../lib/reviewselect";
import type { GeminiConfig } from "../lib/upload/gemini";
import type { BuilderIconAsset, BuilderProfile, SelectionRecipe, SheetConfig, SheetLayout, SheetPreset } from "../lib/svgBuilder/types";
import type { LayoutPresetId } from "../lib/svgBuilder/config";
import type { SimilarityReference } from "../lib/iconIndex/similarity";
import type { IconIndexRecord } from "../lib/iconIndex/record";
import type { SheetDocument } from "../lib/svgBuilder/types";
import type { PresetActions } from "../ui/presetops";
import type { BuilderDiscovery } from "./discovery";
import type { AssetRepository } from "./repository";
import type { BuilderModel } from "./model";
import type { RowChecks } from "./rowchecks";
import type { BuilderScanRefs } from "./scan";
import type { SheetMetadataFields } from "../lib/svgBuilder/types";
import type { DirHandleLike } from "../lib/fs";

export interface BuilderActionContext {
  model: BuilderModel;
  assets: readonly BuilderIconAsset[];
  /** The icons the STYLES filter allows in sheets (2026-11-23): every pick draws from these. */
  pickable: readonly BuilderIconAsset[];
  visibleAssets: readonly BuilderIconAsset[];
  placedIds: readonly string[];
  repository: AssetRepository | null;
  document: SheetDocument | null;
  layout: SheetLayout;
  profiles: readonly BuilderProfile[];
  reference: SimilarityReference;
  scoreOf: (asset: BuilderIconAsset) => number | null;
  index: ReadonlyMap<string, IconIndexRecord>;
  checked: RowSelection;
  discovery: BuilderDiscovery | null;
  scanRefs: BuilderScanRefs;
  hist: HistoryActions | null;
  presetActions: PresetActions;
  dispatch: (patch: Partial<BuilderModel>) => void;
  setChecked: (next: RowSelection, label: string) => void;
  /** Automatic placement (first scan, grid resize): no history entry. */
  setCheckedQuiet: (ids: readonly string[]) => void;
  setRoot: (root: DirHandleLike | null) => void;
  setDiscovery: (found: BuilderDiscovery | null) => void;
  setBusy: (busy: string | null) => void;
  say: (message: string, error?: boolean) => void;
}

export interface BuilderActions {
  openFolder: () => void;
  rescan: () => void;
  /** `gesture` coalesces a slider drag into one undo entry. */
  setConfig: (config: SheetConfig, label?: string, gesture?: boolean | string) => void;
  applyLayoutPreset: (id: LayoutPresetId) => void;
  resetConfig: () => void;
  setRecipe: (patch: Partial<SelectionRecipe>) => void;
  reshuffle: () => void;
  toggleAsset: (id: string) => void;
  toggleLock: (id: string) => void;
  /** Artboard ×: remove the icon from the sheet and keep it out of later picks. */
  excludeAsset: (id: string, keepEmpty?: boolean) => void;
  restoreExcluded: () => void;
  toggleScores: (show: boolean) => void;
  /** Opacity of the artboard % labels, 1–100. */
  setScoreOpacity: (percent: number) => void;
  /** 🗑 Decline the icon in Generate SVG (no longer approved; one undoable step). */
  declineAsset: (id: string) => void;
  /** The builder follows a decline: the icons leave the library, sheet and locks. `sheets`: left the database with them (2026-12-28). */
  dropAssets: (ids: readonly string[], sheets?: readonly string[]) => void;
  /** Show / hide the "used N times" index on the artboard's icons (display-only). */
  toggleUsage: (show: boolean) => void;
  /** ◀ ▶ / ← →: the previous / next template; ↑ ↓: the previous / next artboard of the template on the stage (2026-11-23). */
  stepTemplate: (by: -1 | 1) => void;
  stepArtboard: (by: -1 | 1) => void;
  /** STYLES (2026-11-23): which icon styles may be in sheets; icons of an unchecked style leave the sheet (one undo step). */
  setStyleFilter: (next: import("../lib/multifilter").Multi<string>) => void;
  setSetStyles: (next: import("../lib/multifilter").Multi<string>) => void;
  /** Big icons (2026-11-23): ⊞ marks / unmarks a cell (four of a 2 × 2 square combine), ✕ breaks a big icon, its own stroke (0 = the sheet's). */
  markMergeCell: (slot: number) => void;
  breakMerge: (slot: number) => void;
  setMergeStroke: (slot: number, width: number) => void;
  /** Show / hide the red layout guides, and their opacity 1–100 (display-only). */
  toggleGuides: (show: boolean) => void;
  /** "Filter previews" (2026-12-15): the stage strip and ↑ ↓ follow the Final artboards filters (display-only). */
  toggleStripFilter: (on: boolean) => void;
  setGuideOpacity: (percent: number) => void;
  clearSelection: () => void;
  setSearch: (query: string) => void;
  setCategory: (category: string) => void;
  /** The library's Group filter on 🗄 Database (ui/GroupFilter). */
  setGroup: (group: Multi<string>) => void;
  /** The pick without a group that was removed: the sheet stays as it is. */
  dropGroupPick: (group: Multi<string>) => void;
  autoPlace: () => void;
  fitSelection: () => void;
  setZoom: (zoom: number) => void;
  fitZoom: () => void;
  undo: () => void;
  redo: () => void;
  toggleProvider: (open: boolean) => void;
  /** Fold / unfold the metadata prompt + Gemini widget. */
  toggleMeta: (open: boolean) => void;
  /** A dragged widget height in px; null restores the natural height. */
  setMetaHeight: (height: number | null) => void;
  setPrompt: (text: string) => void;
  resetPrompt: () => void;
  presets: PresetActions;
  setGemini: (patch: Partial<GeminiConfig>) => void;
  checkModel: () => void;
  saveKey: (key: string) => void;
  forgetKey: () => void;
  generateMetadata: () => void;
  confirmMetadata: () => void;
  cancelMetadata: () => void;
  acceptMetadataDraft: () => void;
  /** The current sheet's metadata fields (2026-11-14, the upload tab's editor): edit, then ✓ Accept re-validates. */
  editMetadata: (patch: Partial<SheetMetadataFields>) => void;
  acceptMetadata: () => void;
  exportSvg: () => void;
  exportPng: () => void;
  copySvg: () => void;
  savePreset: () => void;
  loadPreset: (text: string) => void;
  openBrief: () => void;
  openExportFormats: () => void;
  /** "Icons indexing": vectorise every approved icon whose index is missing or stale. */
  startIndexing: () => void;
  cancelIndexing: () => void;
  openMetadata: () => void;
  /** One honest toast line (status). */
  say: (message: string, error?: boolean) => void;
  closeDialog: () => void;
  /** ↺ Template (2026-11-14): the artboard drops its own look changes and inherits everything again. */
  resetArtboardLook: (id: string) => void;
  /** ↺ Template (N) (2026-11-23): the checked artboards with own look changes follow their templates again — one undo step. */
  resetArtboardLooks: (ids: readonly string[]) => void;
  /** "Apply to all selected" beside SUPPORTING TITLE (2026-12-15): the stage's supporting title onto every checked artboard in view — one undo step. */
  applySubtitleToChecked: () => void;
  /** Metadata confirmation choices (2026-11-23): the whole sheet or only its icons; the title onto the banner or not. */
  setMetaOptions: (patch: { fullSheet?: boolean; titleToBanner?: boolean }) => void;
  /** Double-click on a row (2026-11-14): open that artboard on the stage (a changed template asks first). */
  openArtboard: (id: string) => void;
  /** After undo / redo took the open artboard away (2026-11-16): show this one, else edit its template. */
  showArtboard: (id: string | null, templateId: string | null) => void;
  /** The open artboard's draft (2026-11-14): ✓ Save writes it; ↺ Reset goes back to what is saved. */
  saveArtboard: () => void;
  resetArtboard: () => void;
  /** Unsaved template edits (2026-11-14): back to the saved look (undoable); the leave question's three answers. */
  resetTemplate: () => void;
  leaveSave: () => void;
  /** After a scan: what waits in the sheets' trash for more than 24 hours is deleted (2026-12-01, trashpurge.ts). */
  purgeTrash: () => void;
  /** After a save in the leave flow, once the store shows it: go where the user was going (2026-11-30). */
  leaveGo: () => void;
  /** Auto-save (2026-11-30): the checkbox, and saving the open artboard / edited template now when it changed. */
  setAutoSave: (on: boolean) => void;
  autoSaveEdits: () => void;
  /** A sheet that came with a text and no name gets its name (2027-01-01). */
  nameByTexts: () => void;
  leaveDiscard: () => void;
  leaveCancel: () => void;
  presetOfModel: () => SheetPreset;
  /** Saved templates (2026-11-13): save the look (updates the one being edited), save as new, open to edit, rename, remove. */
  saveTemplate: () => void;
  saveTemplateAsNew: () => void;
  editTemplate: (id: string) => void;
  renameTemplate: (id: string, name: string) => void;
  /** Removing (2026-11-22): at once, with every artboard of them; folders into `_artboard_sheets/.removed versions`; ONE undo step. */
  removeTemplate: (id: string) => void;
  removeTemplates: (ids: readonly string[]) => void;
  /** ✕ Remove (N) in the Saved templates header: the checked templates, else the checked artboards in view (`removalScope`). */
  removeChecked: () => void;
  /** Undo / redo of a "builderArtboards" step: folders, lists, then the stage (`recent` = artboards viewed, newest first). */
  applySheetLists: (side: import("../lib/svgBuilder/removal").ListsDelta, recent: readonly string[]) => Promise<boolean>;
  /** Height of the template pictures (shared 48–800 px zoom); display-only. */
  setTemplateZoom: (px: number) => void;
  /** Height of the Final artboards pictures (the same zoom, 2026-12-15); display-only. */
  setArtboardZoom: (px: number) => void;
  /** Preset JSON (2026-11-13): open the window, the sheet as JSON, apply pasted JSON (true when read), copy, copy for AI, download. */
  openPresetJson: () => void;
  presetJsonText: () => string;
  applyPresetJson: (text: string) => boolean;
  copyPresetJson: (text: string) => void;
  copyPresetForAi: () => void;
  downloadPresetJson: (text: string) => void;
  /** Templates as checkable blueprints, and their final artboards (2026-11-13), RULE 25 gestures. */
  templateGesture: (id: string, intent: import("../lib/reviewselect").SelectIntent) => void;
  templateChecks: RowChecks;
  addArtboard: (templateId: string) => void;
  /** The count beside ＋ Artboard (2026-11-30): how many artboards one click makes, 1–50. */
  setAddCount: (n: number) => void;
  artboardGesture: (id: string, intent: import("../lib/reviewselect").SelectIntent) => void;
  artboardChecks: RowChecks;
  /** Undo / redo of a changed check in one of the two lists (rowchecks.ts). */
  applyRowChecks: (side: unknown) => boolean;
  /** The Final artboards filters (2026-12-08): a patch of the picked values / the search text; clear = everything shown again. Remembered. */
  setArtboardFilter: (patch: Partial<import("../lib/svgBuilder/artboardfilter").ArtboardFilter>) => void;
  clearArtboardFilter: () => void;
  renameArtboard: (id: string, name: string) => void;
  removeArtboards: (ids: readonly string[]) => void;
  closeArtboard: () => void;
  /** Sheet metadata for the given artboards: prepare the exact requests (confirmation), send them, or cancel. */
  generateArtboardsMetadata: (ids: readonly string[]) => void;
  confirmArtboardsMetadata: () => void;
  cancelArtboardsMetadata: () => void;
  /** Export package (2026-11-14): the checked artboards (else the open one) as stock packages under `_artboard_sheets`. */
  exportSelectedArtboards: () => void;
  /** 🗄 Save to DB (2026-12-25): these artboards' SVG + EPS go to the library database, without an export. */
  saveArtboardsToDb: (ids: readonly string[]) => void;
  /** 🗄 Database (2026-12-27): the work that makes finished files again (sheetfollower.ts) asks this builder what it is busy with; the answer ends it. */
  joinFollower: () => () => void;
  /** Rewrites the open artboard's sheet.json from the stage (2026-11-16). */
  syncSheetJson: () => void;
  /** Registers hand-added template / artboard folders (2026-11-16) and reads back files changed outside the app (2026-11-22). */
  registerSheets: (quiet?: boolean) => void;
  /** 🗄 Import templates and artboards to database (2026-12-18, actions/libraryimport.ts): those it does not have, never an icon. */
  importToLibrary: () => void;
  /** Database mode (2026-12-18, actions/librarysource.ts): load the library from the database; let it go again; send list changes to it. */
  loadFromLibrary: () => void;
  /** These icons as the database has them now (2026-12-26); the rest of the library stays as it is. */
  loadLibraryIcons: (ids: readonly string[]) => void;
  /** Sheets that had left with an icon are in the database again (2026-12-28). */
  bringSheets: (ids: readonly string[]) => void;
  leaveLibrary: () => void;
  pushLibraryLists: () => Promise<boolean>;
  /** The app's newer state into its JSON files (2026-11-22): every file ("all") or the given artboards'; never over an outside edit. */
  syncSheetFiles: (scope: "all" | readonly string[]) => void;
  setAutoRegister: (on: boolean) => void;
  /** 📂 Location (2026-11-16): the open artboard's / edited template's folder in Explorer, through the helper. */
  openLocation: () => void;
  /** 📂 on an icon: its SVG file in its folder, in Explorer. */
  openIconLocation: (id: string) => void;
  /** The artboard icon editor (2026-11-15): open it on an icon, close it. */
  openIconEditor: (id: string | null) => void;
  /** An artboard row's metadata editor (2026-11-15): edit its fields, ✓ Accept re-validates; saved into that artboard. */
  editArtboardMetadata: (id: string, patch: Partial<SheetMetadataFields>) => void;
  acceptArtboardMetadata: (id: string) => void;
  /** ✓ Accept metadata (2026-12-01): every valid draft of the checked artboards (else of the checked templates, else the open one). */
  acceptSelectedMetadata: () => void;
  /** Upload file naming (`workName` stays; exported files use `uploadName`). */
  setArtboardUploadName: (id: string, next: string | null) => void;
  renameArtboardsForUpload: (ids: readonly string[]) => void;
}
