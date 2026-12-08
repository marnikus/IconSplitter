// stockupload_style_filter.test.ts — the Upload tab's TYPE and STYLES filters.
// 2026-12-04 (user): "filter by the styles, as a checkbox list" — one list held
// Sheets beside the single objects' styles. 2026-12-08 (user): "add style +
// combination of sheet or single filter: easily filter sheets only or single
// only, then between these types also filter the style it belongs to". So:
//   Type    All / Sheets / Single icons
//   Styles  Line stroke and every `~style` found — for BOTH types. A single
//           object's style is in its pair id; a sheet's styles are those of the
//           icons on it (its sheet.json, read by the scan).
import { describe, expect, it } from "vitest";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { isSheetItem, sheetStylesOf, stockStyleOptions } from "../src/lib/stockupload/itemstyle";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { parseStockListView } from "../src/stockupload/listview";
import { ALL_STOCK_FILTER, filterAndSortItems, type StockListFilter } from "../src/stockupload/rowlist";
import { FakeDir, FakeFile } from "./helpers/fakefs";

/** A package as the scan finds it: its record's pair id carries the style; a sheet's source SVG is in its own export folder. */
function item(id: string, pairId: string, dir: string, svgPath: string, sheetStyles?: string[]): ExportedItem {
  return {
    id, stem: id, exportDir: `${dir}/export`, recordPath: `${dir}/export/export.json`, files: {}, missingRecorded: [],
    record: { pair: { id: pairId, base: id, suffix: "", dir }, source: { svgPath, approval: "approved" }, metadata: null },
    ...(sheetStyles === undefined ? {} : { sheetStyles }),
  } as unknown as ExportedItem;
}

const LINE = item("apple", "food/apple", "food", "food/apple_AI.svg");
const WIGGLE = item("pear", "food/pear~colored_wiggle", "food/_colored_wiggle", "food/_colored_wiggle/pear_AI.svg");
const FLAT = item("plum", "food/plum~flat_color", "food/_flat_color", "food/_flat_color/plum_AI.svg");
const SHEET_DIR = "Picked/_artboard_sheets/2026-11/2026-11-22/t1";
const SHEET_LINE = item("gifts", "ab-7", `${SHEET_DIR}/artboard_02_gifts`, `${SHEET_DIR}/artboard_02_gifts/export/gifts.svg`, ["base"]);
const SHEET_WIGGLE = item("party", "ab-8", `${SHEET_DIR}/artboard_03_party`, `${SHEET_DIR}/artboard_03_party/export/party.svg`, ["colored_wiggle"]);
/** A style-set sheet: one icon in several styles. */
const SHEET_MIXED = item("mix", "ab-9", `${SHEET_DIR}/artboard_04_mix`, `${SHEET_DIR}/artboard_04_mix/export/mix.svg`, ["base", "flat_color"]);
/** A sheet package opened on its own, whose sheet.json was not found: its icons' styles are unknown. */
const SHEET_ALONE = item("solo", "ab-10", "artboard_05_solo", "artboard_05_solo/export/solo.svg");
const ALL = [LINE, WIGGLE, FLAT, SHEET_LINE, SHEET_WIGGLE, SHEET_MIXED, SHEET_ALONE];

const shown = (over: Partial<StockListFilter>, items = ALL) =>
  filterAndSortItems({ items, filter: { ...ALL_STOCK_FILTER, ...over }, sort: "name", rowBadges: { catalog: [], assigned: {} } as never, checked: [] }).map((i) => i.id);

describe("Upload TYPE filter", () => {
  it("tells a sheet package from a single object's", () => {
    expect([LINE, WIGGLE, SHEET_LINE, SHEET_ALONE].map(isSheetItem)).toEqual([false, false, true, true]);
  });

  it("sheets only, single icons only, or everything", () => {
    expect(ALL_STOCK_FILTER.kind).toBe("all");
    expect(shown({})).toHaveLength(7);
    expect(shown({ kind: "sheets" })).toEqual(["gifts", "mix", "party", "solo"]);
    expect(shown({ kind: "single" })).toEqual(["apple", "pear", "plum"]);
  });
});

