// statemodel.ts — the Generate SVG tab's state model (RULE 3/24).
// Owns: one plain-data snapshot of everything the panel renders, the actions
// that change it, and a table-driven reducer. Pure data + a pure reducer keeps
// the rules testable without a DOM and keeps the hook itself tiny.

import type { KeySource } from "../lib/keyvault";
import { useReducer, type Dispatch } from "react";
import { seedConnections, type Connection, type ConnectionsStore } from "../lib/svgconnections";
import type { SvgConfig } from "../lib/svgconfig";
import {
  DEFAULT_PARAMS,
  capsFor,
  type CatalogModel,
  type ModelCaps,
  type SamplingParams,
} from "../lib/modelcaps";
import { naturalDir, type SvgDir, type SvgListFilter, type SvgSort } from "../lib/svglist";
import type { PreviewBackground } from "../lib/svgbackground";
import { findPreset, type PromptPreset } from "../lib/promptpresets";
import type { Discovery } from "./sources";
import type { QueueItem } from "./runqueue";
import type { Dialog, ImageReview, RunProgress, SvgRow } from "./types";
import { loadImageJournal, type ImageRequestEvidence } from "./imgjournal";
import { sortedIds } from "./rowmodel";
import { NO_CHAIN, type Chain } from "./runtotals";
import { loadSvgListView } from "./listview";
import { LIST_VIEW_KEYS, useSaveListView } from "../state/listviewstore";

export interface Toast {
  msg: string;
  err?: boolean;
}

/** Everything the Generate SVG panel shows, in one snapshot. */
export interface SvgModel {
  rootName: string;
  rows: SvgRow[];
  discovery: Discovery | null;
  busy: string | null;
  toast: Toast | null;
  config: SvgConfig;
  /** The saved provider setups (quick-switch); the active one owns config's base+model. */
  connections: Connection[];
  activeConn: string;
  /** Sampling values for the selected model — never a value it refuses. */
  params: SamplingParams;
  /** What the selected model accepts (lib/modelcaps), for the controls and the payload. */
  caps: ModelCaps;
  /** Requesty's model list when it has been read; null = family rules only. */
  catalog: CatalogModel[] | null;
  /** Warning shown until dismissed: what a model change had to reset. */
  paramNote: string | null;
  prompt: string;
  /** Named snapshots of the generation prompt, newest first (RULE 13 bounds). */
  presets: PromptPreset[];
  /** Which preset the list row acts on (empty = none picked yet). */
  presetPick: string;
  /** Masked key for display; the key itself lives in svg/keystore. */
  keyMask: string;
  keySet: boolean;
  /** Where the key in hand came from: the device, this session, or nowhere. */
  keySource: KeySource;
  /** Bumped by every pick and scan. */
  rootToken: number;
  /** Bumped by a pick only: a preview cannot outlive its folder, and a scan re-reads only changed files (svgstamps.ts, 2026-12-25). */
  folderToken: number;
  thumb: number;
  /** false while the provider card is minimized to its header line. */
  providerOpen: boolean;
  /** Preview-frame background — an app setting, never part of an SVG. */
  bg: PreviewBackground;
  /** Preview-only stroke width for the row thumbnails; null = each file's own. */
  stroke: number | null;
  filter: SvgListFilter;
  sort: SvgSort;
  /** The one direction control; a new order resets it to that order's own direction. */
  sortDir: SvgDir;
  /**
   * The pinned list order (2026-10-08): refreshed by a scan, a sort change and
   * `repin` (a tab re-activation) — never by a run event, so a landing result
   * cannot move a row while the user looks at the list.
   */
  order: string[];
  dialog: Dialog | null;
  progress: RunProgress | null;
  /** Done/failed of the runs before `progress` in the same queue chain (2026-10-08). */
  chain: Chain;
  running: boolean;
  /** Batches waiting for their turn (I-53); the ref is the authority. */
  queue: QueueItem[];
  /** Currently generating source id, for persistent progress header. */
  currentId: string | null;
  /** Sources whose AI image is being regenerated (2026-10-19 RC3); one writer: the run in svg/imgactions. */
  imgRunning: string[];
  /** The generated composite awaits an explicit Apply or Discard. */
  imgReview: ImageReview | null;
  /** Metadata-only sent requests with no saved result after a restart. */
  imgJournal: ImageRequestEvidence[];
  imgJournalWarning: boolean;
}

