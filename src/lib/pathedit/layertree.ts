// layertree.ts — the Layers panel's tree (2026-11-29): every object of the
// edit session where it is drawn — inside the file's own container elements
// (`<g>`), topmost first, as Illustrator and Figma list them: the session's
// stack (stack.ts) without the emptied objects. An edit group whose members are
// siblings is a folder, otherwise its members only carry the group's number.
// Also: the selection a click in the list makes, and the small preview of one
// object. Pure.

import { docTree, idOf } from "./doctree";
import { cssToHex } from "./palette";
import { IDENTITY, type AnchorRef, type LayerItem, type PathModel, type SubPath } from "./model";
import { objectData, subsByOwner } from "./objects";
import type { EditSession } from "./session";
import { givenId, isBox, stackOf } from "./stack";
import { cachedPathTags } from "./svgdoc";

export type LayerNode =
  | { key: string; kind: "object"; owner: number; label: string; /** The edit group it is in (1 = the first), or null. */ group: number | null }
  | { key: string; kind: "layer" | "group"; label: string; children: LayerNode[] };

/** What the tree is built from: the file, the model and its whole stack. */
interface Ctx { source: string; m: PathModel; stack: readonly LayerItem[] }

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A file shape's name: its id, else its kind as `<Path>`. */
function shapeName(c: Ctx, owner: number): string {
  const t = cachedPathTags(c.source)[owner];
  if (t === undefined) return "<Path>";
  return idOf(c.source.slice(t.start, t.end)) ?? givenId(c.source, c.stack, owner) ?? `<${cap(t.kind)}>`;
}

function objectNode(c: Ctx, owner: number): LayerNode {
  const at = (c.m.groups ?? []).findIndex((g) => g.includes(owner));
  return { key: `o${owner}`, kind: "object", owner, label: shapeName(c, owner), group: at < 0 ? null : at + 1 };
}

/**
 * The session's Ctrl+G groups whose members ALL stand in this one list become
 * folders, at the topmost member's place; a section of the file that is in the
 * group whole stands in the folder as it is (2027-01-01).
 */
function withFolders(c: Ctx, nodes: LayerNode[]): LayerNode[] {
  let out = nodes;
  (c.m.groups ?? []).forEach((g, i) => {
    const inside = out.filter((n) => n.kind !== "group" && ownersUnder(n).every((o) => g.includes(o)));
    if (inside.length < 2 || inside.flatMap(ownersUnder).length !== g.filter((o) => subsByOwner(c.m).has(o)).length) return;
    const folder: LayerNode = { key: `eg${i + 1}`, kind: "group", label: `Group ${i + 1}`, children: inside };
    const top = out.indexOf(inside[0]);
    out = out.flatMap((n, k) => (k === top ? [folder] : inside.includes(n) ? [] : [n]));
  });
  return out;
}

/** One list's nodes, topmost first; what has nothing drawn in it is not listed. */
function nodesOf(c: Ctx, items: readonly LayerItem[]): LayerNode[] {
  const nodes = items.flatMap((it): LayerNode[] => {
    if (!isBox(it)) return subsByOwner(c.m).has(it) ? [objectNode(c, it)] : [];
    const children = nodesOf(c, it.items);
    return children.length === 0 ? [] : [{ key: `g${it.box}`, kind: "layer", label: docTree(c.source).boxes.get(it.box)?.label ?? "<Group>", children }];
  });
  return withFolders(c, nodes.reverse());
}

/** Every object of the session in its container, topmost first. */
export function layerTree(source: string, m: PathModel): LayerNode[] {
  const stack = stackOf(source, m);
  return nodesOf({ source, m, stack }, stack);
}

/** A row of the list, and the Ctrl+G folder it is in, at any depth (null = none). */
export interface NodePlace { node: LayerNode; folder: LayerNode | null }

function placeIn(nodes: readonly LayerNode[], key: string, folder: LayerNode | null): NodePlace | null {
  for (const node of nodes) {
    if (node.key === key) return { node, folder };
    const found = node.kind === "object" ? null : placeIn(node.children, key, node.kind === "group" ? node : folder);
    if (found !== null) return found;
  }
  return null;
}