describe("Upload STYLES filter — for sheets and single icons alike", () => {
  it("offers All styles, Line stroke and each style found on single icons AND on sheets — no Sheets entry", () => {
    expect(stockStyleOptions([FLAT, SHEET_LINE, LINE, SHEET_WIGGLE], "all")).toEqual([
      ["all", "All styles"], ["base", "Line stroke"], ["colored_wiggle", "Colored wiggle"], ["flat_color", "Flat color"],
    ]);
    expect(stockStyleOptions([SHEET_WIGGLE], "all")).toEqual([["all", "All styles"], ["colored_wiggle", "Colored wiggle"]]); // a style only a sheet has
    expect(stockStyleOptions([LINE], ["gone_style"]).map(([k]) => k)).toContain("gone_style"); // a picked one stays so it can be unchecked
  });

  it("a style shows the single icons of that style and the sheets that hold icons of it", () => {
    expect(shown({ style: "colored_wiggle" })).toEqual(["party", "pear"]);
    expect(shown({ style: "base" })).toEqual(["apple", "gifts", "mix"]);
    expect(shown({ style: ["flat_color", "colored_wiggle"] })).toEqual(["mix", "party", "pear", "plum"]);
  });

  it("the two filters combine: the style WITHIN the type", () => {
    expect(shown({ kind: "sheets", style: "colored_wiggle" })).toEqual(["party"]);
    expect(shown({ kind: "single", style: "colored_wiggle" })).toEqual(["pear"]);
    expect(shown({ kind: "sheets", style: "base" })).toEqual(["gifts", "mix"]);
  });

  it("a sheet whose icons could not be read has no known style: it shows under All styles only, never guessed into one", () => {
    expect(shown({ kind: "sheets" })).toContain("solo");
    expect(shown({ kind: "sheets", style: "base" })).not.toContain("solo");
  });
});

describe("a sheet's styles come from its sheet.json", () => {
  const sheetJson = (ids: Array<string | null>) => JSON.stringify({ format: "iconsplitter-sheet-preset", icons: ids.map((id) => (id === null ? null : { name: "x", id })) });

  it("the styles of the icons on it, each once; empty cells skipped; junk = none", () => {
    expect(sheetStylesOf(sheetJson(["pair_1", null, "pair_2~colored_wiggle", "pair_3~colored_wiggle", "pair_4"]))).toEqual(["base", "colored_wiggle"]);
    expect(sheetStylesOf(sheetJson([null, null]))).toEqual([]);
    expect(sheetStylesOf("{not json")).toEqual([]);
    expect(sheetStylesOf(JSON.stringify({ icons: "nope" }))).toEqual([]);
  });

  it("the scan reads it for a sheet package — and never for a single icon's", async () => {
    const dir = `_artboard_sheets/2026-11/2026-11-22/t1/artboard_02_gifts`;
    const record = newExportRecord({
      pair: { id: "ab-7", base: "t1_v2", suffix: "", dir },
      source: { svgPath: `${dir}/export/gifts.svg`, version: 1, approval: "approved", fingerprint: "sha256:x" },
      settings: { defaults: { ...DEFAULT_UPLOAD_SETTINGS }, overrides: {}, effective: { ...DEFAULT_UPLOAD_SETTINGS }, fingerprint: settingsFingerprint({ ...DEFAULT_UPLOAD_SETTINGS }) },
      svgo: { enabled: true, version: "", config: "", beforeBytes: 0, afterBytes: 0, beforeHash: "", afterHash: "" }, epsEnabled: false,
    });
    record.outputs = { svg: { path: `${dir}/export/gifts.svg`, bytes: 6, hash: "sha256:x" }, jpg: null, eps: null };
    record.stage = "committed";
    record.status = "processed";
    record.timestamps.committedAt = "2026-12-01T00:00:00.000Z";
    const root = new FakeDir("Picked");
    let node = root;
    for (const part of dir.split("/")) { const next = new FakeDir(part); node.children.set(part, next); node = next; }
    const sheet = sheetJson(["pair_1~colored_wiggle", "pair_2~colored_wiggle"]);
    node.children.set("sheet.json", new FakeFile("sheet.json", sheet.length, 1, sheet));
    const exp = new FakeDir("export");
    node.children.set("export", exp);
    const json = serializeExportRecord(record);
    exp.children.set("export.json", new FakeFile("export.json", json.length, 1, json));
    exp.children.set("gifts.svg", new FakeFile("gifts.svg", 6, 1, "<svg/>"));
    const found = (await discoverExportedItems(root)).items;
    expect(found).toHaveLength(1);
    expect(found[0].sheetStyles).toEqual(["colored_wiggle"]);
    expect(shown({ kind: "sheets", style: "colored_wiggle" }, found)).toEqual(["ab-7"]);
  });
});

describe("remembered and validated on read", () => {
  it("type and styles are stored; anything unknown is All", () => {
    expect(parseStockListView({ filter: { kind: "sheets", style: ["base", "colored_wiggle"] } }).filter).toMatchObject({ kind: "sheets", style: ["base", "colored_wiggle"] });
    expect(parseStockListView({ filter: { kind: "maybe", style: 42 } }).filter).toMatchObject({ kind: "all", style: "all" });
    expect(parseStockListView({}).filter).toMatchObject({ kind: "all", style: "all" });
  });

  it("a view saved before 2026-12-08 (Sheets was a Styles entry) still opens: Sheets alone becomes the type", () => {
    expect(parseStockListView({ filter: { style: ":sheets" } }).filter).toMatchObject({ kind: "sheets", style: "all" });
    expect(parseStockListView({ filter: { style: [":sheets", "colored_wiggle"] } }).filter).toMatchObject({ kind: "all", style: "colored_wiggle" });
  });
});
