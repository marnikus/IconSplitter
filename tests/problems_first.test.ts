// problems_first.test.ts — "Problems first" in the Sort of Upload and of the SVG builder's Final artboards (2026-12-29, user:
// "add the option sort by warning / problematic items"): what needs the user's hand is on top, the worst of it first.
import { beforeEach, describe, expect, it } from "vitest";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_ARTBOARD_FILTER, isFilteringArtboards, parseArtboardFilter, type ArtboardFilter } from "../src/lib/svgBuilder/artboardfilter";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { parseStockListView } from "../src/stockupload/listview";
import { hasProblem, problemRank, type ProblemFacts } from "../src/stockupload/problems";
import { newFactoryLine } from "../src/stockupload/factorymodel";
import { ALL_STOCK_FILTER, filterAndSortItems, type StockUploadSort } from "../src/stockupload/rowlist";
import { artboardGroups, visibleArtboards } from "../src/svgBuilder/artboardview";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { badgesOn, packageOf } from "./helpers/factoryitems";

describe("Upload", () => {
  const badges = badgesOn({});
  const wanted = [{ stock: { id: "adobe-stock", name: "Adobe Stock" }, formats: { raster: false, svg: false, eps: true, zip: false }, badges: new Set<string>() }] as unknown as ProblemFacts["wanted"];
  const facts: ProblemFacts = { wanted, rowBadges: badges, declined: new Map([["h-refused", {} as never]]), again: new Map([["k-second", [{ itemId: "k-second", stockId: "123rf", stockName: "123RF", why: "", at: "", times: 1 }]]]) };
  const items: ExportedItem[] = [
    packageOf("a-good"),
    { ...packageOf("b-older"), olderThanDrawing: true },
    packageOf("c-working-name", { renamed: false }),
    packageOf("d-no-text", { metadata: false }),
    packageOf("e-no-eps", { eps: false }),
    { ...packageOf("f-icon-declined"), iconDeclined: true },
    { ...packageOf("g-empty-cell", { sheet: true }), iconDeclined: true, declinedOnSheet: { icons: ["bread"], waits: true } },
    packageOf("h-refused"),
    { ...packageOf("i-deleted", { sheet: true }), deletedIcons: ["owl"], olderThanDrawing: true },
    packageOf("j-good"),
    packageOf("k-second"),
  ];
  const ids = (sort: StockUploadSort, rank: ((i: ExportedItem) => number) | null = (i) => problemRank(i, facts)) =>
    filterAndSortItems({ items, filter: ALL_STOCK_FILTER, sort, rowBadges: badges, checked: [], rank }).map((i) => i.id[0]).join("");

  it("what goes to no stock, then what misses a file, a text or its name, older files, what a stock refused; the rest by its folder", () => {
    // folders: _artboard_sheets/… before icons/…
    expect(ids("problems")).toBe("gifedcbhkaj");
  });

  it("other orders do not know of it, and without the facts nothing is moved", () => {
    expect(ids("path")).toBe("giabcdefhjk");
    expect(ids("problems", null)).toBe("giabcdefhjk");
  });

  it("a stock that has the image already misses nothing", () => {
    const [stock] = wanted, there = { ...facts, wanted: [{ ...stock, badges: new Set(["b1"]) }], rowBadges: badgesOn({ "e-no-eps": ["b1"] }) } as ProblemFacts;
    expect(problemRank(items[4], there)).toBe(problemRank(items[0], there));
  });

  it("a second attempt is no problem any more once the stock's badge is back", () => {
    const at = items.length - 1, there = { ...facts, wanted: [], rowBadges: badgesOn({ "k-second": ["123rf"] }) };
    expect([problemRank(items[at], facts) < problemRank(items[0], facts), problemRank(items[at], there)]).toEqual([true, problemRank(items[0], there)]);
  });

  it("is remembered", () => {
    expect(parseStockListView({ sort: "problems" }).sort).toBe("problems");
  });

  // 2026-12-29 (user): "add option not sort by problems first but as checkbox display - problem items only"
  it("⚠ Problems only keeps the rows with a problem, in the order picked, with the other filters (AND)", () => {
    const only = (filter = ALL_STOCK_FILTER, sort: StockUploadSort = "path") => filterAndSortItems({ items, filter: { ...filter, problemsOnly: true }, sort, rowBadges: badges, checked: [], rank: (i) => problemRank(i, facts), isProblem: (i) => hasProblem(i, facts) }).map((i) => i.id[0]).join("");
    expect(only()).toBe("gibcdefhk");
    expect(only(ALL_STOCK_FILTER, "problems")).toBe("gifedcbhk");
    expect(only({ ...ALL_STOCK_FILTER, search: "no-" })).toBe("de");
    expect(hasProblem(items[0], facts)).toBe(false);
    expect(hasProblem(items[1], facts)).toBe(true);
  });

  it("⚠ Problems only is remembered; unknown is off; a factory line never keeps it", () => {
    expect(parseStockListView({ filter: { problemsOnly: true } }).filter.problemsOnly).toBe(true);
    expect(parseStockListView({ filter: { problemsOnly: "yes" } }).filter.problemsOnly).toBe(false);
    expect(ALL_STOCK_FILTER.problemsOnly).toBe(false);
    expect(newFactoryLine({ ...ALL_STOCK_FILTER, problemsOnly: true }).filter.problemsOnly).toBe(false);
  });
});

