// svg_builder_lost_icons.test.ts — an artboard with a deleted icon is not valid until it is fixed (2026-12-26, user: "if
// icon deleted but was in artboard this artboard not valid any more and not allowed to export itself or upload on stock
// until it fixed"): what the artboard remembers, when it is fixed, and which finished files stay back.
import { beforeEach, describe, expect, it } from "vitest";
import { newArtboard, parseArtboards, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { deletedOn, deletedSince, deletedWords, withFound, withLost } from "../src/lib/svgBuilder/losticons";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { splitByDeleted, withDeletedIcons, withSkippedDeleted } from "../src/lib/stockupload/deletedgate";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import { newFactoryLine } from "../src/stockupload/factorymodel";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { loadArtboards, saveArtboards } from "../src/svgBuilder/artboardstore";
import { builderOpened, followKeptArtboards } from "../src/svgBuilder/keptartboards";
import { lostSheets, resetLostSheets } from "../src/svgBuilder/lostsheets";
import { badgesOn, packageOf } from "./helpers/factoryitems";

const TEMPLATE = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "t", "tpl");
const board = (id: string, placedIds: string[], over: Partial<FinalArtboard> = {}): FinalArtboard => ({ ...newArtboard(TEMPLATE, [], { now: "t", id, placedIds }), ...over });
const T1 = "2026-12-26T10:00:00.000Z", T2 = "2026-12-26T11:00:00.000Z", T3 = "2026-12-26T12:00:00.000Z";
const gone = (...ids: string[]) => new Map(ids.map((id) => [id, id.toUpperCase()]));

describe("an artboard remembers the icon it lost", () => {
  it("keeps the cell under the icon's name, lets its lock and the banner's icon go, and touches no other artboard", () => {
    const a = board("a", ["p1", "x", "p2"], { lockedIds: ["x", "p1"], heroIconId: "x" }), b = board("b", ["p1"]);
    const [one, two] = withLost([a, b], gone("x"), T1);
    expect(one).toMatchObject({ placedIds: ["p1", "x", "p2"], lockedIds: ["p1"], heroIconId: null, lost: { x: { label: "X", at: T1 } } });
    expect(two).toBe(b);
    expect(deletedOn(one).map((l) => l.label)).toEqual(["X"]);
    expect(withLost([one], gone("x"), T2)[0]).toBe(one); // said again (the database's list at every start): nothing new
  });

  it("is fixed when another icon takes the cell — or when the icon is approved again", () => {
    const [a] = withLost([board("a", ["p1", "x"])], gone("x"), T1);
    expect(deletedOn({ ...a, placedIds: ["p1", "p9"] })).toEqual([]);
    const [back] = withFound([a], (id) => id === "x");
    expect(back.lost).toBeUndefined();
    expect(back.placedIds).toEqual(["p1", "x"]);
    expect(withFound([a], () => false)[0]).toBe(a);
  });

  it("its finished files stay back until they are made again: made before the icon went, they still show it", () => {
    const [a] = withLost([board("a", ["p1", "x"])], gone("x"), T2);
    expect(deletedSince(a, T3).map((l) => l.label)).toEqual(["X"]); // still on it, whenever they were made
    const fixed = { ...a, placedIds: ["p1", "p9"] };
    expect(deletedSince(fixed, T1).map((l) => l.label)).toEqual(["X"]);
    expect(deletedSince(fixed, T3)).toEqual([]);
    // only the banner had it: the artboard is fine at once (its first icon stands there), the old files are not
    const [hero] = withLost([board("h", ["p1"], { heroIconId: "x" })], gone("x"), T2);
    expect([deletedOn(hero).length, deletedSince(hero, T1).length, deletedSince(hero, T3).length]).toEqual([0, 1, 0]);
  });

  it("is saved with the artboard; junk is dropped", () => {
    const [a] = withLost([board("a", ["x"])], gone("x"), T1);
    expect(parseArtboards(JSON.parse(JSON.stringify([a])))[0].lost).toEqual(a.lost);
    expect(parseArtboards([{ ...board("a", ["x"]), lost: { x: 7, y: { label: 1 }, z: { label: "Z", at: "nonsense" } } }])[0].lost).toBeUndefined();
    expect("lost" in parseArtboards([board("b", [])])[0]).toBe(false);
  });

  it("names them", () => {
    expect(deletedWords(["Apple"])).toBe("“Apple”");
    expect(deletedWords(["Apple", ""])).toBe("“Apple” and an icon");
    expect(deletedWords(["A", "B", "C", "D"])).toBe("“A”, “B” and 2 more");
  });
});

