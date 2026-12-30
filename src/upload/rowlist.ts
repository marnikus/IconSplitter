// rowlist.ts — the list VIEW of the upload rows (design §2.6): the derived
// list row one filter reads, the filters themselves, the sort, the visible
// subset and the header-checkbox state. Pure functions over the rows; the
// assembly and the counts stay in rowmodel.

import { isSelectionSort, isStateSort, sortByFlag, type StateSort } from "../lib/statesort";
import { compareNames } from "../lib/scan";
import { checkState } from "../lib/reviewselect";
import type {
  UploadListFilter, UploadListRow, UploadRow, UploadSort,
} from "./types";
import { matchesSearch } from "../lib/textsearch";
import { keepsGroup } from "../lib/library/groups";
import { anyOf } from "../lib/multifilter";
import { rowMatchesBadges } from "../lib/upload/rowbadge";
import { ALL_STYLES, styleOfId, styleOptions } from "../lib/svgBuilder/iconstyles";
import { inCreatedRange } from "../lib/createdrange";
import { compareCreated } from "../lib/createdtime";

export function toListRow(row: UploadRow, assigned: Record<string, string[]> = {}): UploadListRow {
  return {
    id: row.source.id,
    name: row.source.svgName,
    relPath: row.source.database === true ? `${row.source.group ?? ""}/${row.source.svgName}` : row.source.svgPath, // on 🗄 Database its group, never a folder
    status: row.record === null ? "not-exported" : row.stale ? "stale" : (row.record.status as UploadListRow["status"]),
    metadata: row.meta.state,
    approvedValid: row.source.approvedValid,
    badges: assigned[row.source.id] ?? [],
    ...(row.source.database === true ? { groupId: row.source.groupId ?? 0 } : {}),
    createdAt: row.source.createdAt ?? null,
  };
}

export function applyUploadFilters(rows: readonly UploadListRow[], f: UploadListFilter): UploadListRow[] {
  const inGroup = keepsGroup(f.group);
  return rows.filter((r) => inGroup(r.groupId) && inStatus(r, f.status) && inMeta(r, f.metadata) && inSearch(r, f.search) && inBadge(r, f.badge) && inStyle(r, f.style) && inCreatedRange(r.createdAt ?? null, f.created));
}

/** The row's style is in its id (`<row id>~<style>`); no `~` = the base line stroke. */
function inStyle(row: UploadListRow, want: UploadListFilter["style"]): boolean {
  return anyOf(want ?? ALL_STYLES, ALL_STYLES, (s) => styleOfId(row.id) === s);
}

/** The STYLES dropdown: All styles, Line stroke, then every style the list has — the builder's own list (lib/svgBuilder/iconstyles). */
export function uploadStyleOptions(rows: readonly { source: { id: string } }[], want: UploadListFilter["style"]): Array<[string, string]> {
  return styleOptions(rows.map((r) => ({ id: r.source.id })), want);
}

/** "Changed" (2026-12-30) is the row's database note, beside its package status: any of the picked ones. */
function inStatus(row: UploadListRow, want: UploadListFilter["status"]): boolean {
  return anyOf(want, "all", (w) => (w === "changed" ? row.dbChanged === true : row.status === w));
}

function inMeta(row: UploadListRow, want: UploadListFilter["metadata"]): boolean {
  return anyOf(want, "all", (w) => row.metadata === w);
}

/** File name, folder, approved version, package status and metadata state (lib/textsearch). */
function inSearch(row: UploadListRow, query: string): boolean {
  return matchesSearch(query, [row.name, row.relPath, `v${row.approvedValid}`, row.status, row.metadata]);
}

function inBadge(row: UploadListRow, want: UploadListFilter["badge"]): boolean {
  return rowMatchesBadges(row.badges, want ?? "all");
}

/** Sorts a copy — the caller's array is never reordered. */
export function sortUploadRows(rows: readonly UploadListRow[], sort: UploadSort, checked: readonly string[] = []): UploadListRow[] {
  if (isStateSort(sort)) {
    const selected = new Set(checked);
    return sortByFlag(sortUploadRows(rows, "name"), (r) => isSelectionSort(sort)
      ? selected.has(r.id) : r.metadata === "accepted", sort === "selected" || sort === "approved");
  }
  const out = [...rows];
  out.sort((a, b) => COMPARATORS[sort](a, b));
  return out;
}

const COMPARATORS: Record<Exclude<UploadSort, StateSort>, (a: UploadListRow, b: UploadListRow) => number> = {
  name: (a, b) => compareNames(a.relPath, b.relPath) || compareNames(a.id, b.id),
  status: (a, b) => rank(a.status) - rank(b.status) || compareNames(a.relPath, b.relPath),
  metadata: (a, b) => rank(a.metadata) - rank(b.metadata) || compareNames(a.relPath, b.relPath),
  "created-newest": (a, b) => compareCreated(a.createdAt ?? null, b.createdAt ?? null, "newest") || COMPARATORS.name(a, b),
  "created-oldest": (a, b) => compareCreated(a.createdAt ?? null, b.createdAt ?? null, "oldest") || COMPARATORS.name(a, b),
};

const STATUS_RANK: Record<UploadListRow["status"], number> = {
  all: 0, failed: 1, cancelled: 2, partial: 3, stale: 4, "not-exported": 5, processed: 6, changed: 7, // "changed" is no row's status
};
const META_RANK: Record<UploadListRow["metadata"], number> = {
  all: 0, invalid: 1, interrupted: 2, pending: 3, empty: 4, generated: 5, accepted: 6,
};

function rank(value: string): number {
  return STATUS_RANK[value as UploadListRow["status"]] ?? META_RANK[value as UploadListRow["metadata"]] ?? 0;
}

export interface UploadListView {
  assigned?: Record<string, string[]>;
  checked?: readonly string[];
  /** Does the row's database note say ↻ Changed (upload/dbchanged.ts)? Absent = not known: no row is. */
  dbChanged?: (row: UploadRow) => boolean;
}

const listRowOf = (row: UploadRow, view: UploadListView): UploadListRow =>
  ({ ...toListRow(row, view.assigned), dbChanged: view.dbChanged?.(row) ?? false });

/** Filter + sort a copy of the rows; the caller's array is never reordered. */
export function visibleRows(
  rows: readonly UploadRow[], filter: UploadListFilter, sort: UploadSort, view: UploadListView = {},
): UploadRow[] {
  const byId = new Map(rows.map((r) => [r.source.id, r]));
  return sortUploadRows(applyUploadFilters([...byId.values()].map((r) => listRowOf(r, view)), filter), sort, view.checked)
    .flatMap((l) => {
      const row = byId.get(l.id);
      return row ? [row] : [];
    });
}

/** Header checkbox state for the visible rows (indeterminate = some). */
export function headerState(visible: readonly UploadRow[], checked: readonly string[]): "none" | "some" | "all" {
  return checkState(visible.map((r) => r.source.id), checked);
}
