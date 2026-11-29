// layers.ts — layer order in edit mode (2026-11-27). Ctrl+] brings the selected
// shapes one step forward, Ctrl+[ sends them one step back, with Shift to the
// front / to the back. A shape trades places only with its SIBLING shapes (the
// same parent element): its transforms and inherited paint never change, and
// groups stay where they are. The order lives in the session's model
// (`PathModel.order`: slot k of the document draws object order[k]), so Undo
// restores it; Finish writes the elements into their new slots.
// EVERY object is in the stack (2026-11-29): an object the session made (split
// off, pasted, filled) stands among its siblings by the file shape it is drawn
// above (`AddedFill.above`, or `.under` below the first one), and a line or
// piece picked inside a bigger shape is split off first, so it moves alone. Pure.

import type { AddedFill, PathModel } from "./model";
import { commit, type EditSession } from "./session";
import { partsToRelease, pickedSubs, release } from "./split";
import { blanked, cachedPathTags, type PathTag } from "./svgdoc";

export type Arrange = "forward" | "backward" | "front" | "back";

/** The objects in document slots: order[k] is drawn at slot k (identity when the model has none or a broken one). */
export function drawOrder(m: PathModel, count: number): number[] {
  const own = m.order;
  const identity = Array.from({ length: count }, (_, i) => i);
  if (own === undefined || own.length !== count) return identity;
  return [...own].sort((a, b) => a - b).every((v, i) => v === i) ? [...own] : identity;
}

/** True when the model draws its objects in another order than the file. */
export function orderChanged(m: PathModel): boolean {
  return m.order !== undefined && m.order.some((v, i) => v !== i);
}

const ANY_TAG = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>/g;

/** Each shape's parent element (its start offset; -1 = none), so only siblings trade places. */
export function shapeParents(markup: string): number[] {
  const tags = cachedPathTags(markup);
  const text = blanked(markup);
  const open: { name: string; at: number }[] = [];
  const parents: number[] = [];
  let next = 0;
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(text); m !== null && next < tags.length; m = ANY_TAG.exec(text)) {
    const name = m[2].toLowerCase();
    if (m[1] === "/") { popTo(open, name); continue; }
    if (m.index === tags[next].start) { parents.push(open.at(-1)?.at ?? -1); next += 1; }
    if (!/\/\s*$/.test(m[3])) open.push({ name, at: m.index });
  }
  return parents;
}

function popTo(open: { name: string }[], name: string): void {
  const at = open.map((o) => o.name).lastIndexOf(name);
  if (at >= 0) open.length = at;
}

/** One sibling group's objects (in slot order) after the move. */
function moveInGroup(group: number[], picked: ReadonlySet<number>, how: Arrange): number[] {
  if (how === "front") return [...group.filter((o) => !picked.has(o)), ...group.filter((o) => picked.has(o))];
  if (how === "back") return [...group.filter((o) => picked.has(o)), ...group.filter((o) => !picked.has(o))];
  const out = how === "forward" ? [...group] : [...group].reverse();
  for (let k = out.length - 2; k >= 0; k--) {
    if (picked.has(out[k]) && !picked.has(out[k + 1])) [out[k], out[k + 1]] = [out[k + 1], out[k]];
  }
  return how === "forward" ? out : out.reverse();
}

/** Where the file's shapes stand: each slot's parent element, and the root <svg> (the parent of a Fill-tool shape). */
interface Doc { parents: readonly number[]; root: number }
/** The stack being arranged: slot k draws object order[k]; the added objects in drawing order. */
export interface Stack { order: number[]; adds: AddedFill[] }

/** The file shape an added object stands by — through other added objects — or null (under everything). */
export function fileAnchor(st: Stack, a: AddedFill): number | null {
  let by = a.like !== undefined ? a.above ?? a.like : a.above;
  for (let hop = 0; by !== null && by >= st.order.length && hop < 64; hop++) {
    const via = st.adds.find((x) => x.owner === by);
    by = via === undefined ? null : via.like ?? via.above;
  }
  return by;
}

const parentOf = (doc: Doc, a: AddedFill): number => (a.like === undefined ? doc.root : doc.parents[a.like] ?? doc.root);

/** After which of its parent's file shapes (by index in `files`) an added object is drawn; -1 = before them all. */
function standsAfter(st: Stack, files: readonly number[], a: AddedFill): number {
  if (a.under !== undefined) return -1;
  const by = fileAnchor(st, a);
  const slot = by === null ? -1 : st.order.indexOf(by);
  return files.reduce((best, o, i) => (st.order.indexOf(o) <= slot ? i : best), -1);
}

