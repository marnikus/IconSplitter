// icon_count_filter.test.ts — the lists of the SVG builder and of Upload by how many icons a sheet has (2026-12-27, user:
// "wish keep this number in DB tables so I can sort in filters by this, in Uploads and SVG builder tabs"): the shared
// rule, the Final artboards list, the exported packages, and a line of an upload factory.
import { beforeEach, describe, expect, it } from "vitest";
import { compareIconCounts, iconCountOptions, parseIconCount } from "../src/lib/iconcount";
import { itemIconCount, sheetFactsOf } from "../src/lib/stockupload/itemstyle";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_ARTBOARD_FILTER, isFilteringArtboards, parseArtboardFilter, type ArtboardFilter } from "../src/lib/svgBuilder/artboardfilter";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { lineText, newFactoryLine } from "../src/stockupload/factorymodel";
import { parseStockListView } from "../src/stockupload/listview";
import { ALL_STOCK_FILTER, filterAndSortItems, type StockListFilter, type StockUploadSort } from "../src/stockupload/rowlist";
import { artboardGroups, listedIconCounts, stripArtboardsOf, visibleArtboards } from "../src/svgBuilder/artboardview";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { badgesOn, packageOf } from "./helpers/factoryitems";

describe("the number of icons as a filter", () => {
  it("offers the numbers there are, small to large, and keeps a picked one the list lost", () => {
    expect(iconCountOptions([18, 7, 7, null, 1], "all")).toEqual([["all", "Any number"], ["1", "1 icon"], ["7", "7 icons"], ["18", "18 icons"]]);
    expect(iconCountOptions([18], ["7", "18"])).toEqual([["all", "Any number"], ["7", "7 icons"], ["18", "18 icons"]]);
  });
  it("reads a stored pick; anything that is no number is dropped", () => {
    expect(parseIconCount("18")).toBe("18");
    expect(parseIconCount(["7", "many", 3, "18"])).toEqual(["7", "18"]);
    expect(parseIconCount({ not: ["18"] })).toEqual({ not: ["18"] });
    expect(parseIconCount(undefined)).toBe("all");
  });
  it("an unknown number is last, whichever way the list is sorted", () => {
    const sorted = (by: "icons-most" | "icons-fewest") => [7, null, 18, 2].sort((a, b) => compareIconCounts(a, b, by));
    expect(sorted("icons-most")).toEqual([18, 7, 2, null]);
    expect(sorted("icons-fewest")).toEqual([2, 7, 18, null]);
  });
});

describe("SVG builder: the Final artboards by their number of icons", () => {
  const grid = (columns: number, rows: number, id: string) => newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns, rows } }), [], "t0", id);
  const small = grid(4, 1, "tpl-small"), large = grid(4, 2, "tpl-large");
  const board = (id: string, templateId: string, icons: string): FinalArtboard => ({
    ...newArtboard(templateId === small.id ? small : large, [], { now: "t1", id, placedIds: [...icons].map((c, k) => (c === "." ? `~empty:${k}` : c)) }), name: `Sheet ${id}` });
  const artboards = [board("a2", small.id, "a.b"), board("a4", small.id, "abcd"), board("a1", small.id, "a"), board("b8", large.id, "abcdefgh"), board("b4", large.id, "a.b.c.d")];
  const view = (over: Partial<ArtboardFilter>, more: object = {}) => ({
    templates: [small, large], templateSel: { active: null, anchor: null, checked: [small.id, large.id] }, artboards, artboardFilter: { ...DEFAULT_ARTBOARD_FILTER, ...over }, ...more });
  const ids = (over: Partial<ArtboardFilter>, more: object = {}) => visibleArtboards(view(over, more)).map((a) => a.id);
  beforeEach(() => { localStorage.clear(); clearUploadNamesInMemory(); });

  it("only the picked numbers; an empty cell is no icon, and an icon the library lacks is not on the sheet", () => {
    expect(ids({ iconCount: "4" })).toEqual(["a4", "b4"]);
    expect(ids({ iconCount: ["2", "8"] })).toEqual(["a2", "b8"]);
    expect(ids({ iconCount: { not: ["4"] } })).toEqual(["a2", "a1", "b8"]);
    const known = { discovery: { assets: ["a", "b", "c"].map((id) => ({ id })) } };
    expect(ids({ iconCount: "3" }, known)).toEqual(["a4", "b8", "b4"]);
    expect(isFilteringArtboards({ ...DEFAULT_ARTBOARD_FILTER, iconCount: "4" })).toBe(true);
  });

  it("sorted: inside each template, and the templates by their first artboard; without it the template's own order", () => {
    expect(ids({})).toEqual(["a2", "a4", "a1", "b8", "b4"]);
    expect(ids({ sort: "icons-most" })).toEqual(["b8", "b4", "a4", "a2", "a1"]);
    expect(ids({ sort: "icons-fewest" })).toEqual(["a1", "a2", "a4", "b4", "b8"]);
    expect(artboardGroups(view({ sort: "icons-most" })).map((g) => g.template.id)).toEqual([large.id, small.id]);
    expect(isFilteringArtboards({ ...DEFAULT_ARTBOARD_FILTER, sort: "icons-most" })).toBe(false); // an order hides nothing
    expect(artboards.map((a) => a.id)).toEqual(["a2", "a4", "a1", "b8", "b4"]); // the saved list keeps its order
  });

  it("the stage strip follows the list only with Filter previews on", () => {
    const strip = (stripFiltered: boolean) => stripArtboardsOf({ ...view({ sort: "icons-fewest" }), editingTemplateId: null, editingArtboardId: "a4", prefs: { stripFiltered } } as never, small.id).map((a) => a.id);
    expect(strip(false)).toEqual(["a2", "a4", "a1"]);
    expect(strip(true)).toEqual(["a1", "a2", "a4"]);
  });

  it("offers the numbers of every artboard of the selected templates, whatever the filters", () => {
    expect([...listedIconCounts(view({ iconCount: "8" }))].sort()).toEqual([1, 2, 4, 4, 8]);
  });

  it("is remembered; anything unknown is the default", () => {
    expect(parseArtboardFilter({ iconCount: ["7", "x"], sort: "icons-most" })).toMatchObject({ iconCount: "7", sort: "icons-most" });
    expect(parseArtboardFilter({ iconCount: 7, sort: "colour" })).toMatchObject({ iconCount: "all", sort: "template" });
  });
});

