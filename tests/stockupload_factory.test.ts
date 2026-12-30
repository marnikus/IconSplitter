// stockupload_factory.test.ts — the UPLOAD FACTORY (2026-12-22, user: "several chains of upload… create own sequence
// factory… not Adobe uploaded — single icons — line stroke — 15 random, then … colored wiggle — 10 random, then …
// sheets — line stroke — 40… save it with a name… for each stock separately… repeat by one button";
// docs/current/sor/stock-upload-factory.md). Here: what a saved factory is, how two copies join, and what its lines draw.
import { describe, expect, it } from "vitest";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE, SHUTTERSTOCK_PRESET } from "../src/lib/stockupload/presets";
import type { StockFtpPreset, StockPresetState } from "../src/lib/stockupload/types";
import { planFactory, stockPool, type FactorySource } from "../src/stockupload/factorydraw";
import {
  copyFactory, draftProblem, EMPTY_FACTORIES, factoriesOf, lineText, mergeFactories, newFactory, newFactoryLine, parseFactories,
  withFactory, withoutFactory, type FactoryLine, type UploadFactory,
} from "../src/stockupload/factorymodel";
import { ALL_STOCK_FILTER, type StockListFilter } from "../src/stockupload/rowlist";
import { badgesOn, packages, packageOf } from "./helpers/factoryitems";

const line = (count: number, filter: Partial<StockListFilter> = {}): FactoryLine => ({ id: `l${count}-${JSON.stringify(filter)}`, count, filter: { ...ALL_STOCK_FILTER, ...filter } });
const factory = (lines: FactoryLine[], over: Partial<UploadFactory> = {}): UploadFactory =>
  ({ id: "f1", stockId: "adobe-stock", name: "Adobe daily", lines, updatedAt: "2026-12-22T10:00:00.000Z", ...over });

/** The user's own three lines. */
const DAILY = factory([line(15, { kind: "single", style: "base" }), line(10, { kind: "single", style: "colored_wiggle" }), line(40, { kind: "sheets", style: "base" })]);
const STOCKED = [...packages("line", 30), ...packages("wiggle", 20, { style: "colored_wiggle" }), ...packages("sheet", 50, { sheet: true }), ...packages("wsheet", 5, { sheet: true, style: "colored_wiggle" })];

function source(over: Partial<FactorySource> = {}): FactorySource {
  return { items: STOCKED, presetState: DEFAULT_STOCK_STATE, rowBadges: badgesOn({}), combine: false, ...over };
}
const plan = (f: UploadFactory, src: FactorySource = source(), stock: StockFtpPreset = ADOBE_STOCK_PRESET, rng?: () => number) => planFactory(f, stockPool(stock, src), rng);
const idsOf = (p: ReturnType<typeof plan>) => p.lines.map((l) => l.plan.selectedRows.map((r) => r.id));

