// layertree.ts — the Layers panel's tree (2026-11-29): every object of the
// edit session where it is drawn — inside the file's own container elements
// (`<g>`), topmost first, as Illustrator and Figma list them. An object the
// session made (split off, pasted, filled) stands where Finish will write it;
// an edit group whose members are siblings is a folder, otherwise its members
// only carry the group's number. Also: the selection a click in the list
// makes, and the small preview of one object. Pure.

import { drawOrder, fileAnchor, type Stack } from "./layers";
import { cssToHex } from "./palette";
import { IDENTITY, type AddedFill, type PathModel, type SubPath } from "./model";
import { objectData, subsByOwner } from "./objects";
import type { EditSession } from "./session";
import { blanked, cachedPathTags } from "./svgdoc";

export type LayerNode =
  | { key: string; kind: "object"; owner: number; label: string; /** The edit group it is in (1 = the first), or null. */ group: number | null }
  | { key: string; kind: "layer" | "group"; label: string; children: LayerNode[] };

/** A container element of the file: its children in document order — shape slots (numbers) and containers. */
interface Box { key: string; label: string; kids: (Box | number)[] }

const ANY_TAG = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>/g;
const idOf = (attrs: string): string | null => /\sid\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1] ?? null;

const docCache = new Map<string, Box>();

/** The walk over the file's tags: the containers open so far, the next shape slot and how many containers were made. */
interface Walk { source: string; root: Box; open: { name: string; box: Box }[]; next: number; boxes: number }

/** A start tag: a shape takes the next slot of the container it is in; any other element with content becomes a container. */
function openTag(w: Walk, m: RegExpExecArray, shape: boolean): void {
  const top = w.open.at(-1)?.box ?? w.root;
  if (shape) top.kids.push(w.next++);
  if (/\/\s*$/.test(m[3])) return;
  const own = !shape && w.open.length > 0; // the root <svg> and a shape's own content make no container
  const box = own ? { key: `g${w.boxes++}`, label: idOf(w.source.slice(m.index, m.index + m[0].length)) ?? "<Group>", kids: [] } : top;
  if (own) top.kids.push(box);
  w.open.push({ name: m[2].toLowerCase(), box });
}

/** The file's containers and shape slots as a tree (the root <svg> on top). */
function docTree(source: string): Box {
  const hit = docCache.get(source);
  if (hit !== undefined) return hit;
  const tags = cachedPathTags(source);
  const text = blanked(source);
  const w: Walk = { source, root: { key: "root", label: "", kids: [] }, open: [], next: 0, boxes: 0 };
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(text); m !== null; m = ANY_TAG.exec(text)) {
    if (m[1] !== "/") { openTag(w, m, m.index === tags[w.next]?.start); continue; }
    const at = w.open.map((o) => o.name).lastIndexOf(m[2].toLowerCase());
    if (at >= 0) w.open.length = at;
  }
  if (docCache.size >= 64) docCache.clear();
  docCache.set(source, w.root);
  return w.root;
}

const holds = (kid: Box | number, slot: number): boolean => (typeof kid === "number" ? kid === slot : kid.kids.some((k) => holds(k, slot)));
const boxOf = (box: Box, slot: number): Box => box.kids.reduce<Box>((found, k) => (typeof k !== "number" && holds(k, slot) ? boxOf(k, slot) : found), box);

/** What the tree is built from: the file, the model, its stack and each shape's name. */
interface Ctx { root: Box; m: PathModel; st: Stack; names: string[] }

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** One name per file shape: its id, else its kind as `<Path>`. */
function shapeNames(source: string): string[] {
  return cachedPathTags(source).map((t) => idOf(source.slice(t.start, t.end)) ?? `<${cap(t.kind)}>`);
}

function objectNode(c: Ctx, owner: number): LayerNode {
  const at = (c.m.groups ?? []).findIndex((g) => g.includes(owner));
  return { key: `o${owner}`, kind: "object", owner, label: c.names[owner] ?? "<Path>", group: at < 0 ? null : at + 1 };
}

/** An item of one container, bottom to top: a node, the slots it covers (to stand added objects on it), and whether the session added it. */
interface Item { node: LayerNode | null; kid: Box | number | null; added: boolean }

/** Where an added object goes among its container's items: before its `under` shape, after the item holding the shape it stands on, else at the bottom. */
function placeOf(c: Ctx, items: readonly Item[], a: AddedFill): number {
  const slot = (o: number | null | undefined): number => (o === null || o === undefined ? -1 : c.st.order.indexOf(o));
  const under = a.under === undefined ? -1 : items.findIndex((it) => it.kid === slot(a.under));
  if (under >= 0) return under;
  const by = slot(fileAnchor(c.st, a));
  let at = items.findIndex((it) => it.kid !== null && holds(it.kid, by));
  while (at + 1 < items.length && items[at + 1].added) at += 1; // above the added ones already standing there
  return at + 1;
}

/** The session's edit groups whose members are ALL objects of this one list become folders, at the topmost member's place. */
function withFolders(c: Ctx, nodes: LayerNode[]): LayerNode[] {
  let out = nodes;
  (c.m.groups ?? []).forEach((g, i) => {
    const inside = out.filter((n) => n.kind === "object" && g.includes(n.owner));
    if (inside.length < 2 || inside.length !== g.filter((o) => subsByOwner(c.m).has(o)).length) return;
    const folder: LayerNode = { key: `eg${i + 1}`, kind: "group", label: `Group ${i + 1}`, children: inside };
    const top = out.indexOf(inside[0]);
    out = out.flatMap((n, k) => (k === top ? [folder] : inside.includes(n) ? [] : [n]));
  });
  return out;
}

/** One container's nodes, topmost first. */
function nodesOf(c: Ctx, box: Box): LayerNode[] {
  const items: Item[] = box.kids.map((kid) => {
    if (typeof kid !== "number") { const children = nodesOf(c, kid); return { kid, added: false, node: children.length === 0 ? null : { key: kid.key, kind: "layer" as const, label: kid.label, children } }; }
    const owner = c.st.order[kid];
    return { kid, added: false, node: subsByOwner(c.m).has(owner) ? objectNode(c, owner) : null };
  });
  for (const a of c.st.adds) {
    const home = a.like === undefined ? c.root : boxOf(c.root, a.like);
    if (home !== box || !subsByOwner(c.m).has(a.owner)) continue;
    items.splice(placeOf(c, items, a), 0, { kid: null, added: true, node: objectNode(c, a.owner) });
  }
  const nodes = items.map((it) => it.node).filter((n): n is LayerNode => n !== null).reverse();
  return withFolders(c, nodes);
}

/** Every object of the session in its container, topmost first. */
export function layerTree(source: string, m: PathModel): LayerNode[] {
  const count = cachedPathTags(source).length;
  const root = docTree(source);
  return nodesOf({ root, m, st: { order: drawOrder(m, count), adds: m.adds ?? [] }, names: shapeNames(source) }, root);
}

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
 * them are selected already.
 */
export function selectOwners(s: EditSession, owners: readonly number[], additive: boolean): EditSession {
  if (!additive) return { ...s, objects: [...owners], selection: [], active: null };
  const all = owners.every((o) => s.objects.includes(o));
  const objects = all ? s.objects.filter((o) => !owners.includes(o)) : [...new Set([...s.objects, ...owners])];
  const selection = s.selection.filter((r) => objects.includes(s.model.subs[r.sub]?.owner ?? -1));
  return { ...s, objects, selection, active: null };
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
