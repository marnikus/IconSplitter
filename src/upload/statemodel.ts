// statemodel.ts — the "SVG to upload" tab's state model (RULE 3/24).
// Owns: one plain-data snapshot of everything the panel renders, the actions
// that change it, and a table-driven reducer. Pure data + a pure reducer keeps
// the rules testable without a DOM and keeps the hook itself tiny. Mirrors
// svg/statemodel; the selection lives in the appstore upload slice (session).

import { loadUploadListView } from "./listview";
import { LIST_VIEW_KEYS, useSaveListView } from "../state/listviewstore";
import { applyProcessUpdate, dismissProcess, type ProcessUpdate, type UploadProcessKind, type UploadProgressState } from "./processprogress";
import type { KeySource } from "../lib/keyvault";
import type { SentPreview } from "../lib/upload/sentpreview";
import { useReducer, type Dispatch } from "react";
import { maskKey } from "../lib/svgsecret";
import type { GeminiConfig } from "../lib/upload/gemini";
import type { PreviewBackground } from "../lib/svgbackground";
import { mergeApplied, type AppliedMap, type DecorationValues } from "../lib/upload/decorations";
import type { SettingsOverrides, UploadSettings } from "../lib/upload/settings";
import type { UploadDiscovery } from "./discovery";
import { patchSettingsMap } from "../lib/upload/settingspatch";
import { fillEmptyTexts, restaleChanged, restaleDefaults, updateUploadRow, withStale } from "./staleprojection";
import type { PromptPreset } from "../lib/upload/promptpresets";
import type { OverridesMap, UploadSettingsState } from "./settingsstore";
import type { UploadPrefs } from "./prefsstore";
import {
  IDLE_MODEL_CHECK,
  type ModelCheck, type Toast, type UploadDialog, type UploadListFilter,
  type UploadMetaState, type UploadRow, type UploadSort,
} from "./types";

/** Everything the upload panel shows, in one snapshot. */
export interface UploadModel extends UploadProgressState {
  rootName: string;
  rows: UploadRow[];
  discovery: UploadDiscovery | null;
  busy: string | null;
  toast: Toast | null;
  /** Global defaults — every icon without an override inherits these. */
  defaults: UploadSettings;
  /** Per-icon overrides (pair id → pinned fields); absent = inherited. */
  overrides: OverridesMap;
  /** Decorations a global control applied — values, never row overrides. */
  applied: AppliedMap;
  gemini: GeminiConfig;
  /** The last provider-verified model check (CP-8) — never a silent swap. */
  modelCheck: ModelCheck;
  /** The prompt the one confirmed request carries — editable, saved locally. */
  prompt: string;
  /** Named snapshots of that prompt, newest first (RULE 13 bounds). */
  presets: PromptPreset[];
  /** Which preset the list row acts on (empty = none picked yet). */
  presetPick: string;
  /** Masked key for display; the key itself lives in upload/keystore. */
  keyMask: string;
  keySet: boolean;
  /** Where the key in hand came from: the device, this session, or nowhere. */
  keySource: KeySource;
  /** Bumped by every pick and scan so a preview cannot outlive its folder. */
  rootToken: number;
  thumb: number;
  /** false while the provider card is minimized to its header line. */
  providerOpen: boolean;
  /** Preview-frame background — an app setting, never part of an SVG. */
  bg: PreviewBackground;
  filter: UploadListFilter;
  sort: UploadSort;
  dialog: UploadDialog | null;
  /** Metadata requests in flight (the bulk bar's progress line). */
  runningMeta: number;
  /** Export runs in flight. */
  runningExport: number;
}

/** The fields one run updates on a row (status/stage/record/error/running/stale). */
export type UploadRunUpdate = Partial<Pick<UploadRow,
  "status" | "stage" | "error" | "note" | "record" | "running" | "stale">>;

