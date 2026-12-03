// variant_grid_layout.test.ts — the AI-source variant grid (2026-12-03, user):
// all variants at once in the preview's own area, the selected one 2 × 2 at the
// top-left, the others smaller tiles around it that shrink as their number grows
// (1 to 20 variants plus the original); a hover popover about the area's size
// beside the panel with a line to the hovered tile.
import { describe, expect, it } from "vitest";
import { orderVariants, popoverPlacement, variantLayout } from "../src/lib/variantgrid";

const overlap = (a: { x: number; y: number; size: number }, b: { x: number; y: number; size: number }) =>
  a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size;

describe("variant grid layout", () => {
  it("one variant fills the area — no grid", () => {
    const l = variantLayout(1, 300, 200);
    expect(l.tiles).toEqual([{ x: 0, y: 0, size: 200, big: true }]);
  });

  for (let n = 2; n <= 21; n++) {
    for (const [w, h] of [[300, 300], [440, 300], [200, 400]]) {
      it(`${n} variants in ${w}×${h}: big tile first at the top-left, every tile inside, none overlapping`, () => {
        const { tiles, cell } = variantLayout(n, w, h);
        expect(tiles).toHaveLength(n);
        expect(tiles[0]).toMatchObject({ x: 0, y: 0, big: true });
        expect(tiles[0].size).toBeCloseTo(cell * 2);
        for (const t of tiles.slice(1)) expect(t.size).toBeCloseTo(cell);
        for (const t of tiles) {
          expect(t.x + t.size).toBeLessThanOrEqual(w + 0.01);
          expect(t.y + t.size).toBeLessThanOrEqual(h + 0.01);
        }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(overlap(tiles[i], tiles[j])).toBe(false);
      });
    }
  }

  it("tiles never grow as the number of variants grows", () => {
    let last = Infinity;
    for (let n = 2; n <= 21; n++) {
      const { cell } = variantLayout(n, 440, 300);
      expect(cell).toBeLessThanOrEqual(last + 0.01);
      last = cell;
    }
  });

  it("uses the area's shape: a wide area gets more columns than rows", () => {
    const { cols, rows } = variantLayout(9, 600, 300);
    expect(cols).toBeGreaterThan(rows);
  });
});

describe("variant order", () => {
  it("the selected variant goes first; the others keep their order", () => {
    expect(orderVariants(["orig", "1", "2", "3"], "2")).toEqual(["2", "orig", "1", "3"]);
    expect(orderVariants(["orig", "1"], "missing")).toEqual(["orig", "1"]);
  });
});

describe("hover popover placement", () => {
  const viewport = { width: 1600, height: 900 };
  it("opens to the right of the panel when it fits, with a line from the tile to the popover", () => {
    const p = popoverPlacement({ panel: { x: 100, y: 100, width: 300, height: 300 }, tile: { x: 250, y: 150, width: 50, height: 50 }, size: 300, viewport });
    expect(p.left).toBeGreaterThanOrEqual(400);
    expect(p.line.x1).toBe(275);
    expect(p.line.y1).toBe(175);
    expect(p.line.x2).toBe(p.left);
  });
  it("opens to the left when the right side has no room, and stays inside the viewport", () => {
    const p = popoverPlacement({ panel: { x: 1300, y: 700, width: 280, height: 180 }, tile: { x: 1310, y: 710, width: 40, height: 40 }, size: 300, viewport });
    expect(p.left + 300).toBeLessThanOrEqual(1300);
    expect(p.top + 300).toBeLessThanOrEqual(900);
    expect(p.top).toBeGreaterThanOrEqual(0);
    expect(p.line.x2).toBe(p.left + 300);
  });
});
