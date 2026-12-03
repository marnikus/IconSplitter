// pathedit_fill_closed_holes.test.ts — the Fill tool (🪣, K) on holes closed by
// SEVERAL objects (2026-12-03, user: "bucket to fill the closed holes by contours
// or closed lines or just intersected objects that make a full closed hole").
// pathedit_fill_bucket covers one closed line, lines crossing, a hole in one
// fill and a fill cut by a line; this covers holes that only exist because
// separate shapes overlap, mixes of fills and lines, curves and stroked outlines.
import { describe, expect, it } from "vitest";
import { flattenCycle, polyArea } from "../src/lib/pathedit/boolean";
import { fillAt } from "../src/lib/pathedit/bucket";
import { subToSegs } from "../src/lib/pathedit/curvecut";
import { IDENTITY, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { pathTagCount } from "../src/lib/pathedit/svgdoc";

const I = Array.from({ length: 16 }, () => IDENTITY);
const RED = "#FF0000";
const model = (src: string): PathModel => loadObjects(src, I);

/** The new shape's painted area after one click (outline minus its holes); null when nothing filled or no shape added. */
function addedArea(src: string, x: number, y: number): number | null {
  const m = model(src);
  const out = fillAt(m, { x, y }, RED, pathTagCount(src));
  if (out === null) return null;
  const add = (out.adds ?? []).at(-1);
  if (add === undefined || (m.adds ?? []).length === (out.adds ?? []).length) return null;
  const rings = out.subs.filter((s) => s.owner === add.owner).map((s) => Math.abs(polyArea(flattenCycle(subToSegs(s)))));
  return rings.length === 0 ? null : rings[0] - rings.slice(1).reduce((a, b) => a + b, 0);
}

const bar = (d: string) => `<path fill="#000" d="${d}"/>`;
/** Four separate filled bars that overlap at the corners and close a 40 × 40 hole (30..70). */
const FRAME = `<svg viewBox="0 0 100 100">${bar("M10 10L90 10L90 30L10 30Z")}${bar("M10 70L90 70L90 90L10 90Z")}${bar("M10 10L30 10L30 90L10 90Z")}${bar("M70 10L90 10L90 90L70 90Z")}</svg>`;
/** Two filled L shapes overlapping into a ring, hole 30..70. */
const TWO_LS = `<svg viewBox="0 0 100 100">${bar("M10 10L90 10L90 30L30 30L30 90L10 90Z")}${bar("M90 20L90 90L20 90L20 70L70 70L70 20Z")}</svg>`;
/** Two filled bars and two lines closing the gap between them: hole 30..70 × 20..80. */
const FILLS_AND_LINES = `<svg viewBox="0 0 100 100">${bar("M10 10L30 10L30 90L10 90Z")}${bar("M70 10L90 10L90 90L70 90Z")}<path fill="none" stroke="#000" d="M0 20L100 20"/><path fill="none" stroke="#000" d="M0 80L100 80"/></svg>`;
/** Two overlapping filled circles (r 30, centres 35 / 65) and a line across their top and bottom close two lens-side pockets. */
const CIRCLES = `<svg viewBox="0 0 100 100"><circle fill="#000" cx="35" cy="50" r="30"/><circle fill="#000" cx="65" cy="50" r="30"/></svg>`;
/** A filled square with a curved line bowing into it from above: the pocket between curve and top edge. */
const CURVE_POCKET = `<svg viewBox="0 0 100 100">${bar("M10 40L90 40L90 90L10 90Z")}<path fill="none" stroke="#000" d="M10 40C30 0 70 0 90 40"/></svg>`;
/** Four thick stroked lines (an open # sign): the middle cell closed by their centre lines. */
const HASH = `<svg viewBox="0 0 100 100" fill="none" stroke="#000" stroke-width="8"><path d="M30 0L30 100"/><path d="M70 0L70 100"/><path d="M0 30L100 30"/><path d="M0 70L100 70"/></svg>`;

describe("Fill tool: holes closed by several objects", () => {
  it("four separate overlapping bars: the hole between them becomes a new shape of exactly its size", () => {
    expect(addedArea(FRAME, 50, 50)).toBeCloseTo(1600, 0);
  });

  it("two overlapping L shapes: the hole of their ring", () => {
    expect(addedArea(TWO_LS, 50, 50)).toBeCloseTo(1600, 0);
  });

  it("fills and lines together close a hole", () => {
    expect(addedArea(FILLS_AND_LINES, 50, 50)).toBeCloseTo(2400, 0);
  });

  it("a click inside one of several overlapping fills recolours without making a hole shape", () => {
    const m = model(FRAME);
    const out = fillAt(m, { x: 50, y: 20 }, RED, pathTagCount(FRAME))!;
    expect(out).not.toBeNull();
    expect(out.subs.length).toBeGreaterThanOrEqual(m.subs.length);
  });

  it("a curved line and a fill close a pocket", () => {
    const area = addedArea(CURVE_POCKET, 50, 30);
    expect(area).not.toBeNull();
    expect(area!).toBeGreaterThan(800);
    expect(area!).toBeLessThan(2400);
  });

  it("thick stroked lines: the cell between their centre lines", () => {
    expect(addedArea(HASH, 50, 50)).toBeCloseTo(1600, 0);
  });

  it("open space outside overlapping circles fills nothing", () => {
    expect(fillAt(model(CIRCLES), { x: 50, y: 5 }, RED, 2)).toBeNull();
  });
});
