// model.ts — the builder workspace's one React state shape. Pure reducer and
// validated initial state; storage, provider calls and disk IO stay in siblings.
import { loadAutoRegister } from "./autoregisterstore";
import type { GeminiConfig } from "../lib/upload/gemini";
import { loadGeminiConfig } from "../upload/configstore";
import { getAppState } from "../state/appstore";
import type { KeyRead, KeySource } from "../lib/keyvault";
import { maskKey } from "../lib/svgsecret";
import { DEFAULT_SEED, DEFAULT_SELECTION_RECIPE } from "../lib/svgBuilder/selection";
import type {
  BuilderListView, BuilderUndoPatch, SelectionRecipe, SheetConfig, SheetMetadata,
} from "../lib/svgBuilder/types";
import type { DirHandleLike } from "../lib/fs";
import type { PromptPreset } from "../lib/promptpresets";
import type { BuilderDiscovery } from "./discovery";
import { loadSheetConfig } from "./configstore";
import { loadBuilderListView } from "./listview";
import type { ArtboardFilter } from "../lib/svgBuilder/artboardfilter";
import { loadArtboardFilter } from "./artboardfilterstore";
import { loadBuilderPrefs, type BuilderPrefs } from "./prefsstore";
import { builderPresets, loadBuilderPrompt } from "./promptstore";
import { loadTemplates } from "./templatestore";
import type { IconMapState } from "./iconmapstore";
import { loadArtboards } from "./artboardstore";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { RowSelection } from "../lib/reviewselect";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import { libraryMode } from "../state/librarymode";
import { setSheetWorld } from "./sheetworld";

export type BuilderDialog = "none" | "metadata" | "brief" | "preset" | "artboards-metadata" | "leave-template" | "export-formats"
  /** Not shown (2026-11-30): "leave-auto" = Auto-save saves, then leaves; "leave-go" = saved, go on once the store shows it. */
  | "leave-auto" | "leave-go";

/** Where the user was going when a changed template asked Save / Discard (2026-11-14). */
export interface LeaveTarget { kind: "template" | "artboard" | "add-artboard"; id: string }

/** One artboard's exact metadata request: the 768 px JPEG that will be sent. */
export interface ArtboardMetaRequest { id: string; name: string; preview: string }

/** The checked artboards' requests awaiting confirmation (and their progress once sent). */
/** `ids`: the artboards asked for (2026-11-23) — the requests are drawn again when the image choice changes. */
export interface ArtboardMetaPlan { ids: string[]; requests: ArtboardMetaRequest[]; skipped: string[]; done: number; running: boolean }

export interface BuilderKeyInfo {
  value: string | null;
  source: KeySource;
  mask: string;
  title: string;
  note: string;
  keySet: boolean;
}

/** A running (or just finished) Icons indexing pass. */
export interface IndexingState {
  phase: "models" | "icons";
  done: number;
  total: number;
  failed: number;
  model: { file: string; loaded: number; total: number } | null;
}

export interface BuilderModelCheck { state: "idle" | "checking" | "found" | "missing" | "failed"; detail: string }

export interface BuilderModel {
  supported: boolean;
  /** Register hand-added template / artboard folders after each scan (2026-11-16). */
  autoRegister: boolean;
  root: DirHandleLike | null;
  discovery: BuilderDiscovery | null;
  busy: string | null;
  status: string;
  statusSeq?: number;
  error: boolean;
  config: SheetConfig;
  recipe: SelectionRecipe;
  seed: number;
  lockedIds: readonly string[];
  /** Removed with the artboard ×; kept out of reshuffles until restored (working state, like locks). */
  excludedIds: readonly string[];
  /** Cells marked with ⊞ to combine into one big icon (2026-11-23): grid positions, at most four; not undone. */
  mergeMarks: readonly number[];
  listView: BuilderListView;
  prefs: BuilderPrefs;
  prompt: string;
  presets: readonly PromptPreset[];
  presetPick: string;
  gemini: GeminiConfig;
  key: BuilderKeyInfo;
  modelCheck: BuilderModelCheck;
  metadata: SheetMetadata | null;
  draft: SheetMetadata | null;
  /** The answer's Title-Artboard while its draft waits for Accept (2026-11-14). */
  draftTitle: string;
  preview: string | null;
  dialog: BuilderDialog;
  svgTexts: Readonly<Record<string, string>>;
  indexing: IndexingState | null;
  /** Saved sheet templates (templatestore.ts) and the one opened for editing, if any. */
  templates: readonly SheetTemplate[];
  editingTemplateId: string | null;
  /** icon-map.json in the scanned root: its path and how many named icons it maps. */
  iconMap: IconMapState | null;
  /** Final artboards (artboardstore.ts), the one on the stage, and the two RULE 25 selections. */
  artboards: readonly FinalArtboard[];
  editingArtboardId: string | null;
  templateSel: RowSelection;
  artboardSel: RowSelection;
  /** The Final artboards filters (2026-12-08, lib/svgBuilder/artboardfilter.ts): what the list shows of the selected templates. */
  artboardFilter: ArtboardFilter;
  artboardMeta: ArtboardMetaPlan | null;
  leaveTo: LeaveTarget | null;
  /** The icon open in the artboard icon editor (2026-11-15), or null. */
  editingIconId: string | null;
  /** True until the remembered folder is restored (or there is none, 2026-11-15): pictures wait instead of composing twice. */
  booting: boolean;
  /** Database mode (2026-12-18, librarysource.ts): the icons are read from the helper's database through this — null on Folders. */
  libraryRepo: import("./librarysource").LibraryRepository | null;
}

export interface BuilderAction { type: "patch"; patch: Partial<BuilderModel> }

