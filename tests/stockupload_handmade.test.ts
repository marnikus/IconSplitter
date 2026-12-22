// @vitest-environment happy-dom
// "Created with AI" file by file (2026-12-23, user: "some files are uploaded
// without the mark created with AI, as it is done by hand"): what is remembered,
// Undo, and the names that go to the robot. In doubt a file counts as AI.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StockUploadBatch } from "../src/lib/stockupload/batchhistory";
import { planHandmade } from "../src/lib/stockupload/handmade";
import type { ExportedItem } from "../src/lib/stockupload/types";
import { applyEntry } from "../src/state/apply";
import { resetAppStore } from "../src/state/appstore";
import type { HistoryActions, NewEntry } from "../src/state/HistoryProvider";
import { markMadeWithAi } from "../src/stockupload/handmadeactions";
import { getHandmadeMarks, HANDMADE_KEY, loadHandmadeMarks, resetHandmadeMarks } from "../src/stockupload/handmadestore";

const item = (id: string, stem = id): ExportedItem => ({
  id, stem, exportDir: "export", recordPath: "export/export.json", missingRecorded: [],
  files: { eps: { fileName: `${stem}.eps`, relPath: `export/${stem}.eps` }, raster: { fileName: `${stem}.jpg`, relPath: `export/${stem}.jpg` } },
}) as unknown as ExportedItem;
const sent = (itemId: string, fileName: string, stockId = "adobe-stock"): StockUploadBatch => ({
  id: `${itemId}-run`, stockId, stockName: stockId, uploadedAt: "2026-12-20T10:00:00.000Z", uploadedCount: 1, failedCount: 0, cancelled: false,
  rootPath: "", files: [{ itemId, fileName, format: "eps", relPath: null, fullPath: null }],
});

let entries: NewEntry[];
let said: string[];
const hist = { push: (e: NewEntry) => { entries.push(e); }, pushGesture: vi.fn(), undo: vi.fn(), redo: vi.fn() } as unknown as HistoryActions;
const say = (text: string) => { said.push(text); };

beforeEach(() => {
  localStorage.clear();
  resetAppStore();
  resetHandmadeMarks();
  entries = [];
  said = [];
});

describe("the marks", () => {
  it("are kept over a reload, and every file without one is made with AI", () => {
    markMadeWithAi([item("a", "apple"), item("b", "pear")], false, { hist, say });
    resetHandmadeMarks(false);
    expect(getHandmadeMarks()).toEqual({ a: "apple", b: "pear" });
    markMadeWithAi([item("a", "apple")], true, { hist, say });
    expect(getHandmadeMarks()).toEqual({ b: "pear" });
    expect(said).toEqual([expect.stringMatching(/2 files.*by hand/), expect.stringMatching(/apple.*with AI/)]);
  });

  it("are one Undo step, which touches no other file", async () => {
    markMadeWithAi([item("a", "apple"), item("b", "pear")], false, { hist, say });
    markMadeWithAi([item("c", "plum")], false, { hist, say });
    expect(entries.map((e) => e.type)).toEqual(["stockHandmade", "stockHandmade"]);
    const [first] = entries;
    expect(await applyEntry(first as never, first.before)).toBe(true);
    expect(getHandmadeMarks()).toEqual({ c: "plum" });
    expect(await applyEntry(first as never, first.after)).toBe(true);
    expect(getHandmadeMarks()).toEqual({ a: "apple", b: "pear", c: "plum" });
    for (const bad of [null, [], { a: 7 }, {}]) expect(await applyEntry(first as never, bad)).toBe(false);
  });

  it("are not mixed up with JavaScript's own words", () => {
    markMadeWithAi([item("constructor"), item("toString")], false, { hist, say });
    expect(getHandmadeMarks()).toEqual({ constructor: "constructor", toString: "toString" });
    expect(entries[0].before).toEqual({ constructor: null, toString: null });
    expect(planHandmade({ a: "constructor" }, [item("a", "x"), item("constructor")], []).shared).toEqual([]);
    expect(planHandmade({ a: "constructor" }, [item("a", "constructor"), item("constructor")], []).shared).toEqual(["constructor"]);
  });

  it("answer a press that changes nothing, without an Undo step", () => {
    markMadeWithAi([item("a")], true, { hist, say });
    expect(entries).toEqual([]);
    expect(said).toHaveLength(1);
  });

  it("survive a damaged store and a mark set in another tab of the app", () => {
    localStorage.setItem(HANDMADE_KEY, '{"v":1,"items":{"a":"apple","b":7,"":"x","c":""}}');
    expect(loadHandmadeMarks()).toEqual({ a: "apple" });
    localStorage.setItem(HANDMADE_KEY, '{"v":1,"items":{"a":"apple","z":"other tab"}}');
    markMadeWithAi([item("b", "pear")], false, { hist, say });
    expect(getHandmadeMarks()).toEqual({ a: "apple", z: "other tab", b: "pear" });
    localStorage.setItem(HANDMADE_KEY, "{oops");
    expect(loadHandmadeMarks()).toEqual({});
  });

  it("say so when this browser cannot keep them", () => {
    const full = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    markMadeWithAi([item("a", "apple")], false, { hist, say });
    full.mockRestore();
    expect(said.at(-1)).toMatch(/storage/);
    expect(getHandmadeMarks()).toEqual({ a: "apple" });
  });
});

describe("the names for the robot", () => {
  it("are those of the list, of the upload history, and of a file that is not listed now", () => {
    const plan = planHandmade({ a: "apple", gone: "Old-Fig" }, [item("a", "Apple"), item("b", "pear")], [sent("a", "apple-first.eps"), sent("b", "pear.eps")]);
    expect([...plan.names].sort()).toEqual(["apple", "apple-first", "old-fig"]);
    expect(plan.files).toEqual(["Apple", "Old-Fig"]);
    expect(plan.shared).toEqual([]);
  });

  it("never include a name that a listed file made with AI has, or had when it was uploaded", () => {
    const plan = planHandmade({ a: "apple", b: "pear", c: "plum" }, [item("a", "apple"), item("b", "pear"), item("c", "plum"), item("x", "APPLE"), item("y", "new-name")], [sent("y", "pear.eps")]);
    expect(plan.names).toEqual(["plum"]);
    expect(plan.files).toEqual(["plum"]);
    expect(plan.shared).toEqual(["apple", "pear"]);
  });

  it("keep a year in front, and see that an AI file with one could be taken for an upload rank", () => {
    expect(planHandmade({ a: "2027-calendar" }, [item("a", "2027-calendar"), item("b", "2026-calendar")], []).names).toEqual(["2027-calendar"]);
    expect(planHandmade({ a: "calendar" }, [item("a", "calendar"), item("b", "2026-calendar")], [])).toMatchObject({ names: [], shared: ["calendar"] });
  });

  it("are none without marks", () => {
    expect(planHandmade({}, [item("a")], [sent("a", "a.eps")])).toEqual({ names: [], files: [], shared: [] });
  });
});
