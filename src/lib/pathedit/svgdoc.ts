// svgdoc.ts — the icon file around the edited shapes (2026-11-06). Every DRAWN
// shape is an object of the editor: <path>, <circle>, <ellipse>, <rect>,
// <line>, <polyline> and <polygon> (inside <defs>, <clipPath>, <mask>,
// <symbol>, <marker> or <pattern> nothing is drawn where it stands, so those
// are skipped). Each is found by its tag in the source text (comments and CDATA
// skipped), numbered in document order and read as path data. Writing changes
// ONE shape and nothing else: a path gets a new `d`; a basic shape becomes a
// <path> with that `d`, keeping every other attribute (its geometry attributes
// go). The preview copy carries the number as `data-edit-path`. Pure.

export type ShapeKind = "path" | "circle" | "ellipse" | "rect" | "line" | "polyline" | "polygon";

export interface PathTag {
  index: number;
  kind: ShapeKind;
  start: number;
  end: number;
  /** The shape as path data (a path's own `d`). */
  d: string | null;
  selfClosing: boolean;
  /** How the shape fills: `fill-rule="evenodd"`, the attribute or a `style`, else nonzero. */
  fillRule: "evenodd" | "nonzero";
  /** False when nothing fills this shape (`fill="none"`, its own or inherited) — a stroked outline. */
  paints: boolean;
  /** The drawn pen width in the shape's own units (`stroke-width`, own or inherited); 0 when no stroke is drawn (2026-11-23). */
  strokeWidth: number;
  /** The fill and line as the file states them (own or inherited), and the line's ends and corners (2026-11-27). */
  pen: { fill: string; stroke: string; cap: "butt" | "round" | "square"; join: "miter" | "round" | "bevel"; miter: number };
}

const D_ATTR = /\sd\s*=\s*("([^"]*)"|'([^']*)')/;
const NOT_DRAWN = /<(defs|clipPath|mask|symbol|marker|pattern)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
/** The attributes that only describe a shape's geometry (they go when it becomes a <path>). */
export const GEOMETRY: Record<ShapeKind, string[]> = {
  path: ["d"], circle: ["cx", "cy", "r"], ellipse: ["cx", "cy", "rx", "ry"], rect: ["x", "y", "width", "height", "rx", "ry"],
  line: ["x1", "y1", "x2", "y2"], polyline: ["points"], polygon: ["points"],
};

/** Comments, CDATA and never-drawn containers blanked (same length) so their shapes are not counted. */
export function blanked(markup: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  return markup.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, blank).replace(NOT_DRAWN, blank);
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m === null ? null : (m[2] ?? m[3]);
}

const num = (tag: string, name: string): number => Number.parseFloat(attr(tag, name) ?? "0") || 0;
const f = (n: number): string => String(Math.round(n * 10000) / 10000);
const K = 0.5522847498;

/** An ellipse as four cubic quarter arcs, starting at its right-most point. */
function ellipseD(cx: number, cy: number, rx: number, ry: number): string | null {
  if (rx <= 0 || ry <= 0) return null;
  const kx = rx * K, ky = ry * K;
  return `M${f(cx + rx)} ${f(cy)}C${f(cx + rx)} ${f(cy + ky)} ${f(cx + kx)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)}`
    + `C${f(cx - kx)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ky)} ${f(cx - rx)} ${f(cy)}`
    + `C${f(cx - rx)} ${f(cy - ky)} ${f(cx - kx)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}`
    + `C${f(cx + kx)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ky)} ${f(cx + rx)} ${f(cy)}Z`;
}