/** One parent's objects, bottom to top: its file shapes in their slots, each followed by the added objects standing on it. */
function siblings(st: Stack, doc: Doc, parent: number): number[] {
  const files = st.order.filter((_, k) => doc.parents[k] === parent);
  const mine = st.adds.filter((a) => parentOf(doc, a) === parent).map((a) => ({ owner: a.owner, at: standsAfter(st, files, a) }));
  const on = (i: number): number[] => mine.filter((x) => x.at === i).map((x) => x.owner);
  return [...on(-1), ...files.flatMap((o, i) => [o, ...on(i)])];
}

/** The file shape right under `owner` in a parent's stack, if any. */
function fileUnder(list: readonly number[], owner: number, count: number): number | undefined {
  return list.slice(0, list.indexOf(owner)).reverse().find((o) => o < count);
}

/** An added object where the arranged stack `to` has it: above the file shape now under it, else under the first one. */
function anchored(a: AddedFill, lists: { was: number[]; to: number[] }, count: number): AddedFill {
  const now = fileUnder(lists.to, a.owner, count);
  if (now === fileUnder(lists.was, a.owner, count)) return a;
  const rest: AddedFill = { ...a };
  delete rest.under;
  const first = lists.to.find((o) => o < count);
  if (now !== undefined) return { ...rest, above: now };
  return first === undefined ? a : { ...rest, under: first };
}

/** The stack with one parent's objects in the order `lists.to` (they were in `lists.was`): its slots and its added objects refilled. */
function restacked(st: Stack, doc: Doc, parent: number, lists: { was: number[]; to: number[] }): Stack {
  const count = st.order.length;
  const order = [...st.order];
  const files = lists.to.filter((o) => o < count);
  st.order.flatMap((_, k) => (doc.parents[k] === parent ? [k] : [])).forEach((k, j) => { order[k] = files[j]; });
  const adds = [...st.adds];
  const moved = lists.to.filter((o) => o >= count).map((o) => st.adds.find((a) => a.owner === o) as AddedFill);
  st.adds.flatMap((a, k) => (parentOf(doc, a) === parent ? [k] : [])).forEach((k, j) => { adds[k] = anchored(moved[j], lists, count); });
  return { order, adds };
}

/** Every parent's stack after the move of the picked objects. */
function arrangedStack(st: Stack, doc: Doc, picked: ReadonlySet<number>, how: Arrange): Stack {
  let out = st;
  for (const parent of new Set([...doc.parents, ...st.adds.map((a) => parentOf(doc, a))])) {
    const was = siblings(out, doc, parent);
    out = restacked(out, doc, parent, { was, to: moveInGroup(was, picked, how) });
  }
  return out;
}

/**
 * The session with what is picked arranged — whole objects, and lines or
 * pieces picked inside a bigger shape (split off first, so they move alone).
 * The same session when nothing moves.
 */
export function arrangeSession(source: string, s: EditSession, how: Arrange): EditSession {
  const doc: Doc = { parents: shapeParents(source), root: blanked(source).search(/<svg\b/i) };
  const subs = pickedSubs(s);
  const { model } = release(s.model, partsToRelease(s.model, subs, false));
  const objects = [...new Set(subs.map((k) => model.subs[k].owner))].filter((o): o is number => o !== undefined);
  const st: Stack = { order: drawOrder(model, doc.parents.length), adds: model.adds ?? [] };
  const next = arrangedStack(st, doc, new Set(objects), how);
  if (JSON.stringify(next) === JSON.stringify(st)) return s;
  return { ...commit(s, { ...model, order: next.order, adds: next.adds }), objects };
}

/** Where a shape's whole element ends (its closing tag, when it has one). */
export function elementEnd(text: string, t: PathTag): number {
  if (t.selfClosing) return t.end;
  const close = new RegExp(`</${t.kind}\\s*>`, "ig");
  close.lastIndex = t.end;
  const m = close.exec(text);
  return m === null ? t.end : m.index + m[0].length;
}

/** The file with each slot holding the element `order` puts there (siblings only ever trade slots). */
export function withOrder(markup: string, order: readonly number[]): string {
  const tags = cachedPathTags(markup);
  if (order.length !== tags.length || order.every((v, k) => v === k)) return markup;
  const text = blanked(markup);
  const spans = tags.map((t) => ({ start: t.start, end: elementEnd(text, t) }));
  let out = markup;
  for (let k = spans.length - 1; k >= 0; k--) {
    const from = spans[order[k]];
    out = out.slice(0, spans[k].start) + markup.slice(from.start, from.end) + out.slice(spans[k].end);
  }
  return out;
}
