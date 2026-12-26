// previewsvg.ts — a finished drawing made ready for a shop's preview pictures (user, 2026-12-26: "render it from SVG in
// new aspect ratio in middle align … second same image but the bg is white and icons are black … if colored then colored
// icons are not changed but on white"; 2026-12-27: "for stroke sheet - remove also banners … keep only the icons part").
// Works on a parsed copy; the exported file is never touched.
//
// A sheet is: a page rect, bands and cards (rects), words and rules (shapes at the top), and one group per icon. Words come
// only with a band; without one, shapes at the top are icons too: a sheet of one icon as line, in colour and in two tones.

import { paintOf, type Rgb } from "../upload/epspaint";
import { tightGeometryBounds } from "../upload/geom/tightbounds";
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
/** Free space around the icons alone, as a share of the picture's width: as the user's own picture has it. */
const MARGIN = 0.055;

type Paints = "fill" | "stroke";
interface Box { x: number; y: number; width: number; height: number }
interface Size { width: number; height: number }
/** `band` = a filled rect from one side of the artboard to the other, also a thin line; `card` = a smaller one; `loose` = a shape without a group. */
type Role = "page" | "band" | "card" | "group" | "loose";
interface Piece { el: Element; shapes: Element[]; role: Role }
interface Parts { icons: Piece[]; behind: Piece[]; words: Piece[] }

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

/** A filled rect lies behind other things, or is a part of an icon; a short thin one is a rule. */
function roleOf(el: Element, art: Box): Role {
  if (el.localName === "g") return "group";
  const box = boxOf(el);
  if (box === null || paintAt(el, "stroke") !== "none" || rgbOf(paintAt(el, "fill")) === null) return "loose";
  const wide = box.width / art.width, high = box.height / art.height;
  if (Math.max(wide, high) >= 0.98) return Math.min(wide, high) >= 0.98 ? "page" : "band";
  return Math.min(wide, high) > 0.02 ? "card" : "loose";
}

function piecesOf(root: Element): Piece[] {
  const art = artboardOf(root), pieces: Piece[] = [];
  for (const el of root.children) {
    const shapes = el.matches(UNSEEN) ? [] : el.matches(SHAPES) ? [el] : [...el.querySelectorAll(SHAPES)].filter((shape) => shape.closest(UNSEEN) === null);
    if (shapes.length > 0) pieces.push({ el, shapes, role: roleOf(el, art) });
  }
  return pieces;
}

/** The colour of the page the drawing lies on; white when it has none of its own. */
function pageColour([first]: readonly Piece[]): Rgb {
  return rgbOf(first?.role === "page" ? paintAt(first.el, "fill") : WHITE)!;
}

/** Its middle lies on one of these bands. */
function isOn(bands: readonly Piece[], { el }: Piece): boolean {
  const { bounds } = tightGeometryBounds(el);
  if (bounds === null) return false;
  const x = bounds.minX + bounds.width / 2, y = bounds.minY + bounds.height / 2;
  return bands.map((band) => boxOf(band.el)!).some((box) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
}

function partsOf(pieces: readonly Piece[], sheet: boolean): Parts {
  const of = (...roles: Role[]) => pieces.filter(({ role }) => roles.includes(role));
  const bands = of("band"), loose = of("loose"), groups = of("group");
  if (!sheet || (bands.length === 0 && loose.length > 0)) return { icons: of("band", "card", "group", "loose"), behind: of("page"), words: [] };
  const badges = groups.filter((piece) => isOn(bands, piece));
  // A small icon beside the title belongs to the banner; a band that carries most of the icons is no banner.
  const extra = badges.length * 2 < groups.length ? badges : [];
  return { icons: groups.filter((piece) => !extra.includes(piece)), behind: of("page", "band", "card"), words: [...loose, ...extra] };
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

/** Two colours in one icon, three on one sheet, or anything that is no plain colour. */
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

/** Page, bands, cards, words and rules go; the icons stand in the middle of a picture of this shape. */
function keepIcons(root: Element, { behind, words }: Parts, frame: Size): void {
  for (const { el } of [...behind, ...words]) el.remove();
  const { bounds } = tightGeometryBounds(root);
  if (bounds === null) return;
  const free = 2 * MARGIN * frame.width, scale = Math.min((frame.width - free) / bounds.width, (frame.height - free) / bounds.height);
  const width = frame.width / scale, height = frame.height / scale;
  root.setAttribute("viewBox", [bounds.minX + (bounds.width - width) / 2, bounds.minY + (bounds.height - height) / 2, width, height].join(" "));
}

/**
 * The drawing on white, in place. A sheet of line icons: only its icons, black. A single line icon: black. Coloured icons
 * stay as they are, with the sheet's words.
 */
export function onWhite(root: Element, { sheet, frame }: { sheet: boolean; frame: Size }): void {
  const pieces = piecesOf(root), page = pageColour(pieces), parts = partsOf(pieces, sheet), { icons, behind, words } = parts;
  const all = icons.flatMap((p) => p.shapes), loose = icons.filter((p) => p.role !== "group").flatMap((p) => p.shapes);
  const drawings = sheet ? [...icons.filter((p) => p.role === "group").map((p) => p.shapes), loose] : [all];
  for (const { el } of behind) setPaint(el, "fill", WHITE);
  if (icons.length === 0 || isColoured(root, drawings, page)) { words.forEach(keepReadable); return; }
  // A single icon is judged as a whole: a soft shade in it is no ink of its own.
  const whole = sheet ? null : inksOf(all, page);
  for (const piece of icons) paintBlack(piece, whole ?? inksOf(piece.shapes, page));
  if (sheet) keepIcons(root, parts, frame);
}
