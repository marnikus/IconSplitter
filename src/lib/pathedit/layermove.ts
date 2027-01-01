// layermove.ts — layers dropped somewhere else in the Layers panel
// (2027-01-01, user: "make dragging layers in the layer panel possible, also
// changing layers between groups"). The dragged rows — shapes, file groups,
// Ctrl+G groups, several at once — leave their place and land above or below a
// row, or on top inside a group's row; in another group too. They look as they
// did (treewrite.ts writes what they inherited), a file group left empty is
// gone, and a shape dropped among a Ctrl+G group's members joins that group,
// one taken out leaves it. One undo step. Pure.

import { movesCopied } from "./copies";
import { liveOwners } from "./layers";
import { layerTree, nodeAt, ownersUnder, type LayerNode, type NodePlace } from "./layertree";
import type { LayerBox, LayerItem, PathModel } from "./model";
import { commit, sameTree, type EditSession } from "./session";
import { isBox, ownersIn, stackOf } from "./stack";

/** Where: above or below the row `key` (a LayerNode's key), or — a group's row — on top inside it. */
export interface Drop { at: "above" | "below" | "inside"; key: string }

/** Stands in the tree where the dropped layers will go. */
const HERE = -1;

type Items = readonly LayerItem[];

/** The list with the mark next to the first layer `hit` names, at any depth. */
function marked(list: Items, hit: (it: LayerItem) => boolean, above: boolean): LayerItem[] {
  return list.flatMap((it): LayerItem[] => {
    if (hit(it)) return above ? [it, HERE] : [HERE, it];
    return [isBox(it) ? { box: it.box, items: marked(it.items, hit, above) } : it];
  });
}

/** The list with the mark on top inside file group `n`. */
const markedInside = (list: Items, n: number): LayerItem[] =>
  list.map((it) => (!isBox(it) ? it : { box: it.box, items: it.box === n ? [...it.items, HERE] : markedInside(it.items, n) }));

const boxOf = (node: LayerNode): number => Number(node.key.slice(1));

/** The tree with the place of the drop marked: beside a layer, inside a file group, or on top in (beside all of) a Ctrl+G folder. */
function withMark(tree: Items, to: Drop, node: LayerNode): LayerItem[] {
  if (node.kind === "group") { // its rows are listed topmost first
    const by = to.at === "below" ? node.children[node.children.length - 1] : node.children[0];
    return withMark(tree, { at: to.at === "below" ? "below" : "above", key: by.key }, by);
  }
  if (node.kind === "layer" && to.at === "inside") return markedInside(tree, boxOf(node));
  const hit = (it: LayerItem): boolean => (node.kind === "layer" ? isBox(it) && it.box === boxOf(node) : node.kind === "object" && it === node.owner);
  return marked(tree, hit, to.at !== "below");
}

/** What is dragged: shapes by themselves, whole file groups, and what leaves the Ctrl+G folder it was in. */
interface Load { shapes: ReadonlySet<number>; boxes: ReadonlySet<number>; leaving: ReadonlySet<number>; owners: number[] }

/** The layers a row stands for: a Ctrl+G folder's are those in it. */
const layersOf = (node: LayerNode): LayerNode[] => (node.kind === "group" ? node.children : [node]);

function loadOf(rows: readonly NodePlace[]): Load {
  const layers = rows.flatMap(({ node }) => layersOf(node));
  return {
    shapes: new Set(layers.flatMap((n) => (n.kind === "object" ? [n.owner] : []))),
    boxes: new Set(layers.flatMap((n) => (n.kind === "layer" ? [boxOf(n)] : []))),
    leaving: new Set(rows.flatMap(({ node, folder }) => (folder === null ? [] : ownersUnder(node)))),
    owners: [...new Set(layers.flatMap(ownersUnder))],
  };
}

