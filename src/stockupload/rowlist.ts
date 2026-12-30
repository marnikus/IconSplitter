// rowlist.ts — pure filtering, sorting, header state & metadata draft helper.

import { libraryMode } from "../state/librarymode";
import { compareIconCounts, hasIconCount, isIconSort, type IconSort } from "../lib/iconcount";
import { compareNames } from "../lib/scan";
import type { ExportedItem, UploadFormatKey } from "../lib/stockupload/types";
import type { IconMetadata, MetadataValidation } from "../lib/upload/meta";
import { metadataRights } from "../lib/upload/rights";
import { badgesOf, rowMatchesBadges, type RowBadgeState } from "../lib/upload/rowbadge";
import { anyOf, isAllPicked, type Multi } from "../lib/multifilter";
import { matchesSearch } from "../lib/textsearch";
import { inStockKind, inStockStyle, itemIconCount, type StockKind } from "../lib/stockupload/itemstyle";
import { ANY_CREATED, inCreatedRange, type CreatedRange } from "../lib/createdrange";
import { compareCreated, createdOrderOf, isCreatedSort, timeOf, type CreatedSort } from "../lib/createdtime";

export type StockUploadSort = "name" | "path" | "selected" | "problems" | IconSort | CreatedSort;

export interface StockListFilter {
  search: string;
  /** One badge filter or several (lib/multifilter). */
  badge: Multi<string>;
  format: Multi<"all" | UploadFormatKey>;
  /** Sheets, single icons, or both (2026-12-08, lib/stockupload/itemstyle). */
  kind: Multi<StockKind>;
  /** The styles — of single icons and of the icons on sheets (2026-12-04; sheets 2026-12-08): one, several combined, or all. */
  style: Multi<string>;
  /** How many icons it shows (2026-12-27, lib/iconcount): a single icon is one. */
  iconCount: Multi<string>;
  /** The days it was created on (2026-12-29, `itemCreatedAt`, lib/createdrange); both open = any. */
  created: CreatedRange;
  /** ⚠ Problems only (2026-12-29): the rows `problems.ts` finds a problem in. */
  problemsOnly: boolean;
  /** ↻ Changed only (2026-12-30): the icon was changed after its files were saved (`olderThanDrawing`, 🗄 Database only). */
  changedOnly: boolean;
}

export const ALL_STOCK_FILTER: StockListFilter = {
  search: "",
  badge: "all",
  format: "all",
  kind: "all",
  style: "all",
  iconCount: "all",
  created: ANY_CREATED,
  problemsOnly: false,
  changedOnly: false,
};

export const STOCK_FORMAT_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["all", "Any format"], ["raster", "Has JPEG/PNG"], ["svg", "Has SVG"], ["eps", "Has EPS"], ["zip", "ZIP available"],
];

export interface StockMetaDraft {
  metadata: IconMetadata;
  edited: boolean;
  state: "empty" | "accepted" | "invalid";
  validation: MetadataValidation | null;
  detail: string;
}

export function initialMetaDraft(item: ExportedItem): StockMetaDraft {
  const recMeta = item.record.metadata;
  if (recMeta === null) {
    return {
      metadata: { title: "", description: "", tags: [] },
      edited: false,
      state: "empty",
      validation: null,
      detail: "",
    };
  }
  return {
    metadata: {
      title: recMeta.title,
      description: recMeta.description,
      tags: [...recMeta.tags],
      ...(recMeta.name ? { name: recMeta.name } : {}),
      ...metadataRights(recMeta),
    },
    edited: false,
    state: recMeta.state === "accepted" ? "accepted" : "invalid",
    validation: recMeta.validation ?? null,
    detail: "",
  };
}

function hasFormat(item: ExportedItem, fmt: UploadFormatKey): boolean {
  if (fmt === "zip") return item.files.zip !== null || item.files.raster !== null || item.files.svg !== null || item.files.eps !== null;
  return item.files[fmt] !== null;
}

/** Name, working name, folder (not on 🗄 Database), title, tags, metadata state and source approval (lib/textsearch). */
function inSearch(item: ExportedItem, query: string): boolean {
  const meta = item.record.metadata, folder = libraryMode() === "database" ? undefined : item.exportDir;
  return matchesSearch(query, [item.stem, item.workName, folder, meta?.title, meta?.tags, meta?.state, item.record.source?.approval]);
}

