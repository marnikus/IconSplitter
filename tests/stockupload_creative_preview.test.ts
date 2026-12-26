// @vitest-environment happy-dom
// The two previews of a Creative Market product (user, 2026-12-26: "it requires 2 images, render it from SVG in new aspect
// ratio in middle align … a second same image but the bg is white and icons are black … if stroke lines sheet. If colored
// then colored icons are not changed but on white").

import { describe, expect, it } from "vitest";
import { fillFrame, onWhite, pageColour } from "../src/lib/stockupload/previewsvg";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const rootOf = (inner: string, attrs = "") => new DOMParser().parseFromString(`<svg ${NS} viewBox="0 0 2000 1000" ${attrs}>${inner}</svg>`, "image/svg+xml").documentElement;
/** "fill/stroke" of every shape as it is painted, in order. */
const paints = (root: Element) => [...root.querySelectorAll("path,rect,circle,ellipse")].map((el) => {
  const at = (name: string) => { for (let e: Element | null = el; e !== null; e = e.parentElement) { const v = e.getAttribute(name); if (v !== null) return v; } return name === "stroke" ? "-" : "black"; };
  return `${at("fill")}/${at("stroke")}`.replace("/none", "/-");
});
const white = (inner: string, sheet = true, attrs = "") => { const root = rootOf(inner, attrs); onWhite(root, sheet); return paints(root); };

const PAGE = '<title>t</title><rect x="0" y="0" width="2000" height="1000" fill="#EBFAF7"/>';
const BAND = '<rect x="0" y="880" width="2000" height="120" fill="#3F4962"/>';
const TEXT = '<path d="M9 9h9" fill="#D9D9D7"/><rect x="900" y="900" width="4" height="70" fill="#98BCB7"/>';
const LINES = '<g fill="none" stroke="#1B263C" stroke-width="20"><path d="M1 1h9"/><circle cx="9" cy="9" r="4"/></g>';
const COLOURED = '<g><path d="M1 1h9" fill="#FF8800"/><circle cx="9" cy="9" r="4" fill="#1B263C"/></g>';

describe("the drawing on white", () => {
  it("makes a line sheet black on white: page and band go, icons, words and rules are black", () => {
    expect(white(PAGE + BAND + TEXT + LINES)).toEqual(["#ffffff/-", "#ffffff/-", "#000000/-", "#000000/-", "none/#000000", "none/#000000"]);
  });

  it("does the same with light icons on a dark page", () => {
    expect(white('<rect width="2000" height="1000" fill="#101820"/><g fill="none" stroke="#ffffff"><path d="M1 1h9"/></g>')).toEqual(["#ffffff/-", "none/#000000"]);
  });

  it("counts an icon in another colour on the band as a line icon too", () => {
    expect(white(`${PAGE}${BAND}<g fill="none" stroke="#fff"><path d="M1 1h9"/></g>${LINES}`)).toEqual(["#ffffff/-", "#ffffff/-", "none/#000000", "none/#000000", "none/#000000"]);
  });

  it("keeps what an icon cuts out in the colour of the page white", () => {
    expect(white(`${PAGE}<g stroke="none"><path d="M1 1h90" fill="#1B263C"/><path d="M2 2h9" fill="#EBFAF7"/><path d="M3 3h9" fill="#fff"/></g>`)).toEqual(["#ffffff/-", "#000000/-", "#ffffff/-", "#ffffff/-"]);
  });

  it("leaves coloured icons as they are; only words too light for white turn black", () => {
    expect(white(PAGE + BAND + TEXT + COLOURED)).toEqual(["#ffffff/-", "#ffffff/-", "#000000/-", "#000000/-", "#FF8800/-", "#1B263C/-"]);
    expect(white(`${PAGE}<path d="M9 9h9" fill="#175044"/>${COLOURED}`)[1]).toBe("#175044/-");
  });

  it("takes three icon colours on one sheet for coloured, and a gradient too", () => {
    const one = (c: string) => `<g fill="none" stroke="${c}"><path d="M1 1h9"/></g>`;
    expect(white(PAGE + one("#ff0000") + one("#00aa00") + one("#0000ff"))).toEqual(["#ffffff/-", "none/#ff0000", "none/#00aa00", "none/#0000ff"]);
    expect(white(`${PAGE}<g fill="url(#a)"><path d="M1 1h9"/></g>`)).toEqual(["#ffffff/-", "url(#a)/-"]);
  });

  it("reads a single icon without groups: its page is a path, its soft shade is paper; two colours are coloured", () => {
    const icon = (ink: string) => `<path fill="#fff" stroke="none" d="M0 0h2000v1000H0z"/><path fill="#f5f5f5" stroke="none" d="M900 800c9 0 9 9 9 9z"/><path d="M1 1h9"/><path fill="${ink}" stroke="none" d="M5 5h9"/>`;
    expect(white(icon("#000"), false, 'fill="none" stroke="#123456"')).toEqual(["#ffffff/-", "#f5f5f5/-", "none/#123456", "#000/-"]);
    expect(white(icon("#123456"), false, 'fill="none" stroke="#123456"')).toEqual(["#ffffff/-", "#ffffff/-", "none/#000000", "#000000/-"]);
  });

  it("reads paints written as a style, and leaves definitions alone", () => {
    const root = rootOf(`<defs><path d="M0 0h1" fill="#123123"/></defs>${PAGE}<g style="fill:none;stroke:#1B263C;stroke-width:3"><path d="M1 1h9" style="stroke:#1B263C;opacity:1"/></g>`);
    onWhite(root, true);
    const last = [...root.querySelectorAll("path")].at(-1)!;
    expect([root.querySelector("defs path")!.getAttribute("fill"), last.getAttribute("stroke"), last.getAttribute("fill"), last.getAttribute("style")]).toEqual(["#123123", "#000000", "none", "opacity:1"]);
  });
});

describe("the frame", () => {
  it("takes the colour of the drawing's page, or none when it has no page", () => {
    expect([pageColour(rootOf(PAGE + LINES)), pageColour(rootOf(LINES)), pageColour(rootOf('<path fill="#fff" d="M0 0h2000v1000H0z"/>'))]).toEqual(["#ebfaf7", null, "#ffffff"]);
  });

  it("lets the page and a band at the edge reach the edge of the new picture, and moves nothing else", () => {
    const root = rootOf(`${PAGE}${BAND}<rect x="100" y="100" width="300" height="300" fill="#ffffff"/>${LINES}`);
    fillFrame(root, { width: 1000, height: 1000 });
    const boxes = [...root.querySelectorAll("rect")].map((r) => ["x", "y", "width", "height"].map((n) => Number(r.getAttribute(n))));
    expect(boxes).toEqual([[0, -500, 2000, 2000], [0, 880, 2000, 620], [100, 100, 300, 300]]);
    expect(root.getAttribute("overflow")).toBe("visible");
  });
});