export type UploadAction =
  | { type: "root"; name: string }
  | { type: "rows"; rows: UploadRow[] }
  | { type: "rows-fn"; fn: (rows: UploadRow[]) => UploadRow[] }
  | { type: "discovery"; discovery: UploadDiscovery | null }
  | { type: "busy"; busy: string | null }
  | { type: "toast"; toast: Toast | null }
  | { type: "defaults"; defaults: UploadSettings }
  | { type: "override"; id: string; patch: SettingsOverrides | null; applied?: DecorationValues | null }
  | { type: "overrides-patch"; overrides: Record<string, SettingsOverrides | null>; applied?: Record<string, DecorationValues | null> }
  | { type: "gemini"; gemini: GeminiConfig }
  | { type: "model-check"; check: ModelCheck }
  | { type: "prompt"; prompt: string }
  | { type: "presets"; presets: PromptPreset[] }
  | { type: "preset-pick"; name: string }
  | { type: "key"; key: string | null; source?: KeySource }
  | { type: "thumb"; px: number }
  | { type: "bg"; bg: PreviewBackground }
  | { type: "provider-open"; open: boolean }
  | { type: "filter"; patch: Partial<UploadListFilter> }
  | { type: "sort"; sort: UploadSort }
  | { type: "dialog"; dialog: UploadDialog | null }
  | { type: "previews"; previews: SentPreview[]; preparing: boolean }
  | { type: "meta"; id: string; meta: UploadMetaState }
  | { type: "metas"; metas: ReadonlyMap<string, UploadMetaState> }
  | { type: "run"; id: string; run: UploadRunUpdate }
  | ({ type: "process" } & ProcessUpdate)
  | { type: "process-dismiss"; kind: UploadProcessKind; runId: string }
  | { type: "running"; kind: "metadata" | "export"; n: number };

/** The previews land on the meta dialog they belong to — never on a new one. */
function previewsOf(m: UploadModel, a: { previews: SentPreview[]; preparing: boolean }): UploadModel {
  if (m.dialog === null || m.dialog.kind !== "meta") return m;
  return { ...m, dialog: { ...m.dialog, previews: a.previews, preparing: a.preparing } };
}

/** What the user typed and has not accepted yet outlives a new reading of the list: on 🗄 Database it is read again by itself whenever finished files arrive (2027-01-01). */
function withEdits(had: readonly UploadRow[], rows: UploadRow[]): UploadRow[] {
  const typed = new Map(had.filter((row) => row.meta.edited).map((row) => [row.source.id, row]));
  return typed.size === 0 ? rows : rows.map((row) => { const was = typed.get(row.source.id); return was?.sourceHash === row.sourceHash ? { ...row, meta: was.meta } : row; });
}