/** A corner radius as SVG reads it: a positive number, else none (null = missing or auto). */
function radius(tag: string, name: string): number | null {
  const v = Number.parseFloat(attr(tag, name) ?? "");
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** rx / ry (2026-11-30): one given stands for both; each at most half its side; none = square corners. */
function radiiOf(tag: string, w: number, h: number): [number, number] {
  const rx = radius(tag, "rx"), ry = radius(tag, "ry");
  return [Math.min(rx ?? ry ?? 0, w / 2), Math.min(ry ?? rx ?? 0, h / 2)];
}

/** A rect as path data — a rounded one with a quarter-ellipse curve at each corner (2026-11-30: they were drawn square once edited). */
function rectD(tag: string): string | null {
  const [x, y, w, h] = [num(tag, "x"), num(tag, "y"), num(tag, "width"), num(tag, "height")];
  if (w <= 0 || h <= 0) return null;
  const [rx, ry] = radiiOf(tag, w, h);
  if (rx <= 0 || ry <= 0) return `M${f(x)} ${f(y)}L${f(x + w)} ${f(y)}L${f(x + w)} ${f(y + h)}L${f(x)} ${f(y + h)}Z`;
  const kx = rx * K, ky = ry * K, r = x + w, b = y + h;
  return `M${f(x + rx)} ${f(y)}L${f(r - rx)} ${f(y)}C${f(r - rx + kx)} ${f(y)} ${f(r)} ${f(y + ry - ky)} ${f(r)} ${f(y + ry)}`
    + `L${f(r)} ${f(b - ry)}C${f(r)} ${f(b - ry + ky)} ${f(r - rx + kx)} ${f(b)} ${f(r - rx)} ${f(b)}`
    + `L${f(x + rx)} ${f(b)}C${f(x + rx - kx)} ${f(b)} ${f(x)} ${f(b - ry + ky)} ${f(x)} ${f(b - ry)}`
    + `L${f(x)} ${f(y + ry)}C${f(x)} ${f(y + ry - ky)} ${f(x + rx - kx)} ${f(y)} ${f(x + rx)} ${f(y)}Z`;
}

function pointsD(tag: string, closed: boolean): string | null {
  const nums = (attr(tag, "points") ?? "").trim().split(/[\s,]+/).map(Number).filter((v) => Number.isFinite(v));
  if (nums.length < 4) return null;
  const pairs: string[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pairs.push(`${i === 0 ? "M" : "L"}${f(nums[i])} ${f(nums[i + 1])}`);
  return pairs.join("") + (closed ? "Z" : "");
}

/** The shape as path data. */
function shapeD(kind: ShapeKind, tag: string): string | null {
  if (kind === "path") { const m = D_ATTR.exec(tag); return m === null ? null : (m[2] ?? m[3]); }
  if (kind === "circle") return ellipseD(num(tag, "cx"), num(tag, "cy"), num(tag, "r"), num(tag, "r"));
  if (kind === "ellipse") return ellipseD(num(tag, "cx"), num(tag, "cy"), num(tag, "rx"), num(tag, "ry"));
  if (kind === "rect") return rectD(tag);
  if (kind === "line") return `M${f(num(tag, "x1"))} ${f(num(tag, "y1"))}L${f(num(tag, "x2"))} ${f(num(tag, "y2"))}`;
  return pointsD(tag, kind === "polygon");
}

/** What paints a shape: the fill that reaches it, the rule it fills by and its pen (a group's or the root's, inherited). */
interface Paint { fill: string; fillRule: "evenodd" | "nonzero"; stroke: string; strokeWidth: number; cap: string; join: string; miter: number }

const oneOf = <T extends string>(v: string, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);

/** The fill, the line and its ends / corners a shape is drawn with. */
function penLook(p: Paint): PathTag["pen"] {
  return { fill: p.fill, stroke: p.stroke, cap: oneOf(p.cap, ["butt", "round", "square"], "butt"), join: oneOf(p.join, ["miter", "round", "bevel"], "miter"), miter: p.miter };
}

/** Every tag, so `<g>` nesting can be followed while the shapes are collected. */
const ANY_TAG = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>/g;
const SHAPE_KINDS = new Set(["path", "circle", "ellipse", "rect", "line", "polyline", "polygon"]);

/** A presentation property as the tag states it: the attribute, else a `style` declaration. */
function prop(tag: string, name: string): string | null {
  const style = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
  const inline = (style?.[2] ?? style?.[3] ?? "").match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "i"))?.[1];
  return (attr(tag, name) ?? inline)?.trim() ?? null;
}

/** The line's ends, corners and miter limit a tag starts, given what it inherits. */
function endsOf(attrs: string, inherited: Paint): Pick<Paint, "cap" | "join" | "miter"> {
  const miter = Number.parseFloat(prop(attrs, "stroke-miterlimit") ?? "");
  return { cap: prop(attrs, "stroke-linecap") ?? inherited.cap, join: prop(attrs, "stroke-linejoin") ?? inherited.join, miter: miter >= 1 ? miter : inherited.miter };
}

/** The paint a tag starts, given what it inherits. */
function paintOf(attrs: string, inherited: Paint): Paint {
  const fill = prop(attrs, "fill") ?? inherited.fill;
  const rule = prop(attrs, "fill-rule") ?? inherited.fillRule;
  const stroke = prop(attrs, "stroke") ?? inherited.stroke;
  const width = Number.parseFloat(prop(attrs, "stroke-width") ?? "");
  return {
    ...endsOf(attrs, inherited),
    fill: fill === "inherit" ? inherited.fill : fill, fillRule: rule === "evenodd" ? "evenodd" : "nonzero",
    stroke: stroke === "inherit" ? inherited.stroke : stroke, strokeWidth: Number.isFinite(width) && width >= 0 ? width : inherited.strokeWidth,
  };
}

/** The pen a shape is drawn with: its width, or 0 when no stroke reaches it. */
const penOf = (p: Paint): number => (p.stroke === "none" ? 0 : p.strokeWidth);

/**
 * Every drawn shape's start tag in document order, with its path data, the rule
 * it fills by and whether anything fills it at all. `<g>` nesting is followed so
 * a group's `fill`/`fill-rule` reaches its children (2026-11-20): a stroked
 * outline (`fill="none"`) paints no area, which the region cut has to know.
 * The root <svg> passes its paint and pen down too (2026-11-23): line icons
 * state `fill="none" stroke-width=…` there, on no <g>.
 */