/** The dragged layers taken out of the list, in the order they are drawn in; a file group nothing is left in goes too. */
function taken(list: Items, load: Load, live: ReadonlySet<number>): { left: LayerItem[]; out: LayerItem[] } {
  const left: LayerItem[] = [], out: LayerItem[] = [];
  for (const it of list) {
    const goes = isBox(it) ? load.boxes.has(it.box) : load.shapes.has(it);
    if (goes) { out.push(it); continue; }
    if (!isBox(it)) { left.push(it); continue; }
    const inner = taken(it.items, load, live);
    out.push(...inner.out);
    if (ownersIn(inner.left).some((o) => o === HERE || live.has(o))) left.push({ box: it.box, items: inner.left });
  }
  return { left, out };
}

const landed = (list: Items, out: Items): LayerItem[] =>
  list.flatMap((it) => (isBox(it) ? [{ box: it.box, items: landed(it.items, out) }] : it === HERE ? out : [it]));

const boxesIn = (list: Items): LayerBox[] => list.filter(isBox).flatMap((b) => [b, ...boxesIn(b.items)]);

/** The Ctrl+G groups after the drop: dropped into one = a member of it and of no other; what is taken out of its folder leaves it. */
function regrouped(m: PathModel, load: Load, into: readonly number[] | null): number[][] {
  const out = into === null ? load.leaving : new Set(load.owners);
  return (m.groups ?? []).map((g) => (g === into ? [...new Set([...g, ...load.owners])].sort((a, b) => a - b) : g.filter((o) => !out.has(o))))
    .filter((g) => g.length > 1).sort((a, b) => a[0] - b[0]);
}

/** The Ctrl+G group the drop lands in: that of the row it is dropped inside, or among whose members it lands. */
function groupOfDrop(m: PathModel, to: Drop, at: NodePlace): readonly number[] | null {
  const folder = at.node.kind === "group" && to.at === "inside" ? at.node : at.folder;
  return folder === null ? null : m.groups?.[Number(folder.key.slice(2)) - 1] ?? null;
}

function dropped(source: string, m: PathModel, rows: readonly string[], to: Drop): { model: PathModel; owners: number[] } | null {
  const from = rows.map((key) => nodeAt(source, m, key)).filter((r): r is NodePlace => r !== null);
  const at = nodeAt(source, m, to.key);
  if (at === null || from.length === 0) return null;
  const load = loadOf(from);
  const tree = withMark(stackOf(source, m), to, at.node);
  if (boxesIn(tree).some((b) => load.boxes.has(b.box) && ownersIn(b.items).includes(HERE))) return null; // into itself
  const into = groupOfDrop(m, to, at);
  const { left, out } = taken(tree, load, liveOwners(m));
  const now = landed(left, out);
  return movesCopied(source, now) ? null : { model: { ...m, tree: now, groups: regrouped(m, load, into) }, owners: load.owners };
}

/** Can these rows be dropped there? Never a group into itself, nor a shape the file draws again out of its group (copies.ts). */
export const canDrop = (source: string, s: EditSession, rows: readonly string[], to: Drop): boolean => dropped(source, s.model, rows, to) !== null;

/** The session with the layers of these rows dropped there, and selected; dropped where they are, the drawing stays as it is. */
export function dropSession(source: string, s: EditSession, rows: readonly string[], to: Drop): EditSession {
  const now = dropped(source, s.model, rows, to);
  if (now === null) return s;
  const { model, owners } = now;
  const still = sameTree({ subs: [], tree: stackOf(source, s.model) }, model) && JSON.stringify(s.model.groups ?? []) === JSON.stringify(model.groups);
  const same = owners.length === s.objects.length && owners.every((o) => s.objects.includes(o));
  return { ...(still ? s : commit(s, model)), objects: same ? s.objects : owners, selection: same ? s.selection : [], active: null };
}

/**
 * The rows that go when row `key` is dragged: all selected ones when it is one
 * of them (a group selected whole as its own row), else it alone — also a layer
 * inside a selected group: that one is taken out of it.
 */
export function draggedRows(source: string, s: EditSession, key: string): string[] {
  const picked = (node: LayerNode): boolean => ownersUnder(node).every((o) => s.objects.includes(o));
  const roots = (nodes: readonly LayerNode[]): string[] => nodes.flatMap((n) => (picked(n) ? [n.key] : n.kind === "object" ? [] : roots(n.children)));
  const all = roots(layerTree(source, s.model));
  return all.includes(key) ? all : [key];
}
