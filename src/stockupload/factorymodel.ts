// factorymodel.ts — an UPLOAD FACTORY (2026-12-22, docs/current/sor/stock-upload-factory.md;
// user: "several chains of upload… own sequence factory… save it with a name… for each stock separately").
// A factory belongs to ONE stock and holds lines, run in order. A line is the
// tab's own list filter plus how many icons to draw from it at random. "Not on
// this stock yet" is a rule of every line (factorydraw.ts), not a setting: one
// press must never send an icon twice. Pure: parsing, joining two copies, the
// checks before a save. Storage: factorystore.ts.

import { iconCountText } from "../lib/iconcount";
import { ANY_CREATED } from "../lib/createdrange";
import { isRecord } from "../lib/isrecord";
import { multiText } from "../lib/multifilter";
import { STOCK_KIND_OPTIONS } from "../lib/stockupload/itemstyle";
import { styleLabel } from "../lib/svgBuilder/iconstyles";
import type { RowBadge } from "../lib/upload/rowbadge";
import { badgeFilterOptions } from "../upload/UploadRowBadgeFilter";
import { parseStockListView } from "./listview";
import { ALL_STOCK_FILTER, STOCK_FORMAT_OPTIONS, type StockListFilter } from "./rowlist";

export interface FactoryLine { id: string; filter: StockListFilter; count: number }
export interface UploadFactory { id: string; stockId: string; name: string; lines: FactoryLine[]; updatedAt: string }
/** `removed`: id → when it was removed, so an older copy (another browser, the database) does not bring it back. */
export interface FactoryState { v: 1; factories: UploadFactory[]; removed: Record<string, string> }

export const EMPTY_FACTORIES: FactoryState = { v: 1, factories: [], removed: {} };
export const FACTORY_NAME_MAX = 60;
export const DEFAULT_LINE_COUNT = 15;
const MAX_COUNT = 100_000, MAX_LINES = 50, MAX_FACTORIES = 200, MAX_REMOVED = 200;

/** A whole number of icons above 0; 0 = not a usable count — never "everything". */
export function parseLineCount(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 1 ? Math.min(MAX_COUNT, Math.floor(raw)) : 0;
}

/** A line is drawn from at every run: it never keeps the list's Created range nor ⚠ Problems only (2026-12-29) nor ↻ Changed only (2026-12-30) — unseen on the line, and a line only takes what can go. */
const lineFilter = (filter: StockListFilter): StockListFilter => ({ ...filter, created: ANY_CREATED, problemsOnly: false, changedOnly: false });

export const newFactoryLine = (filter: StockListFilter = { ...ALL_STOCK_FILTER, kind: "single" }, count = DEFAULT_LINE_COUNT): FactoryLine =>
  ({ id: crypto.randomUUID(), filter: lineFilter(filter), count });

export const newFactory = (stockId: string): UploadFactory =>
  ({ id: crypto.randomUUID(), stockId, name: "", lines: [newFactoryLine()], updatedAt: "" });

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function parseLine(raw: unknown): FactoryLine[] {
  if (!isRecord(raw) || !text(raw.id)) return [];
  const count = parseLineCount(raw.count);
  return count === 0 ? [] : [{ id: raw.id, count, filter: lineFilter(parseStockListView({ filter: raw.filter }).filter) }];
}

/** One stored factory as a list of one, or none when it is damaged. */
export function parseFactory(raw: unknown): UploadFactory[] {
  if (!isRecord(raw) || !text(raw.id) || !text(raw.stockId) || !text(raw.name) || !Array.isArray(raw.lines)) return [];
  const lines = raw.lines.slice(0, MAX_LINES).flatMap(parseLine);
  if (lines.length === 0) return [];
  return [{ id: raw.id, stockId: raw.stockId, name: raw.name.trim().slice(0, FACTORY_NAME_MAX), lines, updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "" }];
}

/** The stored text (this browser's or the database's); anything damaged is left out (RULE 13). */
export function parseFactories(stored: string | null): FactoryState {
  let raw: unknown;
  try { raw = JSON.parse(stored ?? "null"); } catch { return EMPTY_FACTORIES; }
  if (!isRecord(raw) || raw.v !== 1 || !Array.isArray(raw.factories)) return EMPTY_FACTORIES;
  const removed = Object.entries(isRecord(raw.removed) ? raw.removed : {}).filter((e): e is [string, string] => typeof e[1] === "string");
  return { v: 1, factories: raw.factories.flatMap(parseFactory).slice(0, MAX_FACTORIES), removed: Object.fromEntries(removed) };
}

export const factoriesOf = (state: FactoryState, stockId: string): UploadFactory[] => state.factories.filter((f) => f.stockId === stockId);