describe("the kept artboards while the builder is not open", () => {
  beforeEach(() => { localStorage.clear(); resetLostSheets(); });
  const kept = () => loadArtboards(null);

  it("a decision in another tab is noted on them, and taken back with an approval", () => {
    saveArtboards([board("a", ["x", "p1"]), board("b", ["p1"])]);
    followKeptArtboards([{ id: "x", review: "declined", at: { handleKey: "k", metaPath: "food/big_apple_AI.svg.json" } }]);
    expect(kept().map((a) => deletedOn(a).map((l) => l.label))).toEqual([["big_apple_AI"], []]);
    expect([...lostSheets().keys()]).toEqual(["a"]);
    followKeptArtboards([{ id: "x", review: "approved" }]);
    expect(kept()[0].lost).toBeUndefined();
    expect(lostSheets().size).toBe(0);
  });

  it("an open builder does it itself", () => {
    saveArtboards([board("a", ["x"])]);
    const close = builderOpened();
    followKeptArtboards([{ id: "x", review: "declined" }]);
    expect(kept()[0].lost).toBeUndefined();
    close();
    followKeptArtboards([{ id: "x", review: "declined" }]);
    expect(deletedOn(kept()[0])).toHaveLength(1);
  });
});

describe("no upload of a sheet that shows a deleted icon", () => {
  const madeAt = (id: string, at: string, sheet = true) => { const i = packageOf(id, { sheet }); return { ...i, record: { ...i.record, timestamps: { committedAt: at } } as typeof i.record }; };
  const lost = new Map([["s1", withLost([board("s1", ["x"])], gone("x"), T2)[0]], ["s2", { ...withLost([board("s2", ["x"])], gone("x"), T2)[0], placedIds: ["p1"] }]]);
  const items = withDeletedIcons([madeAt("s1", T3), madeAt("s2", T1), madeAt("s3", T1), madeAt("icon", T1, false)], lost);

  it("marks the sheets, by their artboard and the time their files were made", () => {
    expect(items.map((i) => i.deletedIcons ?? null)).toEqual([["X"], ["X"], null, null]);
    expect(withDeletedIcons([madeAt("s2", T3)], lost)[0].deletedIcons).toBeUndefined(); // made again after the fix
    expect(withDeletedIcons(items, new Map()).some((i) => i.deletedIcons !== undefined)).toBe(false); // a mark does not stay
    const same = [madeAt("s3", T1)];
    expect(withDeletedIcons(same, new Map())).toBe(same);
  });

  it("⇪ Upload leaves them out and names them; a pick of only such rows does not start", () => {
    const ids = items.map((i) => i.id), split = splitByDeleted(items, ids);
    expect([split.uploadable, split.skipped.map((s) => [s.itemId, s.icons])]).toEqual([["s3", "icon"], [["s1", ["X"]], ["s2", ["X"]]]]);
    const plan = (checkedIds: string[]) => buildStockUploadPlan({ items, checkedIds, presets: [ADOBE_STOCK_PRESET], checkedTargets: [ADOBE_STOCK_PRESET.id], formats: DEFAULT_STOCK_STATE.formats });
    expect(withSkippedDeleted(plan(split.uploadable), split.skipped)).toMatchObject({ skippedDeleted: [{ itemId: "s1" }, { itemId: "s2" }], preflightErrors: [] });
    expect(withSkippedDeleted(plan([]), split.skipped).preflightErrors[0]).toMatch(/deleted icon/);
  });

  it("the factory and Auto upload draw none of them, and say how many", () => {
    const source = { items, presetState: DEFAULT_STOCK_STATE, rowBadges: badgesOn({}), combine: false };
    const lines = [{ ...newFactoryLine(), count: 10, filter: { ...ALL_STOCK_FILTER } }];
    const [line] = planFactory({ lines }, stockPool(ADOBE_STOCK_PRESET, source)).lines;
    expect([line.plan.selectedRows.map((r) => r.id).sort(), line.deletedIcon]).toEqual([["icon", "s3"], 2]);
  });
});
