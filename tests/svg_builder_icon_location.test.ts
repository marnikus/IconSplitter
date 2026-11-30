// svg_builder_icon_location.test.ts — 📂 on an icon of the artboard (2026-11-30):
// the icon's own SVG file shown in its folder in Explorer. The place is the
// opened folder's full path + the icon's relative SVG path; without the full
// path only the relative one is known (it is copied instead).
import { describe, expect, it } from "vitest";
import { iconPlaceOf } from "../src/svgBuilder/actions/location";

describe("iconPlaceOf", () => {
  it("joins the opened folder's path and the icon's SVG path, Windows style", () => {
    expect(iconPlaceOf(String.raw`F:\Stocks\icons`, "Picked/a_AI/split_01/_bold_geometric/a_05.svg")).toEqual({
      folder: String.raw`F:\Stocks\icons\Picked\a_AI\split_01\_bold_geometric`,
      file: String.raw`F:\Stocks\icons\Picked\a_AI\split_01\_bold_geometric\a_05.svg`,
    });
  });

  it("an icon in the opened folder itself", () => {
    expect(iconPlaceOf(String.raw`F:\icons`, "a.svg")).toEqual({ folder: String.raw`F:\icons`, file: String.raw`F:\icons\a.svg` });
  });

  it("no full path known: the relative place", () => {
    expect(iconPlaceOf("", "x/y/a.svg")).toEqual({ folder: "x/y", file: "x/y/a.svg" });
  });
});
