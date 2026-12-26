import { describe, expect, it } from "vitest";
import { outsideText, repairSmallOverflow } from "../src/lib/upload/viewrepair";
import { visibleBounds } from "../src/lib/upload/geom/bounds";
const frame = { minX: 0, minY: 0, width: 64, height: 64 };
const root = (content: string) => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${content}</svg>`, "image/svg+xml").documentElement;
describe("bounded source-frame repair", () => {
  it("distinguishes visible centerlines from stroked paint and leaves the source unchanged", () => {
    const r = root('<path d="M32 0v4" fill="none" stroke="#000" stroke-width="1" stroke-linecap="round"/>');
    const before = r.outerHTML;
    expect(visibleBounds(r, false)?.bounds.minY).toBe(0);
    expect(visibleBounds(r)?.bounds.minY).toBe(-0.5);
    expect(repairSmallOverflow(r, frame)).toEqual({ minX: 0, minY: -0.5, width: 64, height: 64.5 });
    expect(r.outerHTML).toBe(before);
  });
  it("retains the safety gate for real geometry outside the viewport", () => {
    expect(repairSmallOverflow(root('<rect x="60" y="10" width="20" height="20"/>'), frame)).toEqual(frame);
  });
  it("takes in a shape that sticks out by up to 2 % of the frame, and no more (2026-12-26)", () => {
    expect(repairSmallOverflow(root('<path d="M20 10h20v55h-20z"/>'), frame)).toEqual({ minX: 0, minY: 0, width: 64, height: 65 });
    expect(repairSmallOverflow(root('<path d="M20 10h20v56h-20z"/>'), frame)).toEqual(frame);
  });
  it("says on which side the drawing sticks out, and how far", () => {
    expect(outsideText({ minX: -6.4, minY: 0, width: 96, height: 64 }, frame)).toBe("left 10 %, right 40 %");
    expect(outsideText({ minX: 0, minY: -0.3, width: 64, height: 64 }, frame)).toBe("top 0.5 %");
  });
  it("does not reinterpret a very wide deliberately clipped stroke", () => {
    expect(repairSmallOverflow(root('<path d="M32 0v20" stroke="#000" stroke-width="20"/>'), frame)).toEqual(frame);
  });
  it("handles transforms and non-origin frames using the same geometry traversal", () => {
    const f = { minX: 10, minY: 20, width: 64, height: 64 };
    const r = root('<g transform="translate(10 20)"><path d="M32 0v4" fill="none" stroke="#000" stroke-linecap="round"/></g>');
    expect(repairSmallOverflow(r, f)).toEqual({ minX: 10, minY: 19.5, width: 64, height: 64.5 });
  });
  it("ignores hidden outliers and preserves empty/missing frames", () => {
    const r = root('<rect x="100" y="100" width="20" height="20" display="none"/>');
    expect(repairSmallOverflow(r, frame)).toBe(frame);
    expect(repairSmallOverflow(r, null)).toBeNull();
  });
});
