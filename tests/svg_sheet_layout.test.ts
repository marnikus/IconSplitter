// svg_sheet_layout.test.ts — the small preview's pure rules (2026-12-24, docs/current/sor/svg-small-preview.md):
// which cell is where, what is on screen, where the arrow keys lead, where the toolbar goes, what is remembered.
import { beforeEach, describe, expect, it } from "vitest";
import { cellAt, cellsInView, fitZoom, scrollToCell, sheetLayout, sheetStroke, stepCell, toolbarSpot } from "../src/lib/svgsheet";
import { SVG_SHEET, SVG_SHEET_KEY } from "../src/svg/sheet/svgsheetstore";
import { readKey, writeKey } from "../src/state/safestorage";

const VIEW = { width: 1000, height: 600 };
const layout = (count: number, size = 48, gap = 16, view = VIEW) => sheetLayout(count, view, { size, gap });

describe("the sheet's grid", () => {
  it("fills the width with as many icons as fit, the same space on both sides", () => {
    const l = layout(100);
    expect(l.columns).toBe(15); // (1000 − 48 + 16) / 64
    expect(l.rows).toBe(7);
    const first = cellAt(l, 0), last = cellAt(l, 14);
    expect(first.x).toBe(1000 - (last.x + 48));
    expect(cellAt(l, 15)).toEqual({ x: first.x, y: first.y + 64 });
  });
  it("a smaller icon gives more columns; one wider than the view still gets its own", () => {
    expect(layout(100, 16, 8).columns).toBeGreaterThan(layout(100, 48, 8).columns);
    expect(layout(3, 256, 64, { width: 200, height: 100 })).toMatchObject({ columns: 1, rows: 3 });
  });
  it("covers the view even with few icons, and grows with many", () => {
    expect(layout(3)).toMatchObject({ width: 1000, height: 600 });
    expect(layout(1000).height).toBeGreaterThan(600);
  });
  it("only the rows on screen (and some around them) are drawn", () => {
    const l = layout(3000);
    const [from, to] = cellsInView(l, 3000, { top: 6400, height: 600 });
    expect(from % l.columns).toBe(0);
    expect(from).toBeLessThanOrEqual(100 * l.columns);
    expect(from).toBeGreaterThan(80 * l.columns);
    expect(to).toBeLessThan(130 * l.columns);
    expect(cellAt(l, to - 1).y).toBeGreaterThan(7000);
    expect(cellsInView(l, 3000, { top: 0, height: 0 })).toEqual([0, 3000]); // no layout to measure: everything
  });
  it("Fit shows the whole sheet and never enlarges it", () => {
    const l = layout(1000);
    expect(l.height * fitZoom(l, VIEW)).toBeLessThanOrEqual(600);
    expect(fitZoom(layout(3), VIEW)).toBe(1);
  });
});

describe("arrow keys", () => {
  it("← → one icon, ↑ ↓ one line; no wrapping, a short last line is reached at its end", () => {
    expect(stepCell(20, 6, 7, "ArrowRight")).toBe(8);
    expect(stepCell(20, 6, 7, "ArrowLeft")).toBe(6);
    expect(stepCell(20, 6, 7, "ArrowDown")).toBe(13);
    expect(stepCell(20, 6, 7, "ArrowUp")).toBe(1);
    expect(stepCell(20, 6, 3, "ArrowUp")).toBe(3);
    expect(stepCell(20, 6, 17, "ArrowDown")).toBe(19);
    expect(stepCell(20, 6, 19, "ArrowRight")).toBe(19);
    expect(stepCell(20, 6, 0, "ArrowLeft")).toBe(0);
  });
  it("nothing active yet: the first icon", () => expect(stepCell(20, 6, -1, "ArrowDown")).toBe(0));
  it("an icon outside the view is scrolled to, one inside moves nothing", () => {
    const view = { left: 0, top: 0, width: 500, height: 300 };
    expect(scrollToCell({ x: 40, y: 40, width: 48, height: 48 }, view)).toEqual({ left: 0, top: 0 });
    expect(scrollToCell({ x: 40, y: 400, width: 48, height: 48 }, view).top).toBeGreaterThan(148);
    expect(scrollToCell({ x: 40, y: 40, width: 48, height: 48 }, { ...view, top: 200 }).top).toBeLessThan(40);
  });
});

