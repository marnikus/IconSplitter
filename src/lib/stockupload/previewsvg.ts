// previewsvg.ts — a finished drawing made ready for a shop's preview pictures (user, 2026-12-26: "render it from SVG in
// new aspect ratio in middle align … second same image but the bg is white and icons are black … if colored then colored
// icons are not changed but on white"). Works on a parsed copy; the exported file is never touched.
//
// A sheet is: a page rect, bands and cards (rects), words and rules (shapes at the top), and one group per icon.

import { paintOf, type Rgb } from "../upload/epspaint";
import { relativeLuminance } from "../svgbackground";

const WHITE = "#ffffff", BLACK = "#000000";
const SHAPES = "path,rect,circle,ellipse,line,polyline,polygon,text";
const UNSEEN = "defs,clipPath,mask,symbol,pattern,marker";
/** What cannot be read as plain paint: such a drawing keeps its colours. */
const UNREADABLE = "image,use,style";
/** So close to the page's colour that it is meant as paper (0..1 per channel). */
const NEAR = 0.1;
/** Words need this contrast on white to stay in their colour (large text, WCAG). */
const READABLE = 3;

type Paints = "fill" | "stroke";
interface Box { x: number; y: number; width: number; height: number }
interface Piece { el: Element; shapes: Element[]; backdrop: boolean }
interface Sight { page: Rgb; coloured: boolean; sheet: boolean; /** What a piece is drawn with; a single icon is judged as a whole. */ inksOf: (piece: Piece) => Set<string> }

const number = (el: Element, name: string): number => parseFloat(el.getAttribute(name) ?? "") || 0;
const inStyle = (name: Paints) => new RegExp(`(^|;)\\s*${name}\\s*:\\s*([^;]+);?`, "i");

/** The paint a shape is drawn with, as written: its own, or that of the group around it. */
function paintAt(el: Element, name: Paints): string {
  for (let e: Element | null = el; e !== null; e = e.parentElement) {
    const said = inStyle(name).exec(e.getAttribute("style") ?? "")?.[2] ?? e.getAttribute(name);
    if (said !== null) return said.trim();
  }
  return name === "fill" ? BLACK : "none";
}

function setPaint(el: Element, name: Paints, value: string): void {
  const style = el.getAttribute("style");
  if (style !== null) el.setAttribute("style", style.replace(inStyle(name), "$1"));
  el.setAttribute(name, value);
}

/** Null = no colour: "none", or something that is none, such as a gradient. */
function rgbOf(paint: string): Rgb | null {
  try { return paintOf(paint); } catch { return null; }
}

const near = (a: Rgb, b: Rgb): boolean => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= NEAR;
const hexOf = ({ r, g, b }: Rgb): string => `#${[r, g, b].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("")}`;
const lightness = (c: Rgb): number => relativeLuminance(hexOf(c));

export function artboardOf(root: Element): Box {
  const [x, y, width, height] = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  return height > 0 ? { x, y, width, height } : { x: 0, y: 0, width: number(root, "width"), height: number(root, "height") };
}

/** Rects say where they are; of a path only the page itself is known ("M0 0h5500v3000H0z"). */
function boxOf(el: Element): Box | null {
  if (el.localName === "rect") return { x: number(el, "x"), y: number(el, "y"), width: number(el, "width"), height: number(el, "height") };
  const page = el.localName === "path" ? /^M0[ ,]0[hH]([\d.]+)[vV]([\d.]+)[hH]-?[\d.]+z?$/i.exec((el.getAttribute("d") ?? "").trim()) : null;
  return page === null ? null : { x: 0, y: 0, width: Number(page[1]), height: Number(page[2]) };
}

/** Lies behind other things: a filled rect that is no thin rule. */
function isBackdrop(el: Element, art: Box): boolean {
  const box = boxOf(el);
  return box !== null && Math.min(box.width / art.width, box.height / art.height) > 0.02 && paintAt(el, "stroke") === "none" && rgbOf(paintAt(el, "fill")) !== null;
}

function piecesOf(root: Element): Piece[] {
  const art = artboardOf(root), pieces: Piece[] = [];
  for (const el of root.children) {
    const shapes = el.matches(UNSEEN) ? [] : el.matches(SHAPES) ? [el] : [...el.querySelectorAll(SHAPES)].filter((shape) => shape.closest(UNSEEN) === null);
    if (shapes.length > 0) pieces.push({ el, shapes, backdrop: isBackdrop(el, art) });
  }
  return pieces;
}

