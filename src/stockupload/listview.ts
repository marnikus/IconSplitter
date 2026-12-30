// listview.ts — Upload's remembered list view (2026-11-06): format, badge and
// type (2026-12-08), style (2026-12-04), number-of-icons (2026-12-27) and Created From–to (2026-12-29) filters (one value or several), the search text and the sort, restored after
// a reload and validated on read (RULE 13).

import { ICON_SORT_OPTIONS, parseIconCount } from "../lib/iconcount";
import { isRecord } from "../lib/isrecord";
import { parseCreatedRange } from "../lib/createdrange";
import { CREATED_SORT_OPTIONS } from "../lib/createdtime";
import { parseAnyMulti, parseMulti, pickedOf, type Multi } from "../lib/multifilter";
import { LEGACY_SHEETS_KEY, STOCK_KINDS } from "../lib/stockupload/itemstyle";
import { LIST_VIEW_KEYS, loadListView } from "../state/listviewstore";
import type { StockListFilter, StockUploadSort } from "./rowlist";

export interface StockListView { filter: StockListFilter; sort: StockUploadSort }

const FORMATS = ["all", "raster", "svg", "eps", "zip"] as const;
const SORTS: StockUploadSort[] = ["name", "path", "selected", "problems", ...ICON_SORT_OPTIONS.map(([v]) => v), ...CREATED_SORT_OPTIONS.map(([v]) => v)];

export function parseStockListView(raw: unknown): StockListView {
  const v = isRecord(raw) ? raw : {};
  const f = isRecord(v.filter) ? v.filter : {};
  return {
    filter: {
      format: parseMulti(f.format, FORMATS, "all"),
      badge: parseAnyMulti(f.badge, "all"),
      ...kindAndStyle(f.kind, parseAnyMulti(f.style, "all")),
      iconCount: parseIconCount(f.iconCount),
      search: typeof f.search === "string" ? f.search : "",
      created: parseCreatedRange(f.created),
      problemsOnly: f.problemsOnly === true,
      changedOnly: f.changedOnly === true,
    },
    sort: SORTS.includes(v.sort as StockUploadSort) ? (v.sort as StockUploadSort) : "path",
  };
}

/**
 * Type and styles. A view saved while Sheets was an entry of the Styles list (2026-12-04 … 2026-12-08) still opens:
 * that entry leaves the styles, and when it was the only pick it becomes the type.
 */
function kindAndStyle(rawKind: unknown, style: Multi<string>): Pick<StockListFilter, "kind" | "style"> {
  const kind = parseMulti(rawKind, STOCK_KINDS, "all");
  const picks = pickedOf(style, "all"); // a view that old was never inverted
  if (!picks.includes(LEGACY_SHEETS_KEY)) return { kind, style };
  const rest = picks.filter((s) => s !== LEGACY_SHEETS_KEY);
  return { kind: rest.length === 0 ? "sheets" : kind, style: rest.length === 0 ? "all" : rest.length === 1 ? rest[0] : rest };
}

export const loadStockListView = (): StockListView => loadListView(LIST_VIEW_KEYS.stock, parseStockListView);
