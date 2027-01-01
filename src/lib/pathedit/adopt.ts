// adopt.ts — what a layer takes along when it leaves its group (2027-01-01).
// A group gives its shapes a place (`transform`), a paint (`fill`, `stroke` …)
// and an opacity. A layer that now stands in another group, or in none, must
// look as before, so its own element gets what it had from the old group and
// would not get from the new one: the move between the two places, every
// inherited value that differs, and the opacity of the groups it left. Pure.

import { multiply, parseTransform, type Matrix } from "../upload/geom/matrix";
import { chainOf, docTree, type DocTree } from "./doctree";
import { invertAffine } from "./model";

/** What a shape inherits, with the value it has when nothing states one. */
const INHERITED: Readonly<Record<string, string>> = {
  fill: "#000000", "fill-rule": "nonzero", "fill-opacity": "1", "clip-rule": "nonzero", color: "#000000",
  stroke: "none", "stroke-width": "1", "stroke-linecap": "butt", "stroke-linejoin": "miter", "stroke-miterlimit": "4",
  "stroke-dasharray": "none", "stroke-dashoffset": "0", "stroke-opacity": "1", "paint-order": "normal", visibility: "visible",
};

const attrOf = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m === null ? null : m[2] ?? m[3] ?? "";
};

/** A property as the tag itself states it: in its `style` (which wins), else as an attribute. */
export function ownProp(tag: string, name: string): string | null {
  const inline = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "i").exec(attrOf(tag, "style") ?? "")?.[1];
  return (inline ?? attrOf(tag, name))?.trim() ?? null;
}

/** The effects that belong to a group as a whole: without the group the drawing would change. */
const WHOLE = ["clip-path", "mask", "filter", "class", "mix-blend-mode"];

/** Can this container's start tag be taken away, its look handed to what is in it? */
export const canOpen = (tag: string): boolean => /^<g[\s>]/i.test(tag) && WHOLE.every((name) => ownProp(tag, name) === null) && !/transform/i.test(attrOf(tag, "style") ?? "");

const startTag = (source: string, t: DocTree, n: number): string => { const b = t.boxes.get(n); return b === undefined ? "" : source.slice(b.start, b.head); };

/** The value of `name` that reaches the children of container `n`, or null when nothing up to the root states one. */
function inherited(source: string, t: DocTree, n: number, name: string): string | null {
  for (const at of chainOf(t, n)) {
    const own = ownProp(startTag(source, t, at), name);
    if (own !== null && own !== "inherit") return own;
  }
  return null;
}

/** The place container `n` gives its children, in the root's units. */
const placeOf = (source: string, t: DocTree, n: number): Matrix =>
  chainOf(t, n).slice(0, -1).reverse().reduce((m, at) => multiply(m, parseTransform(attrOf(startTag(source, t, at), "transform"))), parseTransform(null));

const round = (v: number): string => String(Object.is(v, -0) ? 0 : Number(v.toPrecision(9)));
const matrixText = (m: Matrix): string => `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((v) => round(Math.abs(v) < 1e-9 ? 0 : v)).join(" ")})`;
const isIdentity = (m: Matrix): boolean => [m.a - 1, m.b, m.c, m.d - 1, m.e, m.f].every((v) => Math.abs(v) < 1e-9);

/** The move from the units of container `from` to those of `to`: the transforms it leaves, as the file states them, or one matrix when it also enters others. "" = none. */
function moveText(source: string, t: DocTree, from: number, to: number): string {
  const chain = chainOf(t, from);
  const at = chain.indexOf(to);
  if (at >= 0) return chain.slice(0, at).reverse().map((n) => attrOf(startTag(source, t, n), "transform") ?? "").filter((x) => x.trim() !== "").join(" ");
  const m = multiply(invertAffine(placeOf(source, t, to)), placeOf(source, t, from));
  return isIdentity(m) ? "" : matrixText(m);
}

/** A start tag with the attribute set: in its place, else as the last one. */
export function withAttr(tag: string, name: string, value: string): string {
  const old = new RegExp(`(\\s${name}\\s*=\\s*)("[^"]*"|'[^']*')`);
  return old.test(tag) ? tag.replace(old, (_, lead: string) => `${lead}"${value}"`) : tag.replace(/\s*(\/?>)$/, (_, close: string) => ` ${name}="${value}"${close}`);
}

/** The opacity of the groups it is no longer in, times its own. */
function withOpacity(tag: string, source: string, t: DocTree, left: readonly number[]): string {
  const over = left.reduce((v, n) => v * Number.parseFloat(ownProp(startTag(source, t, n), "opacity") ?? "1"), 1);
  if (!(over < 1)) return tag;
  const value = round(over * Number.parseFloat(ownProp(tag, "opacity") ?? "1"));
  return /opacity\s*:/i.test(attrOf(tag, "style") ?? "") ? tag.replace(/(["';\s])opacity\s*:\s*[^;"']+/i, `$1opacity:${value}`) : withAttr(tag, "opacity", value);
}

/** Where a layer goes: the container it was drawn in, the one it is in now, and all it is in now (the root last). */
export interface Move { from: number; to: number; into: readonly number[] }

/** What it inherited in the one place and would not in the other, and states nowhere itself. */
function lost(tag: string, source: string, t: DocTree, move: Move): [string, string][] {
  return Object.entries(INHERITED).flatMap(([name, initial]): [string, string][] => {
    if (ownProp(tag, name) !== null) return [];
    const had = inherited(source, t, move.from, name) ?? initial;
    return had === (inherited(source, t, move.to, name) ?? initial) ? [] : [[name, had]];
  });
}

/** The start tag of a layer that moved from container `from` to `to`, looking as it did. */
export function adopted(tag: string, source: string, move: Move): string {
  if (move.from === move.to) return tag;
  const t = docTree(source);
  const shift = moveText(source, t, move.from, move.to);
  const placed = shift === "" ? tag : withAttr(tag, "transform", `${shift} ${attrOf(tag, "transform") ?? ""}`.trim());
  const painted = lost(tag, source, t, move).reduce((out, [name, value]) => withAttr(out, name, value), placed);
  return withOpacity(painted, source, t, chainOf(t, move.from).filter((n) => !move.into.includes(n)));
}