describe("SVG builder: Final artboards", () => {
  const grid = (id: string) => newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 2, rows: 1 } }), [], "t0", id), one = grid("tpl-1"), two = grid("tpl-2");
  const board = (id: string, templateId: string, over: Partial<FinalArtboard> = {}): FinalArtboard => ({ ...newArtboard(templateId === one.id ? one : two, [], { now: "t1", id, placedIds: ["a", "b"] }), ...over });
  const invalid = { metadata: { state: "invalid" } } as unknown as Partial<FinalArtboard>, lost = { lost: { b: { label: "bread", at: "t2" } } };
  const artboards = [board("good", one.id), board("text", one.id, invalid), board("fine", two.id), board("hole", two.id, lost), board("filled", two.id, { ...lost, placedIds: ["a", "c"] })];
  const view = (over: Partial<ArtboardFilter>) => ({ templates: [one, two], templateSel: { active: null, anchor: null, checked: [one.id, two.id] }, artboards, artboardFilter: { ...DEFAULT_ARTBOARD_FILTER, ...over } });
  beforeEach(() => { localStorage.clear(); clearUploadNamesInMemory(); });

  it("a sheet with an empty cell of a deleted icon, then one whose texts did not pass; templates by their first artboard", () => {
    expect(visibleArtboards(view({})).map((a) => a.id)).toEqual(["good", "text", "fine", "hole", "filled"]);
    expect(visibleArtboards(view({ sort: "problems" })).map((a) => a.id)).toEqual(["hole", "fine", "filled", "text", "good"]);
    expect(artboardGroups(view({ sort: "problems" })).map((g) => g.template.id)).toEqual([two.id, one.id]);
  });

  it("is remembered", () => {
    expect(parseArtboardFilter({ sort: "problems" }).sort).toBe("problems");
  });

  // 2026-12-29 (user): "add option not sort by problems first but as checkbox display - problem items only"
  it("⚠ Problems only keeps the sheets with a problem; a template with none is not drawn; it counts as filtering", () => {
    expect(visibleArtboards(view({ problemsOnly: true })).map((a) => a.id)).toEqual(["text", "hole"]);
    expect(visibleArtboards(view({ problemsOnly: true, sort: "problems" })).map((a) => a.id)).toEqual(["hole", "text"]);
    expect(visibleArtboards(view({ problemsOnly: true, search: "hole" })).map((a) => a.id)).toEqual(["hole"]);
    expect(isFilteringArtboards({ ...DEFAULT_ARTBOARD_FILTER, problemsOnly: true })).toBe(true);
    expect(DEFAULT_ARTBOARD_FILTER.problemsOnly).toBe(false);
  });

  it("⚠ Problems only is remembered; anything but true is off", () => {
    expect(parseArtboardFilter({ problemsOnly: true }).problemsOnly).toBe(true);
    expect(parseArtboardFilter({ problemsOnly: 1 }).problemsOnly).toBe(false);
  });
});
