// svg_builder_style_set.test.ts — the builder's "Style set" layout (2026-11-30).
// A new artboard of such a template shows ONE icon in its different styles: the
// base line stroke first, then each registered style of the same icon, one per
// cell. Cells with no style left stay empty; a small grid takes only what fits.
// Which styles are used is a multi-choice kept in the prefs ("all", one, several).
import { describe, expect, it } from "vitest";
import { applyPresetConfig, applyPresetLayoutOnly, DEFAULT_CONFIG, LAYOUT_PRESETS, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { styleSetIds } from "../src/lib/svgBuilder/styleset";
import { parseBuilderPrefs } from "../src/svgBuilder/prefsstore";

const ids = (...list: string[]) => list.map((id) => ({ id }));
const LIB = ids("apple", "apple~bold_geometric", "apple~colored_wiggle", "pear", "pear~colored_wiggle", "plum");
const first = () => 0;

describe("styleSetIds — one icon in its styles", () => {
  it("base first, then its styles by name; the cells left over stay empty", () => {
    expect(styleSetIds({ assets: LIB, want: "all", capacity: 4, rand: first })).toEqual(["apple", "apple~bold_geometric", "apple~colored_wiggle"]);
  });

  it("a grid of two cells takes only two", () => {
    expect(styleSetIds({ assets: LIB, want: "all", capacity: 2, rand: first })).toEqual(["apple", "apple~bold_geometric"]);
  });

  it("only the checked styles are used — the others are ignored", () => {
    expect(styleSetIds({ assets: LIB, want: ["base", "colored_wiggle"], capacity: 4, rand: first })).toEqual(["apple", "apple~colored_wiggle"]);
    expect(styleSetIds({ assets: LIB, want: "bold_geometric", capacity: 4, rand: first })).toEqual(["apple~bold_geometric"]);
  });

  it("picks among the icons that have the most of the wanted styles", () => {
    const last = () => 0.999;
    expect(styleSetIds({ assets: LIB, want: "all", capacity: 4, rand: last })[0]).toBe("apple"); // only apple has all three
    expect(styleSetIds({ assets: LIB, want: ["base", "colored_wiggle"], capacity: 4, rand: last })).toEqual(["pear", "pear~colored_wiggle"]);
  });

  it("excluded icons are never used; nothing fitting = nothing placed", () => {
    expect(styleSetIds({ assets: LIB, want: "all", capacity: 4, rand: first, excluded: ["apple~bold_geometric"] })).toEqual(["apple", "apple~colored_wiggle"]);
    expect(styleSetIds({ assets: ids("plum"), want: "colored_wiggle", capacity: 4, rand: first })).toEqual([]);
    expect(styleSetIds({ assets: LIB, want: "all", capacity: 0, rand: first })).toEqual([]);
  });
});

describe("the layout", () => {
  it("is one of the layout buttons and marks the grid as a style set", () => {
    expect(LAYOUT_PRESETS.map((p) => p.id)).toContain("styles");
    const config = applyPresetConfig(DEFAULT_CONFIG, "styles");
    expect(config.grid.styleSet).toBe(true);
    expect(config.banner.position).toBe("none");
    expect(DEFAULT_CONFIG.grid.styleSet).toBe(false);
    expect(applyPresetConfig(config, "plain").grid.styleSet).toBe(false);
  });

  it("on an open template it switches the style set on, keeping the grid; another layout switches it off", () => {
    const open = parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } });
    const on = applyPresetLayoutOnly(open, "styles");
    expect(on.grid).toMatchObject({ styleSet: true, columns: 4, rows: 1 });
    expect(applyPresetLayoutOnly(on, "plain").grid.styleSet).toBe(false);
  });

  it("is read back strictly", () => {
    expect(parseSheetConfig({ grid: { styleSet: true } }).grid.styleSet).toBe(true);
    expect(parseSheetConfig({ grid: { styleSet: "yes" } }).grid.styleSet).toBe(false);
  });
});

describe("the chosen styles", () => {
  it("are remembered, validated on read; default all", () => {
    expect(parseBuilderPrefs({}).setStyles).toBe("all");
    expect(parseBuilderPrefs({ setStyles: ["base", "bold_geometric"] }).setStyles).toEqual(["base", "bold_geometric"]);
    expect(parseBuilderPrefs({ setStyles: 7 }).setStyles).toBe("all");
    expect(parseBuilderPrefs({ layout: "styles" }).layout).toBe("styles");
  });
});