export function initialBuilderModel(): BuilderModel {
  const lists = startLists();
  return {
    supported: hasFolderPicker(), autoRegister: loadAutoRegister(), root: null, discovery: null, busy: null,
    status: libraryMode() === "database" ? "Reading the library database…" : "Open a folder to build from approved SVGs", statusSeq: 0, error: false,
    config: loadSheetConfig(), recipe: DEFAULT_SELECTION_RECIPE, seed: DEFAULT_SEED,
    lockedIds: getAppState().builder.lockedIds ?? [], excludedIds: getAppState().builder.excludedIds ?? [], mergeMarks: [], listView: loadBuilderListView(), prefs: loadBuilderPrefs(),
    prompt: loadBuilderPrompt(), presets: builderPresets.load(), presetPick: "",
    gemini: loadGeminiConfig(), key: emptyKeyInfo(),
    modelCheck: { state: "idle", detail: "" }, metadata: null, draft: null, draftTitle: "",
    preview: null, dialog: "none", svgTexts: {}, indexing: null,
    ...lists, editingTemplateId: null, iconMap: null,
    editingArtboardId: null, templateSel: EMPTY_SEL, artboardSel: EMPTY_SEL, artboardFilter: loadArtboardFilter(), artboardMeta: null, leaveTo: null, editingIconId: null, booting: hasFolderPicker(), libraryRepo: null,
    ...reopened(lists),
  };
}

/**
 * What was open on the stage before a reload (2026-11-14): the artboard (its
 * template and row selected, its metadata back) or the template being edited.
 * Ids that no longer exist are ignored.
 */
export function reopened(lists: Pick<BuilderModel, "templates" | "artboards">): Partial<BuilderModel> {
  const { editingArtboardId, editingTemplateId } = getAppState().builder;
  const artboard = lists.artboards.find((a) => a.id === editingArtboardId);
  if (artboard !== undefined) {
    return { editingArtboardId: artboard.id, metadata: artboard.metadata,
      templateSel: { ...EMPTY_SEL, active: artboard.templateId, anchor: artboard.templateId },
      artboardSel: { ...EMPTY_SEL, active: artboard.id, anchor: artboard.id } };
  }
  const template = lists.templates.find((t) => t.id === editingTemplateId);
  return template === undefined ? {} : { editingTemplateId: template.id, templateSel: { ...EMPTY_SEL, active: template.id, anchor: template.id } };
}

const EMPTY_SEL: RowSelection = { checked: [], active: null, anchor: null };

/** 📁 Folders: the kept lists. 🗄 Database: none until the database has answered (actions/librarysource.ts, 2026-12-26). */
function startLists(): Pick<BuilderModel, "templates" | "artboards"> {
  const mode = libraryMode();
  setSheetWorld(mode);
  return mode === "database" ? { templates: [], artboards: [] } : savedLists();
}

/** The lists of 📁 Folders: templates, then their artboards (an artboard of a removed template is dropped). */
export function savedLists(): Pick<BuilderModel, "templates" | "artboards"> {
  const templates = loadTemplates();
  return { templates, artboards: loadArtboards(new Set(templates.map((t) => t.id))) };
}

export function builderReducer(state: BuilderModel, action: BuilderAction): BuilderModel {
  if (action.type !== "patch") return state;
  const next = { ...state, ...action.patch };
  // a scan arrives with its texts emptied: the ones whose files did not change are kept (2026-12-01, scan speed)
  if (action.patch.discovery != null && action.patch.svgTexts !== undefined) next.svgTexts = keptTexts(state, action.patch.discovery.assets);
  return next;
}

/** The loaded SVG texts of icons whose fingerprint (size:time) the new scan found unchanged. */
function keptTexts(before: BuilderModel, assets: readonly { id: string; fingerprint: string }[]): Record<string, string> {
  const old = new Map((before.discovery?.assets ?? []).map((a) => [a.id, a.fingerprint]));
  const out: Record<string, string> = {};
  for (const a of assets) {
    const text = before.svgTexts[a.id];
    if (text !== undefined && text !== "" && old.get(a.id) === a.fingerprint) out[a.id] = text;
  }
  return out;
}

export function emptyKeyInfo(): BuilderKeyInfo {
  return { value: null, source: "none", mask: "not set", title: "No Gemini API key yet",
    note: "stored in IndexedDB · masked in the UI · excluded from exports", keySet: false };
}

export function keyInfoOf(read: KeyRead): BuilderKeyInfo {
  const keySet = read.key !== null;
  const source = read.source;
  return {
    value: read.key, source, keySet, mask: keySet ? maskKey(read.key ?? "") : "not set",
    title: titleOf(source, keySet),
    note: noteOf(source, keySet),
  };
}

export function configUndoPatchOf(m: BuilderModel): BuilderUndoPatch {
  return { config: m.config, seed: m.seed, lockedIds: [...m.lockedIds], recipe: m.recipe };
}

export function patchOfConfigUndo(patch: BuilderUndoPatch): Partial<BuilderModel> {
  return { config: patch.config, seed: patch.seed, lockedIds: [...patch.lockedIds], recipe: patch.recipe };
}

function titleOf(source: KeySource, keySet: boolean): string {
  if (!keySet) return source === "unreadable" ? "Storage could not be read" : "No Gemini API key yet";
  if (source === "session") return "Gemini key kept for this session only";
  return "Gemini API key secured locally";
}

function noteOf(source: KeySource, keySet: boolean): string {
  if (source === "unreadable") return "this device's storage is unreadable here (private mode?)";
  if (source === "session") return "browser storage refused it — paste again after a reload";
  if (!keySet) return "paste a key in the editor; it never leaves this device";
  return "stored in IndexedDB · masked in the UI · redacted from logs · excluded from exports";
}

function hasFolderPicker(): boolean {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}
