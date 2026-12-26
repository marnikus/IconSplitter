// @vitest-environment happy-dom
// The two previews of a Creative Market product (user, 2026-12-26: "it requires 2 images, render it from SVG in new aspect
// ratio in middle align … a second same image but the bg is white and icons are black … if stroke lines sheet. If colored
// then colored icons are not changed but on white"; 2026-12-27: "remove also banners from the work … keep only the icons part").

import { describe, expect, it } from "vitest";
import { onWhite } from "../src/lib/stockupload/previewsvg";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const rootOf = (inner: string, attrs = "") => new DOMParser().parseFromString(`<svg ${NS} viewBox="0 0 2000 1000" ${attrs}>${inner}</svg>`, "image/svg+xml").documentElement;
/** "fill/stroke" of every shape as it is painted, in order. */
const paints = (root: Element) => [...root.querySelectorAll("path,rect,circle,ellipse")].map((el) => {
  const at = (name: string) => { for (let e: Element | null = el; e !== null; e = e.parentElement) { const v = e.getAttribute(name); if (v !== null) return v; } return name === "stroke" ? "-" : "black"; };
  return `${at("fill")}/${at("stroke")}`.replace("/none", "/-");
});
const white = (inner: string, sheet = true, attrs = "") => { const root = rootOf(inner, attrs); onWhite(root, { sheet, frame: { width: 1820, height: 1214 } }); return paints(root); };

const PAGE = '<title>t</title><rect x="0" y="0" width="2000" height="1000" fill="#EBFAF7"/>';
const BAND = '<rect x="0" y="880" width="2000" height="120" fill="#3F4962"/>';
const TEXT = '<path d="M9 9h9" fill="#D9D9D7"/><rect x="900" y="900" width="4" height="70" fill="#98BCB7"/>';
const LINES = '<g fill="none" stroke="#1B263C" stroke-width="20"><path d="M1 1h9"/><circle cx="9" cy="9" r="4"/></g>';
const COLOURED = '<g><path d="M1 1h9" fill="#FF8800"/><circle cx="9" cy="9" r="4" fill="#1B263C"/></g>';

describe("the drawing on white", () => {
  it("keeps only the icons of a line sheet, in black: page, band, words and rules go", () => {
    expect(white(PAGE + BAND + TEXT + LINES)).toEqual(["none/#000000", "none/#000000"]);
  });

  it("does the same when only a thin line parts the words from the icons", () => {
    expect(white(`${PAGE}<rect x="0" y="880" width="2000" height="6" fill="#98BCB7"/><path d="M9 900h9" fill="#3C2A10"/>${LINES}`)).toEqual(["none/#000000", "none/#000000"]);
  });

  it("does the same with light icons on a dark page", () => {
    expect(white('<rect width="2000" height="1000" fill="#101820"/><g fill="none" stroke="#ffffff"><path d="M1 1h9"/></g>')).toEqual(["none/#000000"]);
  });

  it("counts an icon in another colour on the band as a line icon too", () => {
    expect(white(`${PAGE}${BAND}<g fill="none" stroke="#fff"><path d="M1 1h9"/></g>${LINES}`)).toEqual(["none/#000000", "none/#000000", "none/#000000"]);
  });

  it("keeps what an icon cuts out in the colour of the page white", () => {
    expect(white(`${PAGE}<g stroke="none"><path d="M1 1h90" fill="#1B263C"/><path d="M2 2h9" fill="#EBFAF7"/><path d="M3 3h9" fill="#fff"/></g>`)).toEqual(["#000000/-", "#ffffff/-", "#ffffff/-"]);
  });

  it("leaves a coloured sheet whole, its icons as they are; only words too light for white turn black", () => {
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
    onWhite(root, { sheet: true, frame: { width: 1820, height: 1214 } });
    const last = [...root.querySelectorAll("path")].at(-1)!;
    expect([root.querySelector("defs path")!.getAttribute("fill"), last.getAttribute("stroke"), last.getAttribute("fill"), last.getAttribute("style")]).toEqual(["#123123", "#000000", "none", "opacity:1"]);
  });
});

describe("a sheet of one icon in three styles", () => {
  const TILE = '<rect x="800" y="300" width="300" height="300" fill="#FFD090"/>';
  it("has no banner: what lies loose on it are icons, in their own colours, light ones too", () => {
    expect(white(`${PAGE}${LINES}${TILE}<path d="M1500 300h90" fill="#FF8800"/><path d="M1500 300h90" fill="none" stroke="#A04711"/>`)).toEqual(["#ffffff/-", "none/#1B263C", "none/#1B263C", "#FFD090/-", "#FF8800/-", "none/#A04711"]);
  });
});

describe("only the icons of a line sheet", () => {
  const boxOf = (inner: string) => { const root = rootOf(inner); onWhite(root, { sheet: true, frame: { width: 1820, height: 1214 } }); return root.getAttribute("viewBox")!.split(" ").map(Number); };
  const icon = (x: number, y: number, size = 100) => `<g fill="none" stroke="#1B263C"><rect x="${x}" y="${y}" width="${size}" height="${size}"/></g>`;

  it("stand in the middle, in the shape of the picture, with free space at its sides", () => {
    const [x, y, width, height] = boxOf(PAGE + BAND + TEXT + icon(200, 100) + icon(1700, 700));
    expect([width / height, x + width / 2, y + height / 2].map((n) => n.toFixed(3))).toEqual([(1820 / 1214).toFixed(3), "1000.000", "450.000"]);
    expect((200 - x) / width).toBeCloseTo(0.055, 5);
  });

  it("go without the small one that belongs to the banner, but not without those that stand on a wide band", () => {
    const side = '<rect x="1500" y="0" width="500" height="1000" fill="#3F4962"/>', left = (root: Element) => root.querySelectorAll("g").length;
    const kept = (inner: string) => { const root = rootOf(inner); onWhite(root, { sheet: true, frame: { width: 1820, height: 1214 } }); return [left(root), root.querySelectorAll(":scope > rect").length]; };
    expect(kept(PAGE + side + icon(100, 100) + icon(600, 100) + icon(1100, 100) + icon(1700, 300))).toEqual([3, 0]);
    expect(kept(PAGE + side + icon(100, 100) + icon(1600, 100) + icon(1800, 100))).toEqual([3, 0]);
  });

  it("are never cut when they stand high instead of wide", () => {
    const [, y, , height] = boxOf(PAGE + icon(900, 50) + icon(900, 850));
    expect([y < 50, y + height > 950]).toEqual([true, true]);
  });
});
