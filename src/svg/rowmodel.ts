// rowmodel.ts — the Generate SVG list model (prompt §2).
// Owns: turning a source + its pair file into one row, the newest-valid and
// approved lookups, filter+sort through lib/svglist, the header checkbox state,
// and dropping checked ids a rescan removed. Pure except for the store write.

import { isStateSort } from "../lib/statesort";
import { chosenVersion, newestValid, preferredVersion, SVG_EXT } from "../lib/svgfile";
import type { SvgVersion } from "../lib/svgmodel";
import type { PairMeta } from "../lib/pairmeta";
import {
  ALL_SVG_FILTER, applySvgFilters, pinOrder, sortSvgRows,
  type SvgDir, type SvgListFilter, type SvgListRow, type SvgSort,
} from "../lib/svglist";
import { getAppState, patchSvg } from "../state/appstore";
import { listTargetsKnown, rememberListTargets } from "../state/listtargets";
import { checkState, pruneRowSelection, sameRowSelection } from "../lib/reviewselect";
import { keepsFolder } from "../lib/folderlabel";
import type { SvgSource } from "./sources";
import { STYLE_ID_SEP } from "../lib/svgstyles";
import type { SvgRow } from "./types";
import { queuedIds, type QueueItem } from "./runqueue";
import { inFolders } from "../lib/foldermembers";

/** The newest valid version: what the row previews AND what Copy reads. */
export interface SvgTarget {
  version: number;
  svgPath: string;
}

export function toRow(source: SvgSource, meta: PairMeta | null, corrupt: boolean): SvgRow {
  const versions = meta?.versions ?? [];
  const failed = versions.some((v) => v.status !== "generated");
  const row = withMeta({
    source, meta, corrupt, running: false, status: "not-generated", error: null, queued: false,
    newest: null, preferred: null, review: "pending",
  }, meta);
  return {
    ...row,
    status: row.newest ? "generated" : failed ? "failed" : "not-generated",
    error: versions.filter((v) => v.error).at(-1)?.error ?? null,
  };
}

/**
 * The same row with a new pair file: everything derived from the history is
 * re-read (newest, the chosen version, the approval), the live state the caller
 * owns (running, generation status, error) is kept. One place, so a write can
 * never leave the row's fields describing two different files.
 */
export function withMeta(row: SvgRow, meta: PairMeta | null): SvgRow {
  const versions = meta?.versions ?? [];
  return {
    ...row, meta,
    newest: newestValid(versions),
    preferred: preferredVersion(versions, meta?.preferred ?? null),
    review: meta?.review ?? "pending",
  };
}

/**
 * The version the row SHOWS: the user's choice when it is usable, else the
 * newest valid one (I-54). The preview, Copy, Code, the decision buttons, the
 * hotkeys and the list's fields all ask this one question, so they can never
 * disagree — and the history behind it stays complete and re-choosable.
 */
export function shownVersion(row: SvgRow): SvgVersion | null {
  return chosenVersion(row.meta?.versions ?? [], row.meta?.preferred ?? null);
}

/**
 * The ONE version the row previews, copies and shows code for. Both halves
 * read it, so the preview can never show a different version than Copy hands
 * to the clipboard.
 */
export function previewTargetOf(row: SvgRow): SvgTarget | null {
  const version = shownVersion(row);
  if (version === null || version.svgPath === "") return null;
  return { version: version.version, svgPath: version.svgPath };
}

/**
 * The file a row is about: the shown version's saved SVG, or — before anything
 * was generated — the path the next one will be written to. `svg-target-{id}`
 * displays it and "Location" copies its folder, so the two can never disagree
 * (I-56): one helper, both readers.
 */
export function targetPathOf(row: SvgRow): string {
  const path = previewTargetOf(row)?.svgPath;
  return path && path !== "" ? path : joinPath(row.source.dirPath, `${row.source.stem}${SVG_EXT}`);
}

