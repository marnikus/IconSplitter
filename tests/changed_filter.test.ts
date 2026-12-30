// changed_filter.test.ts — "↻ Changed": edited after it was last saved to the database (2026-12-30, user: "add filter by
// status - changed"; they chose SVG to upload, the builder's Final artboards and Upload (FTPS)). The rules, pure:
// SVG to upload's Package status gets a "Changed" value (OR with the other statuses), the other two a "Changed only" box.
import { describe, expect, it } from "vitest";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_ARTBOARD_FILTER, isFilteringArtboards, matchesArtboard, parseArtboardFilter } from "../src/lib/svgBuilder/artboardfilter";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { isArtboardChanged, knowsDbState } from "../src/svgBuilder/artboardchanged";
import { newFactoryLine } from "../src/stockupload/factorymodel";
import { parseStockListView } from "../src/stockupload/listview";
import { ALL_STOCK_FILTER, filterAndSortItems } from "../src/stockupload/rowlist";
import { parseUploadListView } from "../src/upload/listview";
import { visibleRows } from "../src/upload/rowlist";
import { ALL_UPLOAD_FILTER, EMPTY_META, type UploadListFilter, type UploadRow } from "../src/upload/types";
import { badgesOn, packageOf } from "./helpers/factoryitems";

describe("SVG to upload: Package status → Changed", () => {
  const row = (id: string, status: "processed" | "none" | "stale"): UploadRow => ({
    source: { id, svgName: `${id}.svg`, svgPath: `a/${id}.svg`, approvedValid: 1 },
    record: status === "none" ? null : { status: "processed" }, stale: status === "stale", meta: EMPTY_META,
  } as unknown as UploadRow);
  const rows = [row("a-in", "processed"), row("b-changed", "processed"), row("c-new", "none"), row("d-stale-changed", "stale")];
  const changed = (r: UploadRow) => r.source.id.includes("changed");
  const ids = (status: UploadListFilter["status"]) => visibleRows(rows, { ...ALL_UPLOAD_FILTER, status }, "name", { dbChanged: changed }).map((r) => r.source.id);

  it("keeps the rows whose database note is ↻ Changed, and works with the other statuses (any of them)", () => {
    expect(ids("changed")).toEqual(["b-changed", "d-stale-changed"]);
    expect(ids(["changed", "not-exported"])).toEqual(["b-changed", "c-new", "d-stale-changed"]);
    expect(ids(["stale", "changed"])).toEqual(["b-changed", "d-stale-changed"]);
    expect(ids("processed")).toEqual(["a-in", "b-changed"]); // a status is still the package's own
    expect(ids({ not: ["changed"] })).toEqual(["a-in", "c-new"]);
    expect(ids("all")).toHaveLength(4);
  });

  it("without the database's answer nothing is changed", () => {
    expect(visibleRows(rows, { ...ALL_UPLOAD_FILTER, status: "changed" }, "name")).toEqual([]);
  });

  it("is remembered with the other statuses", () => {
    expect(parseUploadListView({ filter: { status: ["changed", "stale"] } }).filter.status).toEqual(["changed", "stale"]);
    expect(parseUploadListView({ filter: { status: "changed" } }).filter.status).toBe("changed");
  });
});

describe("SVG builder, Final artboards: ↻ Changed only", () => {
  const template = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "t0", "tpl");
  const board = newArtboard(template, [], { now: "t1", id: "a", placedIds: [] });
  const facts = (dbChanged?: boolean) => ({ cells: 4, uploadName: null, templateName: "T", dbChanged });

  it("keeps the artboards whose database note is ↻ Changed; not known = not changed", () => {
    const f = { ...DEFAULT_ARTBOARD_FILTER, changedOnly: true };
    expect([true, false, undefined].map((c) => matchesArtboard(board, f, facts(c)))).toEqual([true, false, false]);
    expect(matchesArtboard(board, DEFAULT_ARTBOARD_FILTER, facts(false))).toBe(true);
  });

  it("is known on 🗄 Database only, once the icons are loaded: on 📁 Folders no artboard is changed", () => {
    const folders = { templates: [template], artboards: [board], discovery: { assets: [] } as never, libraryRepo: null };
    expect(knowsDbState(folders)).toBe(false);
    expect(isArtboardChanged(folders, board)).toBe(false);
    expect(knowsDbState({ ...folders, discovery: null, libraryRepo: {} as never })).toBe(false); // icons not loaded yet
    expect(knowsDbState({ ...folders, libraryRepo: {} as never })).toBe(true);
    expect(isArtboardChanged({ ...folders, libraryRepo: {} as never }, board)).toBe(false); // the database has not answered
  });

  it("counts as filtering, is off by default and remembered; anything but true is off", () => {
    expect(DEFAULT_ARTBOARD_FILTER.changedOnly).toBe(false);
    expect(isFilteringArtboards({ ...DEFAULT_ARTBOARD_FILTER, changedOnly: true })).toBe(true);
    expect(parseArtboardFilter({ changedOnly: true }).changedOnly).toBe(true);
    expect(parseArtboardFilter({ changedOnly: "yes" }).changedOnly).toBe(false);
  });
});

describe("Upload (FTPS): ↻ Changed only", () => {
  const badges = badgesOn({});
  const items: ExportedItem[] = [packageOf("a-same"), { ...packageOf("b-changed"), olderThanDrawing: true }, packageOf("c-other"), { ...packageOf("d-changed-too"), olderThanDrawing: true }];
  const ids = (over: Partial<typeof ALL_STOCK_FILTER>) => filterAndSortItems({ items, filter: { ...ALL_STOCK_FILTER, ...over }, sort: "name", rowBadges: badges, checked: [] }).map((i) => i.id);

  it("keeps the packages whose icon was changed after their files were saved, with the other filters (AND)", () => {
    expect(ids({ changedOnly: true })).toEqual(["b-changed", "d-changed-too"]);
    expect(ids({ changedOnly: true, search: "too" })).toEqual(["d-changed-too"]);
    expect(ids({})).toHaveLength(4);
  });

  it("is remembered; unknown is off; a factory line never keeps it", () => {
    expect(ALL_STOCK_FILTER.changedOnly).toBe(false);
    expect(parseStockListView({ filter: { changedOnly: true } }).filter.changedOnly).toBe(true);
    expect(parseStockListView({ filter: { changedOnly: 1 } }).filter.changedOnly).toBe(false);
    expect(newFactoryLine({ ...ALL_STOCK_FILTER, changedOnly: true }).filter.changedOnly).toBe(false);
  });
});
