// @vitest-environment happy-dom
// svg_builder_style_paints.test.ts — each icon STYLE has its own colours
// (2026-11-30, user: "changing the colour of the fill or stroke of one style
// must have no impact on another style — style colours are independent").
// A colored icon's stroke colour, stroke width and fill colour are kept per
// style (`icons.styles`); the quick toolbar on an icon and the Customize panel
// edit the style of that icon only. A style with no colours of its own yet uses
// the sheet's old shared ones (configs saved before), never another style's.
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { cellGroupOf, clearSanitizedIcons } from "../src/lib/svgBuilder/svgAsset";
import { iconsForStyle, stylePaintOf, withStylePaint } from "../src/lib/svgBuilder/stylepaints";
import type { BuilderIconAsset, CellFrame } from "../src/lib/svgBuilder/types";
import { QUICK_SPECS, slotValue, specFor, withSlot } from "../src/svgBuilder/quickedit";

const icons = DEFAULT_CONFIG.icons;

describe("per-style paints", () => {
  it("changing one style's fill leaves every other style as it was", () => {
    const next = withStylePaint(icons, "bold_geometric", { fill: "#D1D5DB" });
    expect(stylePaintOf(next, "bold_geometric").fill).toBe("#D1D5DB");
    expect(stylePaintOf(next, "colored_wiggle").fill).toBe("");
    expect(iconsForStyle(next, "colored_wiggle").coloredFill).toBe("");
    expect(iconsForStyle(next, "bold_geometric").coloredFill).toBe("#D1D5DB");
  });

  it("a style without its own colours uses the sheet's old shared ones; its own replace them", () => {
    const old = { ...icons, coloredFill: "#111111", coloredStroke: "#222222" };
    expect(stylePaintOf(old, "colored_wiggle")).toEqual({ stroke: "#222222", fill: "#111111", width: 0 });
    const own = withStylePaint(old, "colored_wiggle", { stroke: "" });
    expect(stylePaintOf(own, "colored_wiggle")).toEqual({ stroke: "", fill: "#111111", width: 0 });
    expect(stylePaintOf(own, "bold_geometric").stroke).toBe("#222222");
  });

  it("is saved and read back strictly", () => {
    const raw = { ...DEFAULT_CONFIG, icons: { ...icons, styles: { colored_wiggle: { stroke: "#ff0000", fill: "nope", width: 3 }, "bad name!": { fill: "#000000" } } } };
    expect(parseSheetConfig(raw).icons.styles).toEqual({ colored_wiggle: { stroke: "#FF0000", fill: "", width: 3 } });
  });
});

describe("on the sheet", () => {
  const frame: CellFrame = { index: 0, x: 0, y: 0, size: 100, glyph: 100, captionY: 0, captionSize: 0 };
  const asset = (id: string) => ({ id, base: "x", suffix: "", label: "x", category: "c", tags: [], svgPath: `${id}.svg`, svgName: "x", version: 1, fingerprint: id, metaPath: "", approved: true }) as unknown as BuilderIconAsset;
  const code = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="#00FF00" x="1" y="1" width="8" height="8"/></svg>';
  it("a bold geometric icon takes its style's fill; a colored wiggle icon keeps its own", () => {
    clearSanitizedIcons();
    const style = withStylePaint(icons, "bold_geometric", { fill: "#D1D5DB" });
    const bold = cellGroupOf({ code, asset: asset("a~bold_geometric"), frame, style });
    const wiggle = cellGroupOf({ code, asset: asset("a~colored_wiggle"), frame: { ...frame, index: 1 }, style });
    expect(bold.ok && bold.html).toContain('fill="#D1D5DB"');
    expect(wiggle.ok && wiggle.html).toContain('fill="#00FF00"');
  });
});

describe("the quick toolbar edits the hovered icon's style", () => {
  it("its slots carry the style; reading and writing touch that style only", () => {
    const spec = specFor("styled", "bold_geometric");
    const config = withSlot(DEFAULT_CONFIG, spec.fill!, "#D1D5DB");
    expect(slotValue(config, spec.fill!)).toBe("#D1D5DB");
    expect(slotValue(config, specFor("styled", "colored_wiggle").fill!)).toBe("");
    expect(config.icons.coloredFill).toBe(""); // nothing shared changes
    expect(specFor("icon", "base")).toBe(QUICK_SPECS.icon);
  });
});
