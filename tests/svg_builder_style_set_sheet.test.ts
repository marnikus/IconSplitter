// svg_builder_style_set_sheet.test.ts — a "Style set" sheet stays a style set
// (2026-11-30, user report: "after reshuffle or any other button … always all
// cells fill with the same object in different styles and no other icons").
// Reshuffle draws ANOTHER icon and shows it in its styles; a library click shows
// the clicked icon's styles; a grid change, the first placement and the artboard ×
// never bring in a different icon; switching the layout on fills the sheet at once.
import { describe, expect, it } from "vitest";
import { applyPresetLayoutOnly, DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { DEFAULT_SELECTION_RECIPE } from "../src/lib/svgBuilder/selection";
import { isEmptySlot } from "../src/lib/svgBuilder/slots";
import { styleSetIds } from "../src/lib/svgBuilder/styleset";
import type { SheetConfig } from "../src/lib/svgBuilder/types";
import { configActions } from "../src/svgBuilder/actions/config";
import { selectionActions } from "../src/svgBuilder/actions/selection";
import { DEFAULT_BUILDER_LIST_VIEW } from "../src/svgBuilder/listview";
import type { BuilderActionContext } from "../src/svgBuilder/actiontypes";
import { DEFAULT_BUILDER_PREFS } from "../src/svgBuilder/prefsstore";

const IDS = ["apple", "apple~bold_geometric", "apple~colored_wiggle", "pear", "pear~bold_geometric", "pear~colored_wiggle", "plum"];
const asset = (id: string) => ({ id, label: id, category: "food", tags: ["approved"], svgPath: `${id}.svg` });
const STYLE_SET = applyPresetLayoutOnly(DEFAULT_CONFIG, "styles");
const grid = (config: SheetConfig, columns: number): SheetConfig => ({ ...config, grid: { ...config.grid, columns, rows: 1 } });

function fakeCtx(config: SheetConfig, placed: string[], more: Record<string, unknown> = {}) {
  const assets = IDS.map(asset);
  const model: Record<string, unknown> = { config, seed: 1, lockedIds: [], excludedIds: [], artboards: [], templates: [], libraryRepo: null, listView: DEFAULT_BUILDER_LIST_VIEW,
    recipe: { ...DEFAULT_SELECTION_RECIPE, mode: "random" }, prefs: DEFAULT_BUILDER_PREFS, editingArtboardId: "a1", editingTemplateId: null, ...more };
  const state = { placed, said: [] as string[] };
  const ctx = {
    get model() { return model; }, assets, pickable: assets, profiles: [], reference: { image: null }, scoreOf: () => null,
    get placedIds() { return state.placed; },
    get layout() { const g = (model.config as SheetConfig).grid; return { capacity: g.columns * g.rows }; },
    dispatch: (patch: Record<string, unknown>) => Object.assign(model, patch),
    say: (m: string) => { state.said.push(m); }, hist: undefined,
    setChecked: (next: { checked: string[] }) => { state.placed = next.checked; },
    setCheckedQuiet: (ids: readonly string[]) => { state.placed = [...ids]; },
  } as unknown as BuilderActionContext;
  return { ctx, model, state };
}

const real = (ids: readonly string[]) => ids.filter((id) => !isEmptySlot(id));
const bases = (ids: readonly string[]) => [...new Set(real(ids).map((id) => id.split("~")[0]))];

describe("styleSetIds — a named icon, and another one", () => {
  const lib = IDS.map((id) => ({ id }));
  it("shows the styles of the icon asked for, whatever style of it was named", () => {
    expect(styleSetIds({ assets: lib, want: "all", capacity: 4, rand: () => 0, of: "pear~colored_wiggle" })).toEqual(["pear", "pear~bold_geometric", "pear~colored_wiggle"]);
    expect(styleSetIds({ assets: lib, want: "all", capacity: 4, rand: () => 0, of: "plum" })).toEqual(["plum"]);
  });

  it("draws another icon than the one on the sheet when one exists", () => {
    for (const r of [0, 0.5, 0.999]) expect(styleSetIds({ assets: lib, want: "all", capacity: 3, rand: () => r, avoid: "apple~bold_geometric" })[0]).toBe("pear");
    expect(styleSetIds({ assets: [{ id: "plum" }], want: "all", capacity: 3, rand: () => 0, avoid: "plum" })).toEqual(["plum"]);
  });
});

describe("a Style set sheet", () => {
  it("Reshuffle shows ANOTHER icon in its styles — never a mix of icons", () => {
    const { ctx, state, model } = fakeCtx(grid(STYLE_SET, 3), ["apple", "apple~bold_geometric", "apple~colored_wiggle"]);
    selectionActions(() => ctx).reshuffle();
    expect(state.placed).toEqual(["pear", "pear~bold_geometric", "pear~colored_wiggle"]);
    expect(model.seed).toBe(2);
    selectionActions(() => ctx).reshuffle();
    expect(state.placed).toEqual(["apple", "apple~bold_geometric", "apple~colored_wiggle"]);
  });

  it("Reshuffle uses only the styles checked in SET STYLES", () => {
    const prefs = { ...DEFAULT_BUILDER_PREFS, setStyles: ["base", "colored_wiggle"] };
    const { ctx, state } = fakeCtx(grid(STYLE_SET, 3), ["apple"], { prefs });
    selectionActions(() => ctx).reshuffle();
    expect(state.placed).toEqual(["pear", "pear~colored_wiggle"]);
  });

  it("a library click shows the clicked icon in its styles", () => {
    const { ctx, state } = fakeCtx(grid(STYLE_SET, 4), ["apple", "apple~bold_geometric"]);
    selectionActions(() => ctx).toggleAsset("pear~bold_geometric");
    expect(state.placed).toEqual(["pear", "pear~bold_geometric", "pear~colored_wiggle"]);
  });

  it("a bigger grid adds the icon's other styles, never another icon; an empty sheet starts as one icon", () => {
    const grown = fakeCtx(grid(STYLE_SET, 4), ["apple"]);
    selectionActions(() => grown.ctx).fitSelection();
    expect(grown.state.placed).toEqual(["apple", "apple~bold_geometric", "apple~colored_wiggle"]);
    const empty = fakeCtx(grid(STYLE_SET, 3), []);
    selectionActions(() => empty.ctx).autoPlace();
    expect(bases(empty.state.placed)).toHaveLength(1);
    expect(real(empty.state.placed)).toHaveLength(3);
  });

  it("the artboard × leaves the cell empty instead of drawing another icon", () => {
    const { ctx, state } = fakeCtx(grid(STYLE_SET, 3), ["apple", "apple~bold_geometric", "apple~colored_wiggle"]);
    selectionActions(() => ctx).excludeAsset("apple~bold_geometric");
    expect(real(state.placed)).toEqual(["apple", "apple~colored_wiggle"]);
    expect(state.placed).toHaveLength(3);
  });

  it("switching the layout on turns the sheet into its first icon's styles at once", () => {
    const { ctx, state, model } = fakeCtx(grid(DEFAULT_CONFIG, 3), ["pear", "plum", "apple"]);
    configActions(() => ctx).applyLayoutPreset("styles");
    expect((model.config as SheetConfig).grid.styleSet).toBe(true);
    expect(state.placed).toEqual(["pear", "pear~bold_geometric", "pear~colored_wiggle"]);
  });
});

describe("an ordinary sheet is untouched", () => {
  it("Reshuffle still mixes icons", () => {
    const { ctx, state } = fakeCtx(grid(DEFAULT_CONFIG, 3), ["apple"]);
    selectionActions(() => ctx).reshuffle();
    expect(state.placed).toHaveLength(3);
    expect(bases(state.placed).length).toBeGreaterThan(1);
  });
});