const TAG_CACHE_MAX = 256;
const tagCache = new Map<string, readonly PathTag[]>();

function scanPathTags(markup: string): readonly PathTag[] {
  const out: PathTag[] = [];
  const text = blanked(markup);
  const stack: Paint[] = [{ fill: "#000000", fillRule: "nonzero", stroke: "none", strokeWidth: 1, cap: "butt", join: "miter", miter: 4 }];
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(text); m !== null; m = ANY_TAG.exec(text)) {
    const name = m[2].toLowerCase();
    const closing = m[1] === "/";
    if (name === "g" || name === "svg") {
      if (closing) { if (stack.length > 1) stack.pop(); continue; }
      const own = paintOf(m[3], stack[stack.length - 1]);
      if (/\/\s*>$/.test(m[3])) stack[stack.length - 1] = own;
      else stack.push(own);
      continue;
    }
    if (closing || !SHAPE_KINDS.has(name)) continue;
    const head = m[0];
    const tag = markup.slice(m.index, m.index + head.length);
    const kind = name as ShapeKind;
    const paint = paintOf(m[3], stack[stack.length - 1]);
    out.push({ index: out.length, kind, start: m.index, end: m.index + head.length, d: shapeD(kind, tag),
      selfClosing: /\/\s*>$/.test(head), fillRule: paint.fillRule, paints: paint.fill !== "none", strokeWidth: penOf(paint), pen: penLook(paint) });
  }
  return Object.freeze(out);
}

/** Shared immutable tag list for hot callers that do not mutate the array. */
export function cachedPathTags(markup: string): readonly PathTag[] {
  const hit = tagCache.get(markup);
  if (hit !== undefined) {
    tagCache.delete(markup);
    tagCache.set(markup, hit);
    return hit;
  }
  const built = scanPathTags(markup);
  if (tagCache.size >= TAG_CACHE_MAX) {
    const oldest = tagCache.keys().next().value;
    if (oldest !== undefined) tagCache.delete(oldest);
  }
  tagCache.set(markup, built);
  return built;
}

/** Fast count of editable drawn shapes in `markup` without cloning the tag list. */
export function pathTagCount(markup: string): number {
  return cachedPathTags(markup).length;
}

export function pathTags(markup: string): PathTag[] {
  return cachedPathTags(markup).slice();
}

/** A basic shape's start tag as a <path> with `d`, its geometry attributes removed. */
function asPathTag(t: PathTag, tag: string, d: string): string {
  let rest = tag.replace(new RegExp(`^<${t.kind}\\b`, "i"), "");
  for (const name of GEOMETRY[t.kind]) rest = rest.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`), "");
  return `<path d="${d}"${rest}`;
}

/** The file with shape `index` drawn by `d` (a basic shape becomes a <path>); null when there is no such shape. */
export function withPathD(markup: string, index: number, d: string): string | null {
  const t = cachedPathTags(markup)[index];
  if (t === undefined) return null;
  const old = markup.slice(t.start, t.end);
  if (t.kind === "path") {
    const next = D_ATTR.test(old) ? old.replace(D_ATTR, ` d="${d}"`) : old.replace(/^<path\b/i, `<path d="${d}"`);
    return markup.slice(0, t.start) + next + markup.slice(t.end);
  }
  let after = markup.slice(t.end);
  if (!t.selfClosing) after = after.replace(new RegExp(`</${t.kind}\\s*>`, "i"), "</path>");
  return markup.slice(0, t.start) + asPathTag(t, old, d) + after;
}

/** Many shapes redrawn in ONE pass over the file (the tail cutter's batch write, 2026-11-06). */
export function withPathDs(markup: string, ds: ReadonlyMap<number, string>): string {
  let out = markup;
  const tags = cachedPathTags(markup);
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i];
    const d = ds.get(t.index);
    if (d === undefined) continue;
    const old = out.slice(t.start, t.end);
    if (t.kind === "path") {
      const next = D_ATTR.test(old) ? old.replace(D_ATTR, ` d="${d}"`) : old.replace(/^<path\b/i, `<path d="${d}"`);
      out = out.slice(0, t.start) + next + out.slice(t.end);
      continue;
    }
    let after = out.slice(t.end);
    if (!t.selfClosing) after = after.replace(new RegExp(`</${t.kind}\\s*>`, "i"), "</path>");
    out = out.slice(0, t.start) + asPathTag(t, old, d) + after;
  }
  return out;
}

/** The preview copy: each drawn shape tagged with its number, so a click names the shape it hit. */
export function annotatePaths(markup: string): string {
  let out = markup;
  const tags = cachedPathTags(markup);
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i];
    const name = `<${markup.slice(t.start + 1, t.start + 1 + t.kind.length)}`;
    out = `${out.slice(0, t.start)}${name} data-edit-path="${t.index}"${out.slice(t.start + name.length)}`;
  }
  return out;
}
