// upload_measured_outline.test.ts — an icon is measured without writing its outlines (geom/expand/measured.ts,
// 2026-12-26): the size is the one of the written file, to the last digit.
import { describe, expect, it } from "vitest";
import { bakeGeometry } from "../src/lib/upload/bake";
import { expandStrokes } from "../src/lib/upload/expand";
import { visibleBounds } from "../src/lib/upload/geom";
import { identity } from "../src/lib/upload/geom/matrix";
import { shippedBounds } from "../src/lib/upload/shippedbounds";

const svg = (inner: string, attrs = "") => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" ${attrs}>${inner}</svg>`, "image/svg+xml").documentElement;
const written = (root: Element) => {
  const copy = root.cloneNode(true) as Element;
  bakeGeometry(copy, identity());
  expect(expandStrokes(copy).refused).toBeNull();
  return visibleBounds(copy)?.bounds ?? null;
};
const PEN = `fill="none" stroke="#000" stroke-width="13.337" stroke-linecap="round" stroke-linejoin="round"`;
const SHAPES: Record<string, string> = {
  curve: `<path d="M20.1234 40c30-20 90.777 120.333 160 10s7 7 9 9" ${PEN}/>`,
  corner: `<path d="M10 10L200.55 30 20 60.0005z" fill="none" stroke="#000" stroke-width="7" stroke-linejoin="miter"/>`,
  dashed: `<path d="M10 100H300" ${PEN} stroke-dasharray="12 9.3" stroke-dashoffset="4"/>`,
  dot: `<path d="M77 88h0" ${PEN}/>`,
  nothing: `<path d="M77 88" ${PEN}/>`,
  circle: `<circle cx="99.9999" cy="50" r="33.3333" fill="red" stroke="#000" stroke-width="5"/>`,
  moved: `<g transform="rotate(17) translate(-300 40)"><rect x="-4" y="7" width="90" height="31" ${PEN}/></g>`,
  filled: `<path d="M1 1H9V9z" fill="#000"/>`,
};

describe("measuring without writing", () => {
  it.each(Object.entries(SHAPES))("%s: the same size as the written outline", (_name, inner) => {
    const root = svg(inner);
    expect(shippedBounds(root)).toEqual(written(root));
    expect(shippedBounds(root)).toEqual(written(root)); // remembered
  });
  it("all of them together, under an inherited stroke", () => {
    const root = svg(Object.values(SHAPES).join(""), `stroke="#123" stroke-width="3" fill="none"`);
    expect(shippedBounds(root)).toEqual(written(root));
  });
  it("another pen on the same line is another size", () => {
    const size = (width: number) => shippedBounds(svg(`<path d="M50 50H90" fill="none" stroke="#000" stroke-width="${width}"/>`))!.height;
    expect([size(4), size(10), size(4)]).toEqual([4, 10, 4]);
  });
  it("only a measured tree has outlines without path data; the measured one itself is not touched", () => {
    const root = svg(SHAPES.curve), before = root.outerHTML;
    shippedBounds(root);
    expect(root.outerHTML).toBe(before);
    expandStrokes(root);
    expect(root.querySelector("path")!.getAttribute("d")).toMatch(/^M[\d.-]+ /);
  });
});