export type SvgAction =
  | { type: "root"; name: string }
  | { type: "rows"; rows: SvgRow[] }
  | { type: "rows-fn"; fn: (rows: SvgRow[]) => SvgRow[] }
  | { type: "discovery"; discovery: Discovery | null }
  | { type: "busy"; busy: string | null }
  | { type: "toast"; toast: Toast | null }
  | { type: "config"; config: SvgConfig }
  | { type: "connections"; list: Connection[]; activeId: string }
  | { type: "params"; params: SamplingParams }
  | { type: "caps"; caps: ModelCaps }
  | { type: "catalog"; catalog: CatalogModel[] | null }
  | { type: "param-note"; note: string | null }
  | { type: "prompt"; prompt: string }
  | { type: "presets"; presets: PromptPreset[] }
  | { type: "preset-pick"; name: string }
  | { type: "key"; key: string | null; source?: KeySource }
  | { type: "root-token" }
  | { type: "thumb"; px: number }
  | { type: "provider-open"; open: boolean }
  | { type: "bg"; bg: PreviewBackground }
  | { type: "stroke"; px: number | null }
  | { type: "filter"; patch: Partial<SvgListFilter> }
  | { type: "sort"; sort: SvgSort }
  | { type: "sort-dir"; dir: SvgDir }
  | { type: "repin" }
  | { type: "dialog"; dialog: Dialog | null }
  | { type: "progress"; progress: RunProgress | null }
  | { type: "chain"; chain: Chain }
  | { type: "progress-fn"; fn: (p: RunProgress | null) => RunProgress | null }
  | { type: "running"; running: boolean }
  | { type: "queue"; queue: QueueItem[] }
  | { type: "current"; id: string | null }
  | { type: "img-running"; ids: string[]; on: boolean }
  | { type: "img-review"; review: ImageReview | null }
  | { type: "img-journal"; entries: ImageRequestEvidence[] }
  | { type: "img-journal-warning"; warning: boolean };

/** The active connection always mirrors the live config's base+model, so a hand
 *  edit of the MODEL field is kept by the dropdown too (one truth, two views). */
function syncConn(m: SvgModel): SvgModel {
  const active = m.connections.find((c) => c.id === m.activeConn);
  if (!active || (active.baseUrl === m.config.baseUrl && active.model === m.config.model)) return m;
  return { ...m, connections: m.connections.map((c) => (c.id === m.activeConn ? { ...c, baseUrl: m.config.baseUrl, model: m.config.model } : c)) };
}

/** Table-driven: one handler per action, so no branch chain can grow (RULE 19). */
const HANDLERS: Record<SvgAction["type"], (m: SvgModel, a: SvgAction) => SvgModel> = {
  root: (m, a) => ({ ...m, rootName: (a as { name: string }).name, rootToken: m.rootToken + 1, folderToken: m.folderToken + 1 }),
  rows: (m, a) => repinned({ ...m, rows: (a as { rows: SvgRow[] }).rows }),
  "rows-fn": (m, a) => ({ ...m, rows: (a as { fn: (r: SvgRow[]) => SvgRow[] }).fn(m.rows) }),
  discovery: (m, a) => ({ ...m, discovery: (a as { discovery: Discovery | null }).discovery }),
  busy: (m, a) => ({ ...m, busy: (a as { busy: string | null }).busy }),
  toast: (m, a) => ({ ...m, toast: (a as { toast: Toast | null }).toast }),
  config: (m, a) => syncConn({ ...m, config: (a as { config: SvgConfig }).config }),
  // The ONE writer of the connection list: switching/adding/removing land here,
  // and the live config's base+model follow the now-active connection — so the
  // dropdown and the runner can never drift apart (useModelSync resolves caps).
  connections: (m, a) => {
    const { list, activeId } = a as { list: Connection[]; activeId: string };
    const active = list.find((c) => c.id === activeId) ?? list[0];
    return syncConn({ ...m, connections: list, activeConn: active?.id ?? "", config: active ? { ...m.config, baseUrl: active.baseUrl, model: active.model } : m.config });
  },
  params: (m, a) => ({ ...m, params: (a as { params: SamplingParams }).params }),
  caps: (m, a) => ({ ...m, caps: (a as { caps: ModelCaps }).caps }),
  catalog: (m, a) => ({ ...m, catalog: (a as { catalog: CatalogModel[] | null }).catalog }),
  "param-note": (m, a) => ({ ...m, paramNote: (a as { note: string | null }).note }),
  prompt: (m, a) => ({ ...m, prompt: (a as { prompt: string }).prompt }),
  presets: (m, a) => presetsModel(m, (a as { presets: PromptPreset[] }).presets),
  "preset-pick": (m, a) => ({ ...m, presetPick: (a as { name: string }).name }),
  key: (m, a) => keyModel(m, (a as { key: string | null }).key, (a as { source?: KeySource }).source),
  "root-token": (m) => ({ ...m, rootToken: m.rootToken + 1 }),
  thumb: (m, a) => ({ ...m, thumb: (a as { px: number }).px }),
  "provider-open": (m, a) => ({ ...m, providerOpen: (a as { open: boolean }).open }),
  bg: (m, a) => ({ ...m, bg: (a as { bg: PreviewBackground }).bg }),
  stroke: (m, a) => ({ ...m, stroke: (a as { px: number | null }).px }),
  filter: (m, a) => ({ ...m, filter: { ...m.filter, ...(a as { patch: Partial<SvgListFilter> }).patch } }),
  sort: (m, a) => {
    const sort = (a as { sort: SvgSort }).sort;
    return repinned({ ...m, sort, sortDir: naturalDir(sort) });
  },
  "sort-dir": (m, a) => repinned({ ...m, sortDir: (a as { dir: SvgDir }).dir }),
  repin: (m) => repinned(m),
  dialog: (m, a) => ({ ...m, dialog: (a as { dialog: Dialog | null }).dialog }),
  progress: (m, a) => ({ ...m, progress: (a as { progress: RunProgress | null }).progress }),
  chain: (m, a) => ({ ...m, chain: (a as { chain: Chain }).chain }),
  "progress-fn": (m, a) => ({ ...m, progress: (a as { fn: (p: RunProgress | null) => RunProgress | null }).fn(m.progress) }),
  running: (m, a) => ({ ...m, running: (a as { running: boolean }).running }),
  queue: (m, a) => ({ ...m, queue: (a as { queue: QueueItem[] }).queue }),
  current: (m, a) => ({ ...m, currentId: (a as { id: string | null }).id }),
  "img-running": (m, a) => ({ ...m, imgRunning: inFlight(m.imgRunning, a as { ids: string[]; on: boolean }) }),
  "img-review": (m, a) => ({ ...m, imgReview: (a as { review: ImageReview | null }).review }),
  "img-journal": (m, a) => ({ ...m, imgJournal: (a as { entries: ImageRequestEvidence[] }).entries }),
  "img-journal-warning": (m, a) => ({ ...m, imgJournalWarning: (a as { warning: boolean }).warning }),
};