describe("the lines of a factory draw what will be sent", () => {
  it("the user's chain: 15 single line-stroke, 10 single colored-wiggle, 40 line-stroke sheets — in that order", () => {
    const p = plan(DAILY);
    const [singles, wiggles, sheets] = idsOf(p);
    expect([singles.length, wiggles.length, sheets.length]).toEqual([15, 10, 40]);
    expect(singles.every((id) => id.startsWith("line-"))).toBe(true);
    expect(wiggles.every((id) => id.startsWith("wiggle-"))).toBe(true);
    expect(sheets.every((id) => id.startsWith("sheet-"))).toBe(true);
    expect(p.lines.map((l) => l.ready)).toEqual([30, 20, 50]);
    expect([p.icons, p.files, p.problem]).toEqual([65, 130, null]); // JPEG + EPS each, only to this stock
    expect(p.lines.every((l) => l.plan.targets.map((t) => t.id).join() === "adobe-stock")).toBe(true);
  });

  it("the icons of a second attempt go before the others, in the line they belong to (user, 2026-12-30: 'to upload next time')", () => {
    const p = plan(DAILY, source({ first: new Set(["line-29", "line-7", "wiggle-3~colored_wiggle", "not-listed"]) }));
    expect(idsOf(p).map((ids) => ids.filter((id) => ["line-29", "line-7", "wiggle-3~colored_wiggle"].includes(id)).sort())).toEqual([["line-29", "line-7"], ["wiggle-3~colored_wiggle"], []]);
    expect(p.lines.map((l) => [l.icons, l.again])).toEqual([[15, 2], [10, 1], [40, 0]]);
    expect(plan(factory([line(1, { kind: "single", style: "base" })]), source({ first: new Set(["line-7"]) })).lines[0].plan.selectedRows.map((r) => r.id)).toEqual(["line-7"]);
  });

  it("draws at random, not the first ones of the list", () => {
    const first = idsOf(plan(DAILY, source(), ADOBE_STOCK_PRESET, () => 0))[0];
    const last = idsOf(plan(DAILY, source(), ADOBE_STOCK_PRESET, () => 0.999))[0];
    expect(first).not.toEqual(last);
  });

  it("never draws what is already on this stock — so the next run takes other icons; another stock's badge does not matter", () => {
    const done = idsOf(plan(DAILY)).flat();
    const again = plan(DAILY, source({ rowBadges: badgesOn(Object.fromEntries(done.map((id) => [id, ["adobe-stock"]]))) }));
    expect(idsOf(again).flat().filter((id) => done.includes(id))).toEqual([]);
    expect(again.lines.map((l) => [l.ready, l.icons])).toEqual([[15, 15], [10, 10], [10, 10]]); // 40 sheets wanted, 10 left
    const elsewhere = plan(DAILY, source({ rowBadges: badgesOn(Object.fromEntries(done.map((id) => [id, ["shutterstock"]]))) }));
    expect(elsewhere.lines.map((l) => l.ready)).toEqual([30, 20, 50]);
  });

  it("knows a custom stock's badge even when it was made earlier under its own id (same name)", () => {
    const own: StockFtpPreset = { ...SHUTTERSTOCK_PRESET, id: "custom-7", name: "Dreamstime", template: "custom", host: "ftp.dreamstime.test" };
    const presetState: StockPresetState = { ...DEFAULT_STOCK_STATE, presets: [...DEFAULT_STOCK_STATE.presets, own] };
    const badges = badgesOn({ "line-0": ["rb1"], "line-1": ["custom-7"] });
    badges.catalog = [...badges.catalog, { id: "rb1", name: "Dreamstime", color: "#745cff" }];
    const p = plan(factory([line(99, { kind: "single", style: "base" })], { stockId: "custom-7" }), source({ presetState, rowBadges: badges }), own);
    expect(idsOf(p)[0]).toHaveLength(28);
    expect(idsOf(p)[0]).not.toContain("line-0");
  });

  it("draws only from what can really go — renamed, accepted metadata, a wanted file — and says what was left out", () => {
    const items = [...packages("ok", 3), packageOf("plain", { renamed: false }), packageOf("blank", { metadata: false }), packageOf("nofile", { jpg: false, eps: false })];
    const p = plan(factory([line(5)]), source({ items }));
    expect(p.lines[0]).toMatchObject({ ready: 3, icons: 3, notRenamed: 1, noMetadata: 1, noFile: 1 });
    expect(idsOf(p)[0].sort()).toEqual(["ok-0", "ok-1", "ok-2"]);
  });

  it("a line never takes an icon an earlier line took", () => {
    const p = plan(factory([line(20, { kind: "single", style: "base" }), line(20, { kind: "single" })]));
    const all = idsOf(p).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(p.lines[1]).toMatchObject({ ready: 30, icons: 20, taken: 20 }); // 50 singles, 20 taken above
  });

  it("a count of 1 draws one icon", () => {
    expect(idsOf(plan(factory([line(1, { kind: "single" })])))[0]).toHaveLength(1);
  });

  it("the stock's own formats and title choice (Stocks preset) are used, not another stock's", () => {
    const presetState: StockPresetState = { ...DEFAULT_STOCK_STATE, targetOptions: { "adobe-stock": { formats: { raster: false, svg: false, eps: true, zip: false }, combineTitleDescription: true } } };
    const p = plan(DAILY, source({ presetState }));
    expect(p.files).toBe(65);
    expect(p.formats).toEqual(["eps"]);
    expect(p.lines[0].plan.combineTitleDescription).toBe(true);
  });

  it("says why nothing can be sent", () => {
    const none = { raster: false, svg: false, eps: false, zip: false };
    expect(plan(DAILY, source({ items: [] })).problem).toMatch(/open a folder/i);
    expect(plan(DAILY, source({ rowBadges: badgesOn(Object.fromEntries(STOCKED.map((i) => [i.id, ["adobe-stock"]]))) })).problem).toMatch(/already on Adobe Stock/);
    expect(plan(DAILY, source({ presetState: { ...DEFAULT_STOCK_STATE, formats: none } })).problem).toMatch(/file format/);
    expect(plan(DAILY, source(), { ...ADOBE_STOCK_PRESET, host: "" }).problem).toMatch(/no FTP host/);
    expect(plan(factory([line(3, { search: "no such icon" })])).problem).toMatch(/No line has an icon/);
  });
});