/** The row `key`; null when there is no such row. */
export const nodeAt = (source: string, m: PathModel, key: string): NodePlace | null => placeIn(layerTree(source, m), key, null);

/** The objects a row stands for: itself, or everything inside it (topmost first). */
export function ownersUnder(node: LayerNode): number[] {
  return node.kind === "object" ? [node.owner] : node.children.flatMap(ownersUnder);
}

export interface LayerRow { node: LayerNode; depth: number }

/** The tree as the list shows it: every node on its own row, children indented under their container. */
export function layerRows(tree: readonly LayerNode[], depth = 0): LayerRow[] {
  return tree.flatMap((node) => [{ node, depth }, ...(node.kind === "object" ? [] : layerRows(node.children, depth + 1))]);
}

/**
 * The selection a click on a row makes: those objects alone, with no points
 * picked; `additive` (Ctrl / Shift) adds them — or takes them out when all of
 * them are selected already. What was picked with every one of its points is a
 * whole layer like those added to it: no points then, so Delete takes them all.
 */
export function selectOwners(s: EditSession, owners: readonly number[], additive: boolean): EditSession {
  if (!additive) return { ...s, objects: [...owners], selection: [], active: null };
  const all = owners.every((o) => s.objects.includes(o));
  const objects = all ? s.objects.filter((o) => !owners.includes(o)) : [...new Set([...s.objects, ...owners])];
  const ownerOf = (r: AnchorRef): number => s.model.subs[r.sub]?.owner ?? -1;
  const whole = (o: number): boolean => (subsByOwner(s.model).get(o) ?? []).reduce((n, x) => n + x.anchors.length, 0) === s.selection.filter((r) => ownerOf(r) === o).length;
  const asLayers = new Set(all ? [] : objects.filter(whole));
  return { ...s, objects, selection: s.selection.filter((r) => objects.includes(ownerOf(r)) && !asLayers.has(ownerOf(r))), active: null };
}

export interface Thumb { d: string; viewBox: string; fill: string; stroke: string; strokeWidth: number }

/** The box round an object's points and handles, padded by `pad`, as a viewBox. */
function fittedBox(subs: readonly SubPath[], pad: number): string {
  const pts = subs.flatMap((s) => s.anchors.flatMap((a) => [a, ...(a.in ? [a.in] : []), ...(a.out ? [a.out] : [])]));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const [x0, y0] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const r = (n: number): number => Math.round(n * 100) / 100;
  return `${r(x0)} ${r(y0)} ${r(Math.max(...xs) + pad - x0)} ${r(Math.max(...ys) + pad - y0)}`;
}

/** A colour as the file states it: `#RRGGBB` when this app can read it, else the file's own word (the browser can). */
const colour = (css: string): string => cssToHex(css) ?? css;

/** How object `owner` is painted: the file shape it is (or copies), with what the session set on it; a Fill-tool shape has only its fill. */
export function paintOf(source: string, m: PathModel, owner: number): { fill: string; stroke: string } {
  const add = m.adds?.find((a) => a.owner === owner);
  const pen = cachedPathTags(source)[add === undefined ? owner : add.like ?? -1]?.pen ?? { fill: "#000000", stroke: "none" };
  return { fill: m.paint?.[owner] ?? colour(pen.fill), stroke: colour(lineOf(m, owner, pen.stroke)) };
}

/** The line colour drawn: none when expanded or dropped, else the session's (2026-11-30), else the file's. */
const lineOf = (m: PathModel, owner: number, own: string): string => (m.nostroke?.includes(owner) ? "none" : m.strokes?.[owner] ?? own);

/** The small preview of one object: its outline in root units, a box fitted to it and its paint; null when it has no geometry. */
export function objectThumb(source: string, m: PathModel, owner: number): Thumb | null {
  const subs = (subsByOwner(m).get(owner) ?? []).filter((s) => s.anchors.length > 0);
  if (subs.length === 0) return null;
  const strokeWidth = Math.round(2 * (subs[0].halfStroke ?? 0) * 100) / 100;
  const pts = subs.flatMap((s) => s.anchors);
  const size = Math.max(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)), 1);
  return { d: objectData(m, owner, IDENTITY), viewBox: fittedBox(subs, strokeWidth / 2 + size * 0.08), strokeWidth, ...paintOf(source, m, owner) };
}
