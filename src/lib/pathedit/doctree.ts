// doctree.ts — the containers of an icon file (2026-11-29; own file
// 2027-01-01): which drawn shapes stand in which element (`<g>`), and where
// each one's text begins and ends. A shape is named by its number in document
// order (svgdoc.ts), a container by its own. The Layers panel lists this tree,
// the session's layer stack starts from it, and Finish writes along it. Pure.

import { blanked, cachedPathTags, type PathTag } from "./svgdoc";

/** The root <svg>'s number. */
export const ROOT = -1;

/** A container element: its number, its name in the list, and its children in document order — shapes (numbers) and containers. */
export interface Box {
  n: number;
  label: string;
  kids: (Box | number)[];
  /** Where its start tag begins and ends, and where its closing tag does, in the file's text. */
  start: number; head: number; foot: number; end: number;
}

export interface DocTree {
  root: Box;
  boxes: ReadonlyMap<number, Box>;
  /** The container each shape stands in. */
  home: readonly number[];
  /** The container each container stands in. */
  up: ReadonlyMap<number, number>;
}

const ANY_TAG = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>/g;
export const idOf = (tag: string): string | null => /\sid\s*=\s*["']([^"']+)["']/.exec(tag)?.[1] ?? null;

/** The walk over the file's tags: the elements open so far (`box`: the container new children go to), the next shape and container numbers. */
interface Walk { source: string; root: Box; open: { name: string; box: Box; own: boolean }[]; next: number; home: number[]; boxes: Map<number, Box>; up: Map<number, number>; made: number }

const newBox = (n: number, label: string, at: { start: number; head: number }): Box => ({ n, label, kids: [], ...at, foot: at.head, end: at.head });

/** A container's own box, put into the one it stands in. */
function opened(w: Walk, m: RegExpExecArray, into: Box): Box {
  const at = { start: m.index, head: m.index + m[0].length };
  const box = newBox(w.made++, idOf(w.source.slice(at.start, at.head)) ?? "<Group>", at);
  into.kids.push(box);
  w.boxes.set(box.n, box);
  w.up.set(box.n, into.n);
  return box;
}

/** A start tag: a shape takes the next number of the container it is in; any other element with content becomes a container. */
function openTag(w: Walk, m: RegExpExecArray, shape: boolean): void {
  const top = w.open.at(-1)?.box ?? w.root;
  if (shape) { top.kids.push(w.next++); w.home.push(top.n); }
  if (/\/\s*$/.test(m[3])) return;
  const first = w.open.length === 0; // the root <svg>; a shape's own content makes no container
  if (first && !shape) { w.root.start = m.index; w.root.head = m.index + m[0].length; }
  w.open.push({ name: m[2].toLowerCase(), box: shape || first ? top : opened(w, m, top), own: !shape });
}

/** A closing tag: the element it closes ends here, and so does everything left open inside it. */
function closeTag(w: Walk, name: string, at: { foot: number; end: number }): void {
  const k = w.open.map((o) => o.name).lastIndexOf(name);
  if (k < 0) return;
  w.open.splice(k).forEach((o, i) => { if (o.own) { o.box.foot = at.foot; o.box.end = i === 0 ? at.end : at.foot; } });
}

function walked(source: string): DocTree {
  const tags = cachedPathTags(source);
  const text = blanked(source);
  const root = { ...newBox(ROOT, "", { start: 0, head: 0 }), foot: source.length, end: source.length };
  const w: Walk = { source, root, open: [], next: 0, home: [], boxes: new Map([[ROOT, root]]), up: new Map(), made: 0 };
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(text); m !== null; m = ANY_TAG.exec(text)) {
    if (m[1] !== "/") openTag(w, m, m.index === tags[w.next]?.start);
    else closeTag(w, m[2].toLowerCase(), { foot: m.index, end: m.index + m[0].length });
  }
  if (w.open.length > 0) closeTag(w, w.open[0].name, { foot: source.length, end: source.length });
  return { root, boxes: w.boxes, home: w.home, up: w.up };
}

const cache = new Map<string, DocTree>();

/** The file's containers and shapes as a tree, the root <svg> on top. */
export function docTree(source: string): DocTree {
  const hit = cache.get(source);
  if (hit !== undefined) return hit;
  const built = walked(source);
  if (cache.size >= 64) cache.clear();
  cache.set(source, built);
  return built;
}

/** Does this child hold (or is it) shape `slot`? */
export const holds = (kid: Box | number, slot: number): boolean => (typeof kid === "number" ? kid === slot : kid.kids.some((k) => holds(k, slot)));
/** Does this child hold (or is it) container `n`? */
export const holdsBox = (kid: Box | number, n: number): boolean => typeof kid !== "number" && (kid.n === n || kid.kids.some((k) => holdsBox(k, n)));
/** Is there a drawn shape in it? Anything else (a title, a text) is no layer. */
export const isLayer = (kid: Box | number): boolean => typeof kid === "number" || kid.kids.some(isLayer);

/** Where a shape's whole element ends (its closing tag, when it has one). */
function elementEnd(text: string, t: PathTag): number {
  if (t.selfClosing) return t.end;
  const close = new RegExp(`</${t.kind}\\s*>`, "ig");
  close.lastIndex = t.end;
  const m = close.exec(text);
  return m === null ? t.end : m.index + m[0].length;
}

/** A child's whole element in the file's text. */
export function spanOf(source: string, kid: Box | number): { start: number; end: number } {
  if (typeof kid !== "number") return kid;
  const tag = cachedPathTags(source)[kid];
  return { start: tag.start, end: elementEnd(source, tag) };
}

/** The texts round a container's layers — before the first, between two, after the last: line breaks, and whatever is no layer. */
export function gapsOf(source: string, box: Box): string[] {
  const spans = box.kids.filter(isLayer).map((k) => spanOf(source, k));
  return [...spans, { start: box.foot, end: box.foot }].map((s, i) => source.slice(i === 0 ? box.head : spans[i - 1].end, s.start));
}

/** Only line breaks, spaces and comments. */
export const isBlank = (text: string): boolean => text.replace(/<!--[\s\S]*?-->/g, "").trim() === "";

/** The containers from `n` up to the root, `n` first. */
export function chainOf(t: DocTree, n: number): number[] {
  const out: number[] = [];
  for (let at: number | undefined = n; at !== undefined && at !== ROOT; at = t.up.get(at)) out.push(at);
  return [...out, ROOT];
}