describe("boxes that are not square (SVG to upload and Upload, 2026-12-26)", () => {
  const wide = (ratio: number, count = 100) => sheetLayout(count, VIEW, { size: 192, gap: 16, ratio });
  it("the size is the longer side; rows of flat pictures lie closer", () => {
    expect(wide(16 / 9).cell).toEqual({ width: 192, height: 108 });
    expect(wide(0.5).cell).toEqual({ width: 96, height: 192 });
    expect(wide(1).cell).toEqual({ width: 192, height: 192 });
    const l = wide(16 / 9), first = cellAt(l, 0);
    expect(cellAt(l, l.columns)).toEqual({ x: first.x, y: first.y + 108 + 16 });
  });
  it("only the rows on screen are drawn, counted in their own height", () => {
    const l = wide(16 / 9, 2000), [from, to] = cellsInView(l, 2000, { top: 12_400, height: 600 });
    expect(cellAt(l, from).y).toBeLessThanOrEqual(12_400);
    expect(cellAt(l, to - 1).y).toBeGreaterThan(12_900);
    expect(to - from).toBeLessThan(30 * l.columns);
  });
});

describe("the toolbar beside an icon", () => {
  const view = { left: 0, top: 100, width: 1000, height: 600 }, bar = { width: 360, height: 110 };
  it("hangs under the icon and touches it, so the pointer never crosses another icon", () => {
    const at = toolbarSpot({ x: 400, y: 200, width: 48, height: 48 }, bar, view);
    expect(at.y).toBeLessThan(248);
    expect(at.y).toBeGreaterThan(200 + 24);
    expect(at.x + bar.width / 2).toBe(424);
  });
  it("goes above at the lower edge, and stays inside at the sides", () => {
    const low = toolbarSpot({ x: 400, y: 640, width: 48, height: 48 }, bar, view);
    expect(low.y + bar.height).toBeGreaterThan(640);
    expect(low.y + bar.height).toBeLessThan(664);
    expect(toolbarSpot({ x: 2, y: 200, width: 48, height: 48 }, bar, view).x).toBeGreaterThanOrEqual(0);
    expect(toolbarSpot({ x: 960, y: 200, width: 48, height: 48 }, bar, view).x + bar.width).toBeLessThanOrEqual(1000);
  });
});

describe("the toolbar on a low sheet", () => {
  const low = { left: 0, top: 0, width: 1000, height: 170 }, bar = { width: 360, height: 110 };
  it("goes beside the icon when neither above nor below has room, and is never cut off", () => {
    const right = toolbarSpot({ x: 400, y: 70, width: 48, height: 48 }, bar, low);
    expect(right.x).toBeGreaterThan(400 + 24);
    expect(right.x).toBeLessThan(448);
    expect(right.y).toBeGreaterThanOrEqual(0);
    expect(right.y + bar.height).toBeLessThanOrEqual(170);
    const left = toolbarSpot({ x: 900, y: 70, width: 48, height: 48 }, bar, low);
    expect(left.x + bar.width).toBeGreaterThan(900);
    expect(left.x + bar.width).toBeLessThan(924);
  });
  it("an icon magnified over the whole view keeps its tools inside the view", () => {
    const at = toolbarSpot({ x: -300, y: -300, width: 1600, height: 1600 }, bar, low);
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + bar.width).toBeLessThanOrEqual(1000);
    expect(at.y).toBeGreaterThanOrEqual(0);
    expect(at.y + bar.height).toBeLessThanOrEqual(170);
  });
});

describe("the preview stroke", () => {
  it("shrinks with the icon: the list's picture, only smaller", () => {
    expect(sheetStroke(5, 604, 48)).toBeCloseTo(0.397, 3);
    expect(sheetStroke(null, 604, 48)).toBeNull();
    expect(sheetStroke(0, 604, 48)).toBe(0);
  });
});

describe("what is remembered", () => {
  beforeEach(() => SVG_SHEET.reset());
  it("size, gap, guides and status marks survive a restart", () => {
    SVG_SHEET.patch({ size: 24, gap: 6, guides: true, marks: false });
    SVG_SHEET.reset();
    expect(SVG_SHEET.load()).toEqual({ size: 24, gap: 6, guides: true, marks: false });
    expect(JSON.parse(readKey(SVG_SHEET_KEY)!)).toMatchObject({ size: 24 });
  });
  it("a damaged or absurd value falls back or is limited", () => {
    expect(SVG_SHEET.parse("x")).toEqual(SVG_SHEET.defaults);
    expect(SVG_SHEET.parse({ size: 9999, gap: -4, guides: "yes", marks: 1 })).toEqual({ ...SVG_SHEET.defaults, size: 256, gap: 0 });
    expect(SVG_SHEET.parse({ size: "abc" }).size).toBe(SVG_SHEET.defaults.size);
    writeKey(SVG_SHEET_KEY, "{broken");
    expect(SVG_SHEET.load()).toEqual(SVG_SHEET.defaults);
  });
});