/** Table-driven: one handler per action, so no branch chain can grow (RULE 19). */
const HANDLERS: Record<UploadAction["type"], (m: UploadModel, a: UploadAction) => UploadModel> = {
  root: (m, a) => ({ ...m, rootName: (a as { name: string }).name, rootToken: m.rootToken + 1 }),
  rows: (m, a) => ({ ...m, rows: withEdits(m.rows, (a as { rows: UploadRow[] }).rows), rootToken: m.rootToken + 1 }),
  "rows-fn": (m, a) => ({ ...m, rows: (a as { fn: (r: UploadRow[]) => UploadRow[] }).fn(m.rows) }),
  discovery: (m, a) => ({ ...m, discovery: (a as { discovery: UploadDiscovery | null }).discovery }),
  busy: (m, a) => ({ ...m, busy: (a as { busy: string | null }).busy }),
  toast: (m, a) => ({ ...m, toast: (a as { toast: Toast | null }).toast }),
  defaults: (m, a) => restaleDefaults(m, (a as { defaults: UploadSettings }).defaults),
  override: (m, a) => {
    const act = a as { id: string; patch: SettingsOverrides | null; applied?: DecorationValues | null };
    const applied = act.applied === undefined ? m.applied : mergeApplied(m.applied, { [act.id]: act.applied });
    return restaleChanged({ ...m, overrides: patchSettingsMap(m.overrides, { [act.id]: act.patch }), applied }, new Set([act.id]));
  },
  "overrides-patch": (m, a) => {
    const act = a as {
      overrides: Record<string, SettingsOverrides | null>;
      applied?: Record<string, DecorationValues | null>;
    };
    const overrides = patchSettingsMap(m.overrides, act.overrides);
    const applied = mergeApplied(m.applied, act.applied);
    const changed = new Set([...Object.keys(act.overrides), ...Object.keys(act.applied ?? {})]);
    return restaleChanged({ ...m, overrides, applied }, changed);
  },
  gemini: (m, a) => ({ ...m, gemini: (a as { gemini: GeminiConfig }).gemini }),
  "model-check": (m, a) => ({ ...m, modelCheck: (a as { check: ModelCheck }).check }),
  prompt: (m, a) => ({ ...m, prompt: (a as { prompt: string }).prompt }),
  presets: (m, a) => {
    const presets = (a as { presets: PromptPreset[] }).presets;
    const picked = presets.some((p) => p.name === m.presetPick) ? m.presetPick : "";
    return { ...m, presets, presetPick: picked };
  },
  "preset-pick": (m, a) => ({ ...m, presetPick: (a as { name: string }).name }),
  key: (m, a) => keyModel(m, (a as { key: string | null }).key, (a as { source?: KeySource }).source),
  thumb: (m, a) => ({ ...m, thumb: (a as { px: number }).px }),
  bg: (m, a) => ({ ...m, bg: (a as { bg: PreviewBackground }).bg }),
  "provider-open": (m, a) => ({ ...m, providerOpen: (a as { open: boolean }).open }),
  filter: (m, a) => ({ ...m, filter: { ...m.filter, ...(a as { patch: Partial<UploadListFilter> }).patch } }),
  sort: (m, a) => ({ ...m, sort: (a as { sort: UploadSort }).sort }),
  dialog: (m, a) => ({ ...m, dialog: (a as { dialog: UploadDialog | null }).dialog }),
  previews: (m, a) => previewsOf(m, a as { previews: SentPreview[]; preparing: boolean }),
  meta: (m, a) => {
    const act = a as { id: string; meta: UploadMetaState };
    return updateUploadRow(m, act.id, (row) => ({ ...row, meta: act.meta }));
  },
  metas: (m, a) => fillEmptyTexts(m, (a as { metas: ReadonlyMap<string, UploadMetaState> }).metas),
  run: (m, a) => {
    const act = a as { id: string; run: UploadRunUpdate };
    return updateUploadRow(m, act.id, (row) => withStale({ ...row, ...act.run }, act.run.stale ?? row.stale));
  },
  process: (m, a) => ({ ...m, ...applyProcessUpdate(m, a as ProcessUpdate) }),
  "process-dismiss": (m, a) => {
    const act = a as { kind: UploadProcessKind; runId: string };
    return { ...m, ...dismissProcess(m, act.kind, act.runId) };
  },
  running: (m, a) => {
    const act = a as { kind: "metadata" | "export"; n: number };
    return act.kind === "metadata" ? { ...m, runningMeta: act.n } : { ...m, runningExport: act.n };
  },
};

export function reduceState(model: UploadModel, action: UploadAction): UploadModel {
  return HANDLERS[action.type](model, action);
}

/**
 * The key's display state. `keySource` travels WITH the key: a key that only
 * lives for this session (storage refused the write) or a store that could not
 * be read must never look like the ordinary "secured locally" case — and a
 * failed read must never look like "no key yet", or the user re-pastes a key
 * the app already holds.
 */
function keyModel(model: UploadModel, key: string | null, from?: KeySource): UploadModel {
  const source = from ?? (key === null ? "none" : "device");
  return { ...model, keySet: key !== null, keyMask: key ? maskKey(key) : "not set", keySource: source };
}

export interface Boot {
  settings: UploadSettingsState;
  gemini: GeminiConfig;
  prefs: UploadPrefs;
  prompt: string;
  presets: PromptPreset[];
}

/** The model a fresh tab opens with (persisted values are merged in boot). */
export function initialModel(boot: Boot): UploadModel {
  return {
    rootName: "", rows: [], discovery: null, busy: null, toast: null,
    defaults: boot.settings.defaults, overrides: boot.settings.overrides, applied: boot.settings.applied,
    gemini: boot.gemini, modelCheck: IDLE_MODEL_CHECK, prompt: boot.prompt, presets: boot.presets,
    presetPick: "", keyMask: "not set", keySet: false, keySource: "none", rootToken: 0,
    thumb: boot.prefs.thumbHeight, providerOpen: boot.prefs.providerOpen, bg: boot.prefs.previewBg,
    ...loadUploadListView(), dialog: null,
    runningMeta: 0, runningExport: 0, progress: null, processes: { metadata: null, export: null, download: null, database: null },
  };
}

/** One hook, one line of state: the panel never holds a second copy. */
export function useUploadModel(boot: Boot): [UploadModel, Dispatch<UploadAction>] {
  const state = useReducer(reduceState, boot, initialModel);
  const [m] = state;
  useSaveListView(LIST_VIEW_KEYS.upload, { filter: m.filter, sort: m.sort });
  return state;
}
