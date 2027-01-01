// stack.ts — the session's layers as ONE tree (2027-01-01): every object and
// every group of the file where it is drawn, bottom to top. The file's own tree
// (doctree.ts) is where it starts; moving a layer or a group, dropping it in
// another group and ungrouping change `PathModel.tree`, so Undo restores it.
// An object the session made since (split off, pasted, filled) is not in the
// kept tree yet: it stands by its anchor — right above the shape it came from,
// or, for the Fill tool, above whatever of the root holds the shape it sits on.
// The Layers panel, the artboard and Finish all read the same stack. Pure.

import { docTree, gapsOf, idOf, isBlank, isLayer, type Box } from "./doctree";
import type { AddedFill, LayerBox, LayerItem, PathModel } from "./model";

/** The objects in these layers, bottom to top. */
export const ownersIn = (items: readonly LayerItem[]): number[] => items.flatMap((it) => (typeof it === "number" ? [it] : ownersIn(it.items)));
export const isBox = (it: LayerItem): it is LayerBox => typeof it !== "number";

const files = new WeakMap<Box, LayerItem[]>();

/** The file's own layers. */
export function fileStack(source: string): LayerItem[] {
  const { root } = docTree(source);
  const hit = files.get(root);
  if (hit !== undefined) return hit;
  const of = (box: Box): LayerItem[] => box.kids.filter(isLayer).map((k) => (typeof k === "number" ? k : { box: k.n, items: of(k) }));
  const built = of(root);
  files.set(root, built);
  return built;
}

/** A list of layers inside the tree, and where in it the layer `owner` stands. */
interface Place { list: LayerItem[]; at: number }

function placeOf(list: LayerItem[], owner: number): Place | null {
  const at = list.indexOf(owner);
  if (at >= 0) return { list, at };
  for (const it of list) {
    const found = isBox(it) ? placeOf(it.items, owner) : null;
    if (found !== null) return found;
  }
  return null;
}

const copied = (items: readonly LayerItem[]): LayerItem[] => items.map((it) => (isBox(it) ? { box: it.box, items: copied(it.items) } : it));

/** The layer an object the session made stands on: through others made after the tree was kept, down to one that is in it; null = under everything. */
function standsOn(adds: ReadonlyMap<number, AddedFill>, a: AddedFill): number | null {
  let by = a.above ?? a.like ?? null;
  for (let hop = 0; by !== null && hop < 64; hop++) {
    const via = adds.get(by);
    if (via === undefined) return by;
    by = via.above ?? via.like ?? null;
  }
  return by;
}

const keyOf = (it: LayerItem): string => (isBox(it) ? `g${it.box}` : `o${it}`);

/** Puts one new object into the tree: after the layer it stands on and the new ones already standing there. */
function put(tree: LayerItem[], a: AddedFill, on: number | null, standing: Map<string, number>): void {
  const found = on === null ? null : a.like === undefined ? { list: tree, at: tree.findIndex((it) => ownersIn([it]).includes(on)) } : placeOf(tree, on);
  const place = found === null || found.at < 0 ? { list: tree, at: -1 } : found;
  const key = place.at < 0 ? "bottom" : keyOf(place.list[place.at]);
  const before = standing.get(key) ?? 0;
  place.list.splice(place.at + 1 + before, 0, a.owner);
  standing.set(key, before + 1);
}

/** Every layer of the session, bottom to top — emptied objects too (they hold their place in the file). */
export function stackOf(source: string, m: PathModel): LayerItem[] {
  const base = m.tree ?? fileStack(source);
  const kept = new Set(ownersIn(base));
  const fresh = (m.adds ?? []).filter((a) => !kept.has(a.owner));
  if (fresh.length === 0) return base;
  const tree = copied(base);
  const byOwner = new Map(fresh.map((a) => [a.owner, a]));
  const standing = new Map<string, number>();
  for (const a of fresh) put(tree, a, standsOn(byOwner, a), standing);
  return tree;
}

/** The container of the file an object is drawn like: a shape's own, a copy's that of the shape it copies, the root for a Fill-tool shape. */
export function nativeHome(source: string, m: PathModel, owner: number): number {
  const { home, root } = docTree(source);
  const like = (m.adds ?? []).find((a) => a.owner === owner)?.like;
  return home[owner] ?? (like === undefined ? undefined : home[like]) ?? root.n;
}

export const hasBox = (items: readonly LayerItem[], n: number): boolean => items.some((it) => isBox(it) && (it.box === n || hasBox(it.items, n)));

/** A group that is gone hands its name to the only thing it held: the shape of the group "top-bun" is "top-bun" now. Null when it has none to give. */
export function givenId(source: string, tree: readonly LayerItem[], it: LayerItem): string | null {
  const { boxes, home, up } = docTree(source);
  const from = boxes.get((isBox(it) ? up.get(it.box) : home[it]) ?? -1);
  if (from === undefined || from.n < 0 || from.kids.length !== 1 || hasBox(tree, from.n)) return null;
  return gapsOf(source, from).every(isBlank) ? idOf(source.slice(from.start, from.head)) : null;
}