function without(removed: Record<string, string>, id: string): Record<string, string> {
  return Object.fromEntries(Object.entries(removed).filter(([k]) => k !== id));
}

/** Saved: in its place when it was there, else last. A removed one that is saved again is back. */
export function withFactory(state: FactoryState, factory: UploadFactory): FactoryState {
  const known = state.factories.some((f) => f.id === factory.id);
  const factories = known ? state.factories.map((f) => (f.id === factory.id ? factory : f)) : [...state.factories, factory];
  return { v: 1, factories, removed: without(state.removed, factory.id) };
}

export function withoutFactory(state: FactoryState, id: string, at: string): FactoryState {
  const removed = Object.entries({ ...without(state.removed, id), [id]: at }).sort((a, b) => a[1].localeCompare(b[1])).slice(-MAX_REMOVED);
  return { v: 1, factories: state.factories.filter((f) => f.id !== id), removed: Object.fromEntries(removed) };
}

/** Two copies as one: of each factory the later edit, and the later of an edit and a removal. */
export function mergeFactories(mine: FactoryState, theirs: FactoryState): FactoryState {
  const latest = new Map(mine.factories.map((f) => [f.id, f]));
  for (const f of theirs.factories) if ((latest.get(f.id)?.updatedAt ?? "") < f.updatedAt || !latest.has(f.id)) latest.set(f.id, f);
  const removed = { ...mine.removed };
  for (const [id, at] of Object.entries(theirs.removed)) if ((removed[id] ?? "") < at) removed[id] = at;
  const factories = [...latest.values()].filter((f) => removed[f.id] === undefined || removed[f.id] < f.updatedAt);
  const kept = new Set(factories.map((f) => f.id));
  return { v: 1, factories, removed: Object.fromEntries(Object.entries(removed).filter(([id]) => !kept.has(id))) };
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const nameTaken = (state: FactoryState, f: Pick<UploadFactory, "id" | "stockId">, name: string): boolean =>
  factoriesOf(state, f.stockId).some((other) => other.id !== f.id && sameName(other.name, name));

/** Why the draft cannot be saved yet; null = it can. */
export function draftProblem(draft: UploadFactory, state: FactoryState): string | null {
  if (draft.name.trim() === "") return "Give the factory a name.";
  if (nameTaken(state, draft, draft.name)) return `This stock already has a factory named “${draft.name.trim()}”.`;
  if (draft.lines.length === 0) return "Add at least one line.";
  if (draft.lines.length > MAX_LINES) return `A factory holds at most ${MAX_LINES} lines.`;
  const bad = draft.lines.findIndex((l) => parseLineCount(l.count) === 0);
  return bad === -1 ? null : `Line ${bad + 1}: say how many icons to draw (1 or more).`;
}

/** Line `k` once more, right below it. */
export function withLineTwice(lines: readonly FactoryLine[], k: number): FactoryLine[] {
  return [...lines.slice(0, k + 1), newFactoryLine(lines[k].filter, lines[k].count), ...lines.slice(k + 1)];
}

/** The same lines for a stock: under the same name, or — when that stock has it — "name 2", "name 3", … */
export function copyFactory(factory: UploadFactory, stockId: string, state: FactoryState): UploadFactory {
  const id = crypto.randomUUID();
  let name = factory.name;
  for (let n = 2; nameTaken(state, { id, stockId }, name); n += 1) name = `${factory.name.slice(0, FACTORY_NAME_MAX - 5)} ${n}`;
  return { ...factory, id, stockId, name, lines: factory.lines.map((l) => newFactoryLine(l.filter, l.count)) };
}

const labelIn = (options: ReadonlyArray<readonly [string, string]>) => (v: string): string => options.find(([k]) => k === v)?.[1] ?? v;

/** "Single icons · Colored wiggle" — plus number of icons, badge, format and search text when the line narrows by them. */
export function lineText(line: FactoryLine, catalog: readonly RowBadge[]): string {
  const f = line.filter;
  const badge = multiText(f.badge, "all", labelIn(badgeFilterOptions(catalog)));
  return [
    multiText<string>(f.kind, "all", labelIn(STOCK_KIND_OPTIONS)) || "All types",
    multiText(f.style, "all", styleLabel) || "All styles",
    multiText(f.iconCount, "all", iconCountText),
    badge === "" ? "" : `Badge: ${badge}`,
    multiText<string>(f.format, "all", labelIn(STOCK_FORMAT_OPTIONS)),
    f.search.trim() === "" ? "" : `“${f.search.trim()}”`,
  ].filter((part) => part !== "").join(" · ");
}