/** When a package was created: its source SVG's time (`createdAt`), else when the package itself was made. */
export const itemCreatedAt = (item: ExportedItem): number | null => item.createdAt ?? timeOf(item.record.timestamps?.committedAt);

/**
 * ↻ Changed only (2026-12-30, docs/current/sor/list-changed-filter.md): the icon was changed after the package's files were
 * saved to the database — the row's "↻ The icon was changed" (lib/stockupload/oldfiles.ts). Known on 🗄 Database only.
 */
const inChanged = (item: ExportedItem, filter: StockListFilter): boolean => !filter.changedOnly || item.olderThanDrawing === true;

/** What the package is: Type, Styles, Number of icons. */
function inStockShape(item: ExportedItem, filter: StockListFilter): boolean {
  return inStockKind(item, filter.kind) && inStockStyle(item, filter.style)
    && (isAllPicked(filter.iconCount, "all") || hasIconCount(itemIconCount(item), filter.iconCount));
}

/** One package against the whole Find & filter bar — the list, and a line of an upload factory (factorydraw.ts). */
export function matchesStockFilter(item: ExportedItem, filter: StockListFilter, rowBadges: RowBadgeState): boolean {
  return inSearch(item, filter.search)
    && rowMatchesBadges(badgesOf(rowBadges, item.id), filter.badge)
    && anyOf(filter.format, "all", (w) => hasFormat(item, w as UploadFormatKey))
    && inStockShape(item, filter)
    && inCreatedRange(itemCreatedAt(item), filter.created)
    && inChanged(item, filter);
}

type Order = (a: ExportedItem, b: ExportedItem) => number;
const byPath: Order = (a, b) => compareNames(a.recordPath, b.recordPath) || compareNames(a.stem, b.stem);
const byName: Order = (a, b) => compareNames(a.stem, b.stem) || compareNames(a.recordPath, b.recordPath);

/** By a number each row has, the smallest first. */
function byNumber(items: readonly ExportedItem[], of: (item: ExportedItem) => number): Order {
  const numbers = new Map(items.map((item) => [item, of(item)]));
  return (a, b) => numbers.get(a)! - numbers.get(b)! || byPath(a, b);
}

/** The picked order; what is equal in it follows the folders. */
function orderOf({ sort, checked, rank }: SortArgs, items: readonly ExportedItem[]): Order {
  if (sort === "name") return byName;
  if (sort === "problems") return rank == null ? byPath : byNumber(items, rank);
  if (isCreatedSort(sort)) return (a, b) => compareCreated(itemCreatedAt(a), itemCreatedAt(b), createdOrderOf(sort)) || byPath(a, b);
  if (sort === "selected") {
    const on = new Set(checked);
    return (a, b) => Number(on.has(b.id)) - Number(on.has(a.id)) || byPath(a, b);
  }
  if (!isIconSort(sort)) return byPath;
  const counts = new Map(items.map((item) => [item, itemIconCount(item)]));
  return (a, b) => compareIconCounts(counts.get(a) ?? null, counts.get(b) ?? null, sort) || byPath(a, b);
}

interface SortArgs {
  sort: StockUploadSort;
  checked: readonly string[];
  /** For "problems": how bad each row is (problems.ts). */
  rank?: ((item: ExportedItem) => number) | null;
  /** For ⚠ Problems only: does the row have one (problems.ts `hasProblem`)? Absent = nothing is hidden. */
  isProblem?: ((item: ExportedItem) => boolean) | null;
}

/** ⚠ Problems only: a row passes when problems.ts finds one in it; without the facts nothing is hidden. */
function passesProblems(item: ExportedItem, filter: StockListFilter, isProblem: SortArgs["isProblem"]): boolean {
  return !filter.problemsOnly || isProblem == null || isProblem(item);
}

export function filterAndSortItems(args: SortArgs & { items: readonly ExportedItem[]; filter: StockListFilter; rowBadges: RowBadgeState }): ExportedItem[] {
  const filtered = args.items.filter((item) => matchesStockFilter(item, args.filter, args.rowBadges) && passesProblems(item, args.filter, args.isProblem));
  return filtered.sort(orderOf(args, filtered));
}

export function stockHeaderState(visible: readonly ExportedItem[], checked: readonly string[]): "none" | "some" | "all" {
  if (visible.length === 0) return "none";
  const set = new Set(checked);
  const n = visible.filter((r) => set.has(r.id)).length;
  if (n === 0) return "none";
  return n === visible.length ? "all" : "some";
}
