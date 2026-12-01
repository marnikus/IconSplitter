// svg_builder_banner_width.test.ts — banner text never leaves the banner's sides
// (2026-12-01, user: "text on banner never out the sides — resize it to the max
// possible size to be in the banner, plus some padding"). A long word in a narrow
// side banner ("CONSTRUCTION") used to be drawn wider than the banner. Now the
// title and the subtitle are each drawn at the user's size or, when a line would
// not fit, at the LARGEST size whose widest line fits the banner less a side
// padding — never bigger than the user's size, never below the size range.
import { describe, expect, it } from "vitest";
import { bannerMarkup } from "../src/lib/svgBuilder/banner";
import { SIDE_PAD_MIN, sidePadOf, widthFitted } from "../src/lib/svgBuilder/bannerwidth";
import { DEFAULT_CONFIG } from "../src/lib/svgBuilder/config";
import { inkBox } from "../src/lib/svgBuilder/measure";
import { titleStyle } from "../src/lib/svgBuilder/rebalance";
import { titleLines } from "../src/lib/svgBuilder/bannertext";
import type { Rect, SheetConfig } from "../src/lib/svgBuilder/types";

type Banner = SheetConfig["banner"];
const banner = (patch: Partial<Banner>): Banner => ({ ...DEFAULT_CONFIG.banner, position: "right", hero: false, divider: false, autoRebalance: false, textPadding: 0, ...patch });
const args = (b: Banner, box: Rect) => ({ banner: b, box, artboardWidth: 1000, title: b.title, subtitle: b.subtitle, hero: () => "", frame: box });
const widest = (b: Banner, box: Rect) => Math.max(...titleLines(args(b, box), true, b.titleSize).map((l) => inkBox(l, b.titleSize, titleStyle(b)).width));

describe("a side banner's title", () => {
  const box: Rect = { x: 700, y: 0, width: 250, height: 500 };

  it("a word wider than the banner is drawn smaller — inside the banner less the side padding", () => {
    const before = banner({ title: "CONSTRUCTION SITES", titleSize: 60 });
    expect(widest(before, box)).toBeGreaterThan(box.width); // the reported overflow
    const fitted = widthFitted(args(before, box), true).banner;
    expect(fitted.titleSize).toBeLessThan(60);
    expect(widest(fitted, box)).toBeLessThanOrEqual(box.width - 2 * sidePadOf(box.width));
    expect(sidePadOf(box.width)).toBeGreaterThanOrEqual(SIDE_PAD_MIN);
  });

  it("is the LARGEST size that fits: one pixel more would not", () => {
    const fitted = widthFitted(args(banner({ title: "CONSTRUCTION SITES", titleSize: 60 }), box), true).banner;
    const bigger = { ...fitted, titleSize: fitted.titleSize + 1 };
    expect(widest(bigger, box)).toBeGreaterThan(box.width - 2 * sidePadOf(box.width));
  });

  it("a title that fits keeps the user's size; the same banner object comes back", () => {
    const a = args(banner({ title: "ICONS", titleSize: 20 }), box);
    expect(widthFitted(a, true)).toBe(a);
  });

  it("the drawn banner uses the fitted size", () => {
    const b = banner({ title: "CONSTRUCTION SITES", titleSize: 60, subtitle: "" });
    const fitted = widthFitted(args(b, box), true).banner;
    const svg = bannerMarkup({ banner: b, box, artboardWidth: 1000, title: b.title, subtitle: "", hero: () => "" });
    expect(svg).toContain(`font-size="${fitted.titleSize}"`);
    expect(svg).not.toContain('font-size="60"');
  });
});

describe("the subtitle and a top banner", () => {
  it("a long subtitle word in a narrow side banner is fitted too", () => {
    const box: Rect = { x: 0, y: 0, width: 120, height: 500 };
    const fitted = widthFitted(args(banner({ title: "A", subtitle: "INFRASTRUCTURE", subtitleSize: 30 }), box), true).banner;
    expect(fitted.subtitleSize).toBeLessThan(30);
  });

  it("a top banner's title wider than the banner is drawn smaller", () => {
    const box: Rect = { x: 0, y: 0, width: 300, height: 90 };
    const b = banner({ position: "top", title: "CONSTRUCTION SITES AND EQUIPMENT", titleSize: 80, titleWidth: 5000, edgeSpread: false });
    expect(widthFitted(args(b, box), false).banner.titleSize).toBeLessThan(80);
  });
});
