// svg_builder_keep_icons.test.ts — a saved artboard NEVER loses its icons because
// of what the open folder holds (2026-11-30, user: "finished sheets saved in
// _artboard_sheets are not displayed with their icons"). On the user's disk 57
// sheet.json were emptied in one minute on 2026-11-26 and 51 more on 2026-11-30:
// every scan removed from every saved artboard the icons the scanned library did
// not have (another folder, a partial scan), and the emptied state was then
// written to sheet.json. Now an icon the library does not have right now stays
// on the artboard and in its files (it is just not drawn), and artboards that
// were emptied get their icons back from the icons' export records.
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import type { FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { presetJsonOf, resolveIcons } from "../src/lib/svgBuilder/presetjson";
import { restoredFromUsage } from "../src/lib/svgBuilder/restoreicons";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { isEmptySlot } from "../src/lib/svgBuilder/slots";
import type { BuilderIconAsset } from "../src/lib/svgBuilder/types";
import type { UsageRecord } from "../src/lib/svgBuilder/usage";
import { declineActions } from "../src/svgBuilder/actions/decline";
import { selectionActions } from "../src/svgBuilder/actions/selection";
import type { BuilderActionContext } from "../src/svgBuilder/actiontypes";
import { DEFAULT_BUILDER_PREFS } from "../src/svgBuilder/prefsstore";

const asset = (id: string) => ({ id, label: id, base: id, category: "c", tags: ["approved"], svgPath: `${id}.svg` }) as unknown as BuilderIconAsset;
const board = (id: string, placedIds: string[], more: Partial<FinalArtboard> = {}): FinalArtboard =>
  ({ id, templateId: "t1", name: id, title: "T", subtitle: "", heroIconId: null, placedIds, lockedIds: [], metadata: null, created: "", updated: "", exportedAt: null, countedIds: [], overrides: {}, captionTexts: {}, folder: null, ...more }) as FinalArtboard;
const real = (ids: readonly string[]) => ids.filter((id) => !isEmptySlot(id));

describe("a scan of another library", () => {
  it("leaves every saved artboard's icons as they are", () => {
    const artboards = [board("a1", ["apple", "pear"]), board("a2", ["plum"])];
    const model: Record<string, unknown> = { config: DEFAULT_CONFIG, seed: 1, lockedIds: [], excludedIds: [], artboards, templates: [],
      recipe: { ...DEFAULT_SELECTION_RECIPE, mode: "random" }, prefs: DEFAULT_BUILDER_PREFS, editingArtboardId: null, editingTemplateId: null };
    const assets = [asset("other1"), asset("other2")]; // the folder open now has none of them
    let placed: string[] = ["other1"];
    const ctx = { get model() { return model; }, assets, pickable: assets, profiles: [], reference: { image: null }, scoreOf: () => null, discovery: null,
      get placedIds() { return placed; }, layout: { capacity: 4 }, dispatch: (p: Record<string, unknown>) => Object.assign(model, p), say: () => undefined, hist: undefined,
      setChecked: () => undefined, setCheckedQuiet: (ids: readonly string[]) => { placed = [...ids]; } } as unknown as BuilderActionContext;
    selectionActions(() => ctx).autoPlace();
    expect((model.artboards as FinalArtboard[]).map((a) => a.placedIds)).toEqual([["apple", "pear"], ["plum"]]);
  });

  it("the open artboard's stage keeps icons the library does not have right now", () => {
    const open = board("a1", ["apple", "ghost"]);
    const model: Record<string, unknown> = { config: DEFAULT_CONFIG, seed: 1, lockedIds: [], excludedIds: [], artboards: [open], templates: [],
      recipe: { ...DEFAULT_SELECTION_RECIPE, mode: "random" }, prefs: DEFAULT_BUILDER_PREFS, editingArtboardId: "a1", editingTemplateId: null };
    const assets = [asset("apple")];
    let placed: string[] = ["apple", "ghost"];
    const ctx = { get model() { return model; }, assets, pickable: assets, profiles: [], reference: { image: null }, scoreOf: () => null, discovery: null,
      get placedIds() { return placed; }, layout: { capacity: 4 }, dispatch: (p: Record<string, unknown>) => Object.assign(model, p), say: () => undefined, hist: undefined,
      setChecked: () => undefined, setCheckedQuiet: (ids: readonly string[]) => { placed = [...ids]; } } as unknown as BuilderActionContext;
    selectionActions(() => ctx).autoPlace();
    expect(placed).toEqual(["apple", "ghost"]);
  });
});

// 2026-12-26: on 🗄 Database one 🗑 took from EVERY artboard all icons the database did not have — the user's 611
// artboards were made from a folder that was never imported, so one decline would have emptied every one of them.
const NONE = { checked: [], active: null, anchor: null };
describe("one declined icon", () => {
  it("is noted on its own artboards only (2026-12-26): icons the library does not have right now are not deleted", () => {
    const model: Record<string, unknown> = { config: DEFAULT_CONFIG, lockedIds: [], excludedIds: [], templates: [], templateSel: NONE, artboardSel: NONE, editingTemplateId: null, editingArtboardId: null,
      artboards: [board("a1", ["ghost1", "ghost2"]), board("a2", ["apple", "ghost3"], { lockedIds: ["ghost3", "apple"] })] };
    const discovery = { assets: [asset("apple"), asset("pear")], rows: [] };
    const ctx = { get model() { return model; }, discovery, assets: discovery.assets, placedIds: ["pear"], scanRefs: { scanKey: { current: "k" } },
      dispatch: (p: Record<string, unknown>) => Object.assign(model, p), setCheckedQuiet: () => undefined } as unknown as BuilderActionContext;
    declineActions(() => ctx).dropAssets(["apple"]);
    const [a1, a2] = model.artboards as FinalArtboard[];
    expect(a1.placedIds).toEqual(["ghost1", "ghost2"]);
    expect(a1.lost).toBeUndefined();
    expect(a2.placedIds).toEqual(["apple", "ghost3"]);
    expect(Object.keys(a2.lost ?? {})).toEqual(["apple"]);
    expect(a2.lockedIds).toEqual(["ghost3"]);
  });
});

describe("sheet.json", () => {
  const input = { name: "S", config: DEFAULT_CONFIG, lockedIds: [], seed: 1, recipe: DEFAULT_SELECTION_RECIPE, metadata: null };
  it("an icon the library does not have is written by its id, never dropped", () => {
    const json = presetJsonOf({ ...input, placedIds: ["apple", "ghost", "pear"], assets: [asset("apple"), asset("pear")] });
    expect(json.icons).toEqual([{ name: "apple", id: "apple" }, { id: "ghost" }, { name: "pear", id: "pear" }]);
  });

  it("and read back by its id: its cell is not emptied (it is reported as not in the library)", () => {
    const read = resolveIcons([{ name: "apple", id: "apple" }, { id: "ghost" }, { name: "nobody" }], [asset("apple")]);
    expect(read.ids[0]).toBe("apple");
    expect(read.ids[1]).toBe("ghost");
    expect(isEmptySlot(read.ids[2])).toBe(true); // a name alone that matches nothing has no id to keep
    expect(read.unresolved).toHaveLength(2);
  });
});

describe("emptied artboards get their icons back from the export records", () => {
  const usage = (id: string, artboards: string[]): [string, UsageRecord] =>
    [id, { v: 1, id, svgPath: `${id}.svg`, used: artboards.length, last: null, history: artboards.map((a) => ({ at: "2026-11-23T19:46:52.965Z", artboard: `${a} Some name — #1` })) }];
  const records = new Map([usage("apple", ["a1"]), usage("pear", ["a1", "a2"]), usage("plum", ["a9"])]);

  it("an artboard with no icon left is refilled with the icons exported on it", () => {
    const out = restoredFromUsage([board("a1", ["~empty:0", "~empty:1", "~empty:2"]), board("a2", [])], records);
    expect(real(out.artboards[0].placedIds).sort()).toEqual(["apple", "pear"]);
    expect(out.artboards[0].placedIds).toHaveLength(3); // its cells stay
    expect(real(out.artboards[1].placedIds)).toEqual(["pear"]);
    expect(out.restored).toBe(2);
  });

  it("an artboard that still has an icon, or has no record, is left alone (the same object)", () => {
    const kept = board("a1", ["apple", "~empty:0"]), unknown = board("zz", []);
    const out = restoredFromUsage([kept, unknown], records);
    expect(out.artboards[0]).toBe(kept);
    expect(out.artboards[1]).toBe(unknown);
    expect(out.restored).toBe(0);
  });
});