/** The colour of the page the drawing lies on; null when it has none of its own. */
export function pageColour(root: Element): string | null {
  const art = artboardOf(root), first = piecesOf(root)[0];
  if (first === undefined || !first.backdrop) return null;
  const box = boxOf(first.el)!, colour = rgbOf(paintAt(first.el, "fill"))!;
  return box.width >= art.width * 0.98 && box.height >= art.height * 0.98 ? hexOf(colour) : null;
}

/** The page's colour, and on a light page white, is what an icon leaves out, not what it is drawn with. */
const isPaper = (colour: Rgb, page: Rgb): boolean => near(colour, page) || (lightness(page) > 0.5 && near(colour, { r: 1, g: 1, b: 1 }));

/** The colours one icon is drawn with. Something drawn only in "paper" is a light icon on a band: then that is its ink. */
function inksOf(shapes: readonly Element[], page: Rgb): Set<string> {
  const all = new Map<string, Rgb | null>();
  for (const el of shapes) for (const name of ["fill", "stroke"] as const) {
    const said = paintAt(el, name), rgb = rgbOf(said);
    if (said !== "none") all.set(rgb === null ? said : hexOf(rgb), rgb);
  }
  const inks = [...all].filter(([, rgb]) => rgb === null || !isPaper(rgb, page));
  return new Set((inks.length > 0 ? inks : [...all]).map(([name]) => name));
}

/** Two colours in one icon, three on one sheet, or anything that is no plain colour. A second one is the icon on a band. */
function isColoured(root: Element, icons: readonly Element[][], page: Rgb): boolean {
  const inks = icons.map((shapes) => inksOf(shapes, page)), all = new Set(inks.flatMap((set) => [...set]));
  return root.querySelector(UNREADABLE) !== null || inks.some((set) => set.size > 1) || all.size > 2 || [...all].some((name) => !name.startsWith("#"));
}

function paintBlack({ shapes }: Piece, inks: ReadonlySet<string>): void {
  for (const el of shapes) for (const name of ["fill", "stroke"] as const) {
    const rgb = rgbOf(paintAt(el, name));
    setPaint(el, name, rgb === null ? "none" : inks.has(hexOf(rgb)) ? BLACK : WHITE);
  }
}

/** Words and rules of a coloured sheet: black where white would swallow them. */
function keepReadable({ shapes }: Piece): void {
  for (const el of shapes) for (const name of ["fill", "stroke"] as const) {
    const rgb = rgbOf(paintAt(el, name));
    if (rgb !== null && 1.05 / (lightness(rgb) + 0.05) < READABLE) setPaint(el, name, BLACK);
  }
}

function paintPiece(piece: Piece, { coloured, sheet, inksOf: inks }: Sight): void {
  if (piece.backdrop) setPaint(piece.el, "fill", WHITE);
  else if (!coloured) paintBlack(piece, inks(piece));
  else if (sheet && piece.el.localName !== "g") keepReadable(piece);
}

/** The drawing on white, in place: line icons, words and rules black; coloured icons as they are. */
export function onWhite(root: Element, sheet: boolean): void {
  const page = rgbOf(pageColour(root) ?? WHITE)!, pieces = piecesOf(root), marks = pieces.filter((p) => !p.backdrop);
  const icons = sheet ? marks.filter((p) => p.el.localName === "g").map((p) => p.shapes) : [marks.flatMap((p) => p.shapes)];
  const whole = sheet ? null : inksOf(icons[0], page);
  const sight: Sight = { page, sheet, coloured: isColoured(root, icons, page), inksOf: (piece) => whole ?? inksOf(piece.shapes, page) };
  for (const piece of pieces) paintPiece(piece, sight);
}

/** For a picture of another shape: page and bands that end at the artboard's edge go on to the picture's edge. */
export function fillFrame(root: Element, frame: { width: number; height: number }): void {
  const art = artboardOf(root), scale = Math.min(frame.width / art.width, frame.height / art.height);
  const more = { x: (frame.width / scale - art.width) / 2, y: (frame.height / scale - art.height) / 2 };
  root.setAttribute("overflow", "visible");
  for (const { el, backdrop } of piecesOf(root)) if (backdrop && el.localName === "rect") {
    const box = boxOf(el)!;
    for (const [at, size] of [["x", "width"], ["y", "height"]] as const) {
      const from = box[at] <= art[at] + 1 ? more[at] : 0, to = box[at] + box[size] >= art[at] + art[size] - 1 ? more[at] : 0;
      el.setAttribute(at, String(box[at] - from)); el.setAttribute(size, String(box[size] + from + to));
    }
  }
}