/** Joins a root-relative folder and a file name; used only for display paths. */
function joinPath(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`;
}

const listRowCache = new WeakMap<SvgRow, SvgListRow>();

export function toListRow(row: SvgRow): SvgListRow {
  const cached = listRowCache.get(row);
  if (cached !== undefined) return cached;
  const v = shownVersion(row);
  const sep = row.source.id.indexOf(STYLE_ID_SEP);
  const styleName = sep === -1 ? "base" : row.source.id.slice(sep + STYLE_ID_SEP.length);
  const hasAi = row.source.relPath !== "" || (row.meta?.imageVersions?.length ?? 0) > 0;
  const hasSvg = row.newest !== null;
  const built: SvgListRow = {
    id: row.source.id, name: row.source.name, relPath: row.source.relPath,
    generation: row.status, review: row.review, ...versionFields(v),
    svgCreatedAt: svgCreatedAtOf(v), aiCreatedAt: aiCreatedAtOf(row),
    style: sep === -1 ? "none" : hasSvg ? "svg" : "ai",
    styleName,
    hasAi,
    hasSvg,
  };
  listRowCache.set(row, built);
  return built;
}

/**
 * When the shown SVG was created: the file's OWN time when it was found on disk,
 * else when the run that wrote it finished, else when it was requested. This is
 * what "SVG created" sorts by, so a version registered today from an artwork made
 * last year sorts as last year's work, not as new.
 */
export function svgCreatedAtOf(v: SvgVersion | null): number | null {
  if (v === null) return null;
  return firstTime([v.fileTime ?? null, v.completedAt, v.requestedAt]);
}

/**
 * When the shown AI source was created: an accepted image version's own time, or
 * the original AI file's modification time from the scan fingerprint
 * (`size:mtime`). A row whose source time cannot be known sorts last instead of
 * claiming to be the newest.
 */
export function aiCreatedAtOf(row: SvgRow): number | null {
  const preferred = row.meta?.imagePreferred ?? null;
  const chosen = (row.meta?.imageVersions ?? []).find((v) => v.version === preferred && v.status === "done");
  return firstTime([chosen?.updatedAt ?? null]) ?? fingerprintTime(row.source.fingerprint);
}

/** The first parseable timestamp, or null when none of them is a real date. */
function firstTime(values: readonly (string | null)[]): number | null {
  for (const value of values) {
    const time = value === null ? NaN : Date.parse(value);
    if (Number.isFinite(time)) return time;
  }
  return null;
}

/** A scan fingerprint is `size:mtime` in epoch ms ("missing" carries no time). */
function fingerprintTime(fingerprint: string): number | null {
  const at = fingerprint.lastIndexOf(":");
  if (at < 0) return null;
  const time = Number(fingerprint.slice(at + 1));
  return Number.isFinite(time) && time > 0 ? time : null;
}

/** The newest version's list fields; nothing generated means nothing to show. */
function versionFields(v: SvgVersion | null): Pick<SvgListRow, "generatedAt" | "cost" | "costEstimated" | "tokens" | "version"> {
  if (v === null) return { generatedAt: null, cost: null, costEstimated: false, tokens: null, version: 0 };
  return {
    generatedAt: Date.parse(v.completedAt ?? v.requestedAt),
    cost: v.cost.actual ?? v.cost.estimated,
    costEstimated: v.cost.actual === null && v.cost.estimated !== null,
    tokens: v.usage.total, version: v.version,
  };
}

export interface SvgListView {
  order?: readonly string[];
  checked?: readonly string[];
  /** The one direction control; absent = the chosen order's own direction. */
  dir?: SvgDir;
  /** relPath → added folder (lib/foldermembers); absent = not known (the Folder filter keeps everything). */
  folderOf?: ReadonlyMap<string, number>;
}

/** The Folder filter: on 🗄 Database by each icon's label, on 📁 Folders by the added folder that holds it. */
function inChosenFolders(kept: SvgListRow[], byId: ReadonlyMap<string, SvgRow>, filter: SvgListFilter, view: SvgListView): SvgListRow[] {
  const [first] = byId.values();
  if (first?.source.database !== true) return kept.filter((l) => inFolders(l.relPath, filter.folders, view.folderOf));
  const keeps = keepsFolder(filter.fromFolder, [...byId.values()].map((r) => r.source.folder));
  return kept.filter((l) => keeps(byId.get(l.id)?.source.folder));
}

/** Filter/sort copies; ordinary sorts respect the pin, state groups follow live flags. */
export function visibleRows(rows: SvgRow[], filter: SvgListFilter, sort: SvgSort, view: SvgListView = {}): SvgRow[] {
  const byId = new Map(rows.map((r) => [r.source.id, r]));
  const kept = inChosenFolders(applySvgFilters([...byId.values()].map(toListRow), filter), byId, filter, view);
  const sorted = sortSvgRows(kept, sort, view.checked, view.dir).map((l) => l.id);
  const ordered = isStateSort(sort) ? sorted : pinOrder(view.order ?? [], sorted);
  return ordered.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

/** The rows with their "next attempt" flag: whoever waits in some batch, and is not the one in flight. */
export function withQueued(rows: SvgRow[], queue: readonly QueueItem[]): SvgRow[] {
  const waiting = queuedIds(queue);
  let changed = false;
  const next = rows.map((r) => {
    const want = waiting.has(r.source.id);
    if (r.queued === want) return r;
    changed = true;
    return { ...r, queued: want };
  });
  return changed ? next : rows;
}

/** Every row's id in the sort's order — what the pin is refreshed from. */
export function sortedIds(rows: SvgRow[], sort: SvgSort, dir?: SvgDir): string[] {
  return visibleRows(rows, ALL_SVG_FILTER, sort, { dir }).map((r) => r.source.id);
}

/** Selected ids that already have a valid SVG, preserving checkbox pick order. */
export function idsWithGeneratedSvg(rows: SvgRow[], ids: string[]): string[] {
  const generated = new Set(rows.filter((row) => row.newest !== null).map((row) => row.source.id));
  return ids.filter((id) => generated.has(id));
}

/** Header checkbox state for the visible rows (indeterminate = some). */
export function headerState(visible: SvgRow[], checked: string[]): "none" | "some" | "all" {
  return checkState(visible.map((r) => r.source.id), checked);
}

/**
 * A restored check must never point at a source the rescan removed. A scan that
 * found nothing (2026-11-08) removes nothing: the remembered selection belongs
 * to the user, and a folder that could not be read yet is not evidence.
 */
export function pruneChecked(rows: SvgRow[]): void {
  const known = new Set(rows.map((r) => r.source.id));
  const firstScan = !listTargetsKnown("generateSvg");
  rememberListTargets("generateSvg", [...known]);
  if (known.size === 0 && firstScan) return; // the restore scan found nothing yet; a LATER empty rescan prunes
  const state = getAppState().svg;
  const before = { checked: state.checked, active: state.activeId, anchor: state.anchorId };
  const after = pruneRowSelection(before, known);
  if (!sameRowSelection(before, after)) patchSvg({ checked: after.checked, activeId: after.active, anchorId: after.anchor });
}