describe("a saved factory", () => {
  const state = withFactory(EMPTY_FACTORIES, DAILY);

  it("belongs to one stock, and reads back as it was saved — filters inverted included", () => {
    const kept = withFactory(state, factory([line(7, { badge: { not: ["getty-images"] }, search: "cat", format: "eps", style: ["base", "flat_color"] })], { id: "f2", stockId: "shutterstock", name: "Shutter" }));
    const read = parseFactories(JSON.stringify(kept));
    expect(read).toEqual(kept);
    expect(factoriesOf(read, "adobe-stock").map((f) => f.name)).toEqual(["Adobe daily"]);
    expect(factoriesOf(read, "shutterstock").map((f) => f.name)).toEqual(["Shutter"]);
  });

  // 2026-12-29: a line is drawn from at every run; a Created range taken from the list ("＋ Add current filter") would
  // keep one week's days forever, with no control to see or change it on the line — a line never keeps one.
  it("a line never keeps the list's Created range, made or read back", () => {
    const made = newFactoryLine({ ...ALL_STOCK_FILTER, created: { from: "2026-12-20", to: "2026-12-28" } });
    expect(made.filter.created).toEqual({ from: null, to: null });
    const stored = withFactory(EMPTY_FACTORIES, factory([{ id: "l1", count: 3, filter: { ...ALL_STOCK_FILTER, created: { from: "2026-12-20", to: null } } }]));
    expect(parseFactories(JSON.stringify(stored)).factories[0].lines[0].filter.created).toEqual({ from: null, to: null });
  });

  it("drops what cannot be a factory, and keeps the good ones (never a line of 0 = everything)", () => {
    const raw = { v: 1, removed: { gone: "2026-12-22T00:00:00.000Z", bad: 7 }, factories: [
      DAILY, { ...DAILY, id: "" }, { ...DAILY, id: "x", lines: [] }, { ...DAILY, id: "y", name: "  " }, "junk",
      { ...DAILY, id: "z", lines: [{ id: "a", count: 0, filter: {} }, { id: "b", count: 2.9, filter: { kind: "nonsense", style: "base" } }] },
    ] };
    const read = parseFactories(JSON.stringify(raw));
    expect(read.factories.map((f) => f.id)).toEqual(["f1", "z"]);
    expect(read.factories[1].lines).toEqual([{ id: "b", count: 2, filter: { ...ALL_STOCK_FILTER, style: "base" } }]);
    expect(read.removed).toEqual({ gone: "2026-12-22T00:00:00.000Z" });
    for (const bad of [null, "", "{", "[]", '{"v":9}']) expect(parseFactories(bad)).toEqual(EMPTY_FACTORIES);
  });

  it("saving again replaces it in place; removing leaves a mark", () => {
    const edited = withFactory(withFactory(state, { ...DAILY, id: "f2", name: "Second" }), { ...DAILY, name: "Renamed" });
    expect(edited.factories.map((f) => f.name)).toEqual(["Renamed", "Second"]);
    const without = withoutFactory(edited, "f1", "2026-12-23T00:00:00.000Z");
    expect(without.factories.map((f) => f.id)).toEqual(["f2"]);
    expect(without.removed).toEqual({ f1: "2026-12-23T00:00:00.000Z" });
    expect(withFactory(without, DAILY).removed).toEqual({}); // put back (Undo)
  });

  it("two copies join: the later edit of each, and a removal is not brought back by an older copy", () => {
    const older = withFactory(EMPTY_FACTORIES, DAILY);
    const newer = withFactory(EMPTY_FACTORIES, { ...DAILY, name: "Newer", updatedAt: "2026-12-22T12:00:00.000Z" });
    const other = withFactory(older, { ...DAILY, id: "f2", name: "Other" });
    for (const [a, b] of [[newer, other], [other, newer]]) expect(mergeFactories(a, b).factories.map((f) => f.name).sort()).toEqual(["Newer", "Other"]);
    const removed = withoutFactory(older, "f1", "2026-12-22T11:00:00.000Z");
    for (const [a, b] of [[removed, older], [older, removed]]) expect(mergeFactories(a, b)).toEqual({ v: 1, factories: [], removed: { f1: "2026-12-22T11:00:00.000Z" } });
    expect(mergeFactories(removed, newer).factories.map((f) => f.name)).toEqual(["Newer"]); // edited after it was removed elsewhere
  });

  it("is refused with the reason until it can run", () => {
    const base = newFactory("adobe-stock");
    expect(base.lines).toHaveLength(1);
    expect(draftProblem({ ...base, name: "  " }, state)).toMatch(/name/i);
    expect(draftProblem({ ...base, name: "adobe DAILY" }, state)).toMatch(/already/);
    expect(draftProblem({ ...base, name: "adobe daily", stockId: "shutterstock" }, state)).toBeNull(); // another stock may have the same name
    expect(draftProblem({ ...base, name: "A", lines: [] }, state)).toMatch(/line/);
    expect(draftProblem({ ...base, name: "A", lines: [line(0)] }, state)).toMatch(/Line 1.*how many/);
    expect(draftProblem(DAILY, state)).toBeNull(); // saving itself again
    const lines = (n: number) => Array.from({ length: n }, () => newFactoryLine());
    expect(draftProblem({ ...base, name: "A", lines: lines(50) }, state)).toBeNull();
    expect(draftProblem({ ...base, name: "A", lines: lines(51) }, state)).toMatch(/50 lines/); // the rest would be lost on the next read
  });

  it("a copy for another stock keeps the lines and the name; on the same stock it gets a free name", () => {
    const there = copyFactory(DAILY, "shutterstock", state);
    expect(there).toMatchObject({ stockId: "shutterstock", name: "Adobe daily" });
    expect(there.id).not.toBe(DAILY.id);
    expect(there.lines.map((l) => [l.count, l.filter])).toEqual(DAILY.lines.map((l) => [l.count, l.filter]));
    const here = copyFactory(DAILY, "adobe-stock", state);
    expect(here.name).toBe("Adobe daily 2");
    expect(copyFactory(DAILY, "adobe-stock", withFactory(state, here)).name).toBe("Adobe daily 3");
  });

  it("says in words what a line takes", () => {
    const catalog = badgesOn({}).catalog;
    expect(lineText(DAILY.lines[1], catalog)).toBe("Single icons · Colored wiggle");
    expect(lineText(newFactoryLine({ ...ALL_STOCK_FILTER, badge: { not: ["adobe-stock"] }, format: "eps", search: " cat " }), catalog)).toBe("All types · All styles · Badge: Not Adobe Stock · Has EPS · “cat”");
  });
});
