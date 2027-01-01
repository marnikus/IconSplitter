// treewrite.ts — the icon file with its elements where the session's layers
// stand (2027-01-01). Every shape and every group is its own piece of the
// file's text; the pieces are put together along the stack (stack.ts), and
// whatever lies between them — line breaks, a title, a text — keeps its place.
// A layer that left its group takes the group's look along (adopt.ts); a group
// that is gone leaves only what was no layer in it. With nothing moved the text
// comes out byte for byte as it was. Pure.

import { adopted, withAttr } from "./adopt";
import { chainOf, docTree, gapsOf, holds, holdsBox, isBlank, isLayer, ROOT, spanOf, type Box } from "./doctree";
import { idOf } from "./doctree";
import type { LayerBox, LayerItem, PathModel } from "./model";
import { givenId, hasBox, isBox, nativeHome, ownersIn, stackOf } from "./stack";
import { cachedPathTags } from "./svgdoc";

/** What goes in: the file's text with its shapes already redrawn, the session's model, and how one shape's element is written. */
export interface TreeJob {
  markup: string;
  model: PathModel;
  /** The element of an object the session made, as the shape it is drawn like stands in the file; "" = nothing left of it. */
  addedTag: (owner: number) => string;
  /** File shapes that are not written: nothing is left of them. */
  gone?: readonly number[];
  /** Something added to an object's start tag (the artboard's numbers). */
  mark?: (tag: string, owner: number) => string;
}

interface Ctx extends TreeJob { tree: readonly LayerItem[] }

const START = /^<[^>]*>/;

/** An element with its start tag fitted to the place it is in now. */
function fitted(c: Ctx, text: string, it: LayerItem, into: readonly number[]): string {
  const from = isBox(it) ? docTree(c.markup).up.get(it.box) ?? ROOT : nativeHome(c.markup, c.model, it);
  const tag = START.exec(text)?.[0] ?? "";
  const id = idOf(tag) === null ? givenId(c.markup, c.tree, it) : null;
  const named = id === null ? tag : withAttr(tag, "id", id);
  return adopted(named, c.markup, { from, to: into[0], into }) + text.slice(tag.length);
}

function shapeText(c: Ctx, owner: number, into: readonly number[]): string {
  if (c.gone?.includes(owner)) return "";
  const inFile = owner < cachedPathTags(c.markup).length;
  const span = inFile ? spanOf(c.markup, owner) : null;
  const own = span === null ? c.addedTag(owner) : c.markup.slice(span.start, span.end);
  if (own === "") return "";
  const text = fitted(c, own, owner, into);
  const tag = START.exec(text)?.[0] ?? "";
  return c.mark === undefined ? text : c.mark(tag, owner) + text.slice(tag.length);
}

function boxText(c: Ctx, it: LayerBox, into: readonly number[]): string {
  const box = docTree(c.markup).boxes.get(it.box) as Box;
  const head = fitted(c, c.markup.slice(box.start, box.head), it, into);
  const body = bodyText(c, box, { items: it.items, path: [it.box, ...into] });
  if (ownersIn(it.items).length > 0 && isBlank(body) && /^<g[\s>]/.test(head)) return ""; // all its shapes were deleted (2027-01-01)
  return head + body + c.markup.slice(box.foot, box.end);
}

/** What stays of a group that is gone: the group round whatever in it was no layer; "" when that is nothing. */
function leftOver(c: Ctx, kid: Box | number): string {
  if (typeof kid === "number" || hasBox(c.tree, kid.n)) return "";
  const inner = bodyText(c, kid, { items: [], path: chainOf(docTree(c.markup), kid.n) });
  return isBlank(inner) ? "" : c.markup.slice(kid.start, kid.head) + inner + c.markup.slice(kid.foot, kid.end);
}

/** Which of a container's own children (by place) this layer comes from, or -1 for one from elsewhere. */
const originOf = (kids: readonly (Box | number)[], it: LayerItem): number => kids.findIndex((k) => (isBox(it) ? holdsBox(k, it.box) : holds(k, it)));

/**
 * The texts between a container's layers, each at the number of its own
 * layers that now stand before it: they keep their place by count, so layers
 * that only changed places trade them.
 */
function placedGaps(c: Ctx, box: Box, origins: readonly number[]): string[] {
  const kids = box.kids.filter(isLayer);
  const out = Array.from({ length: origins.filter((o) => o >= 0).length + 1 }, () => "");
  let before = 0;
  gapsOf(c.markup, box).forEach((gap, k) => {
    const came = k === 0 ? 1 : origins.filter((o) => o === k - 1).length;
    if (k > 0) before += came;
    out[before] += (k === 0 ? "" : leftOver(c, kids[k - 1])) + (came === 0 && isBlank(gap) ? "" : gap);
  });
  return out;
}

/** A container's content: its layers in their order, a newcomer right after the layer under it. */
function bodyText(c: Ctx, box: Box, now: { items: readonly LayerItem[]; path: readonly number[] }): string {
  const origins = now.items.map((it) => originOf(box.kids.filter(isLayer), it));
  const gaps = placedGaps(c, box, origins);
  let out = gaps[0], passed = 0;
  now.items.forEach((it, i) => {
    if (origins[i] >= 0 && passed > 0) out += gaps[passed];
    if (origins[i] >= 0) passed += 1;
    out += isBox(it) ? boxText(c, it, now.path) : shapeText(c, it, now.path);
  });
  return passed > 0 ? out + gaps[passed] : out;
}

/** The file's text with every layer where the session has it. */
export function withTree(job: TreeJob): string {
  const c: Ctx = { ...job, tree: stackOf(job.markup, job.model) };
  const { root } = docTree(job.markup);
  return job.markup.slice(0, root.head) + bodyText(c, root, { items: c.tree, path: [ROOT] }) + job.markup.slice(root.foot);
}
