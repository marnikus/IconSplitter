// copies.ts — shapes a file draws a second time, with `<use href="#id">`
// (2027-01-01; five real icons do). The copy takes the shape with everything
// its own tag says: written out of its group — the group's scale now on its own
// tag — the copy would be scaled twice. So such a shape stays in its group, and
// a group that holds such a shape or a copy is not taken apart. Pure.

import { docTree, gapsOf, idOf } from "./doctree";
import type { LayerItem } from "./model";
import { isBox } from "./stack";
import { cachedPathTags } from "./svgdoc";

const USE = /<use\b[^>]*?\shref\s*=\s*["']#([^"']+)["']|<use\b[^>]*?\sxlink:href\s*=\s*["']#([^"']+)["']/gi;

/** The names of what the file draws again. */
const usedIds = (source: string): Set<string> => new Set([...source.matchAll(USE)].map((m) => m[1] ?? m[2]));

/** Is this layer itself drawn again somewhere? */
function isCopied(source: string, ids: ReadonlySet<string>, it: LayerItem): boolean {
  const at = isBox(it) ? docTree(source).boxes.get(it.box) : cachedPathTags(source)[it];
  if (at === undefined) return false;
  const id = idOf(source.slice(at.start, isBox(it) ? docTree(source).boxes.get(it.box)?.head : at.end));
  return id !== null && ids.has(id);
}

/** Does container `n` draw a copy among its own layers? A copy is no layer: nothing would say where it goes. */
function drawsCopy(source: string, n: number): boolean {
  const box = docTree(source).boxes.get(n);
  return box !== undefined && /<use\b/i.test(gapsOf(source, box).join("").replace(/<!--[\s\S]*?-->/g, ""));
}

/** Must this group stay because of what the file draws again? `items`: the layers in it. */
export function heldByCopies(source: string, n: number, items: readonly LayerItem[]): boolean {
  const ids = usedIds(source);
  return drawsCopy(source, n) || (ids.size > 0 && items.some((it) => isCopied(source, ids, it)));
}

/** Would this tree take a shape the file draws again out of the group it is written in? */
export function movesCopied(source: string, tree: readonly LayerItem[]): boolean {
  const ids = usedIds(source);
  if (ids.size === 0) return false;
  const t = docTree(source);
  const wrong = (list: readonly LayerItem[], into: number): boolean => list.some((it) => {
    const home = isBox(it) ? t.up.get(it.box) : t.home[it];
    return (home !== undefined && home !== into && isCopied(source, ids, it)) || (isBox(it) && wrong(it.items, it.box));
  });
  return wrong(tree, t.root.n);
}
