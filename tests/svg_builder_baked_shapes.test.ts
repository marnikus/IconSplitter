// @vitest-environment happy-dom
// svg_builder_baked_shapes.test.ts — a sheet icon keeps EVERY shape after one
// with a non-uniform transform (2026-11-30, user: "icons from fill only have
// problems to be displayed in sheets … as the user clicks to edit it is the
// correct version"). Baking a `<rect>` / `<circle>` with a rotate or a
// non-uniform scale swaps it for a `<path>` in the document; the compiler then
// lost every element after it (the next sibling of a detached element is none)
// and drew the old rect's numbers instead of the baked path.
import { describe, expect, it } from "vitest";
import { compilePreparedNodes, renderPreparedNodes } from "../src/lib/svgBuilder/svgAssetNodes";

const nodesOf = (svg: string) => compilePreparedNodes(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement, true);
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g transform="scale(2)">${body}</g></svg>`;
const kinds = (body: string) => nodesOf(svg(body)).map((n) => n.kind);

describe("shapes after a baked one", () => {
  it("a rotated rect, then circles and a path: all are drawn", () => {
    const body = '<rect fill="red" x="10" y="10" width="20" height="5" rx="2" transform="rotate(17 20 12)"/>'
      + '<circle fill="#542501" cx="50" cy="50" r="8"/><path fill="#feefc5" d="M60 60L80 60L70 80Z"/><circle fill="#834c07" cx="5" cy="5" r="3"/>';
    expect(kinds(body)).toEqual(["path", "circle", "path", "circle"]);
  });

  it("a non-uniform scaled rect is drawn at its baked size (an axis-aligned one stays a rect)", () => {
    const out = renderPreparedNodes(nodesOf(svg('<rect fill="red" x="0" y="0" width="10" height="10" transform="scale(2 1)"/><circle cx="1" cy="1" r="1"/>')), { scale: 1, dx: 0, dy: 0 });
    expect(out).toMatch(/^<rect x="0" y="0" width="40" height="20"/); // 10 × 2 (its scale) × 2 (the group)
    expect(out).toContain("<circle");
  });

  it("the real bubble-tea icon's kinds of shapes: every one is kept", () => {
    const body = [
      '<path fill="#e5ac71" d="M43 75H126L114 165Z" transform="translate(84.5 127.5) scale(1.004 0.96) translate(-84.5 -127.5)"/>',
      '<rect fill="#d91c26" x="89" y="5" width="13" height="74" rx="6.5" transform="translate(96 42) scale(1.058 0.979) translate(-96 -42) rotate(17 95.5 44)"/>',
      '<rect fill="#fef2d5" x="37" y="63" width="101" height="17" rx="8.5" transform="translate(87.5 71.5) scale(0.998 1.018) translate(-87.5 -71.5)"/>',
      ...[1, 2, 3].map((k) => `<circle fill="#542501" cx="${70 + k * 5}" cy="${124 + k * 10}" r="8.22"/>`),
      '<path fill="#feefc5" d="M93 177L135 114L186 171Z" transform="translate(138.5 146.5) scale(0.995 1.009) translate(-138.5 -146.5)"/>',
    ].join("");
    expect(kinds(body)).toEqual(["path", "path", "rect", "circle", "circle", "circle", "path"]); // rotated rect → path
  });
});