describe("Upload: the exported packages by their number of icons", () => {
  const sheet = (id: string, sheetIcons?: number): ExportedItem => ({ ...packageOf(id, { sheet: true }), ...(sheetIcons === undefined ? {} : { sheetIcons }) });
  const items = [sheet("s18", 18), packageOf("one"), sheet("s7", 7), sheet("lost"), sheet("s18b", 18)];
  const ids = (over: Partial<StockListFilter>, sort: StockUploadSort = "name") =>
    filterAndSortItems({ items, filter: { ...ALL_STOCK_FILTER, ...over }, sort, rowBadges: badgesOn({}), checked: [] }).map((i) => i.id);

  it("a sheet has what its sheet.json lists, a single icon is one, a sheet without that file is not known", () => {
    const facts = sheetFactsOf(JSON.stringify({ iconOrder: "cells", icons: [{ name: "a", id: "p1~colored_wiggle" }, null, { id: "p2" }, null, { name: "only-a-name" }] }));
    expect(facts).toEqual({ sheetStyles: ["base", "colored_wiggle"], sheetIcons: 3 });
    expect(sheetFactsOf("{not json")).toEqual({ sheetStyles: [] });
    expect(items.map(itemIconCount)).toEqual([18, 1, 7, null, 18]);
  });

  it("filters by the picked numbers and sorts both ways, the unknown last", () => {
    expect(ids({ iconCount: "18" })).toEqual(["s18", "s18b"]);
    expect(ids({ iconCount: ["1", "7"] })).toEqual(["one", "s7"]);
    expect(ids({ iconCount: "18", kind: "single" })).toEqual([]);
    expect(ids({}, "icons-most")).toEqual(["s18", "s18b", "s7", "one", "lost"]);
    expect(ids({}, "icons-fewest")).toEqual(["one", "s7", "s18", "s18b", "lost"]);
  });

  it("is remembered with the other filters; an older saved view opens with any number", () => {
    expect(parseStockListView({ filter: { iconCount: "18" }, sort: "icons-fewest" })).toMatchObject({ filter: { iconCount: "18" }, sort: "icons-fewest" });
    expect(parseStockListView({ filter: { kind: "sheets" } }).filter.iconCount).toBe("all");
  });

  it("a factory's line can ask for it, and says so", () => {
    const line = newFactoryLine({ ...ALL_STOCK_FILTER, kind: "sheets", iconCount: ["7", "18"] });
    expect(lineText(line, badgesOn({}).catalog)).toBe("Sheets · All styles · 7 icons + 18 icons");
  });
});