/** Marks ids in flight (on) or landed (off); concurrent writers never clobber each other. */
function inFlight(now: string[], a: { ids: string[]; on: boolean }): string[] {
  return a.on ? [...now, ...a.ids.filter((id) => !now.includes(id))] : now.filter((id) => !a.ids.includes(id));
}

export function reduceState(model: SvgModel, action: SvgAction): SvgModel {
  return HANDLERS[action.type](model, action);
}

/** The pin is the sort's order over every row at this moment. */
function repinned(m: SvgModel): SvgModel {
  return { ...m, order: sortedIds(m.rows, m.sort, m.sortDir) };
}

/**
 * The key's display state. `keySource` travels WITH the key: a key that came
 * from the session (storage refused the write) or a store that could not be
 * read must never look like the ordinary "secured locally" case, and a failed
 * read must never look like "no key yet".
 */
function keyModel(model: SvgModel, key: string | null, source?: KeySource): SvgModel {
  const from = source ?? (key === null ? "none" : "device");
  return { ...model, keySet: key !== null, keyMask: key ? mask(key) : "not set", keySource: from };
}

/** Masks the middle of a key; the key itself never enters the model. */
function mask(key: string): string {
  if (key.length <= 12) return "•".repeat(key.length);
  return `${key.slice(0, 8)}${"•".repeat(10)}${key.slice(-4)}`;
}

/** The persisted view values a fresh tab opens with (RULE 13: already parsed). */
export interface ViewPrefs {
  thumb: number;
  providerOpen: boolean;
  bg: PreviewBackground;
  stroke: number | null;
}

/** The model a fresh tab opens with (persisted values are merged in boot). */
/** A list change keeps the pick only while that preset still exists. */
function presetsModel(m: SvgModel, presets: PromptPreset[]): SvgModel {
  const picked = findPreset(presets, m.presetPick) === null ? "" : m.presetPick;
  return { ...m, presets, presetPick: picked };
}

export function initialModel(config: SvgConfig, prompt: string, prefs: ViewPrefs, extras: { presets?: PromptPreset[]; conns?: ConnectionsStore } = {}): SvgModel {
  const journal = loadImageJournal();
  const stored = extras.conns ?? { list: seedConnections(config), activeId: "" };
  const active = stored.list.find((c) => c.id === stored.activeId) ?? stored.list[0];
  const live = { ...config, baseUrl: active.baseUrl, model: active.model };
  return {
    rootName: "", rows: [], discovery: null, busy: null, toast: null,
    config: live, connections: stored.list, activeConn: active.id,
    params: { ...DEFAULT_PARAMS }, caps: capsFor(live.model), catalog: null, paramNote: null,
    prompt, presets: extras.presets ?? [], presetPick: "", keyMask: "not set", keySet: false, keySource: "none", rootToken: 0, folderToken: 0,
    thumb: prefs.thumb, providerOpen: prefs.providerOpen, bg: prefs.bg, stroke: prefs.stroke,
    ...loadSvgListView(), order: [], dialog: null, progress: null, chain: NO_CHAIN, running: false, queue: [], currentId: null, imgRunning: [],
    imgReview: null, imgJournal: journal.entries, imgJournalWarning: journal.warning,
  };
}

/** One hook, one line of state: the panel never holds a second copy. */
export function useSvgModel(config: SvgConfig, prompt: string, prefs: ViewPrefs, extras: { presets?: PromptPreset[]; conns?: ConnectionsStore }): [SvgModel, Dispatch<SvgAction>] {
  const state = useReducer(reduceState, config, (c) => initialModel(c, prompt, prefs, extras));
  const [m] = state;
  useSaveListView(LIST_VIEW_KEYS.svg, { filter: m.filter, sort: m.sort, sortDir: m.sortDir });
  return state;
}
