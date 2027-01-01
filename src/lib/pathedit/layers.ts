// layers.ts — layer order in edit mode (2026-11-27). Ctrl+] brings what is
// selected one layer forward, Ctrl+[ sends it one layer back, with Shift to the
// front / to the back. A layer passes its SIBLINGS — what stands beside it in
// the same group — and a group is one layer (2027-01-01, user: "groups also
// should be moved up / down as layers"): a file group or a Ctrl+G group that is
// selected whole moves whole, and a neighbour group is passed in one step. A
// part of a group moves inside it. So transforms and inherited paint never
// change here. The stack lives in the session's model (`PathModel.tree`), so
// Undo restores it. EVERY object is in it (2026-11-29), and a line or piece
// picked inside a bigger shape is split off first, so it moves alone. Pure.

import type { LayerItem, PathModel } from "./model";
import { commit, type EditSession } from "./session";
import { partsToRelease, pickedSubs, release } from "./split";
import { isBox, ownersIn, stackOf } from "./stack";

export type Arrange = "forward" | "backward" | "front" | "back";

/** The file's shapes in the order they are drawn (the file's own when the model has no tree). */
export function drawOrder(m: PathModel, count: number): number[] {
  return m.tree === undefined ? Array.from({ length: count }, (_, i) => i) : ownersIn(m.tree).filter((o) => o < count);
}

/** A list after the move of the picked ones among it. */
function movedAmong<T>(list: readonly T[], picked: (it: T) => boolean, how: Arrange): T[] {
  if (how === "front") return [...list.filter((it) => !picked(it)), ...list.filter(picked)];
  if (how === "back") return [...list.filter(picked), ...list.filter((it) => !picked(it))];
  const out = how === "forward" ? [...list] : [...list].reverse();
  for (let k = out.length - 2; k >= 0; k--) {
    if (picked(out[k]) && !picked(out[k + 1])) [out[k], out[k + 1]] = [out[k + 1], out[k]];
  }
  return how === "forward" ? out : out.reverse();
}

interface Moving { picked: ReadonlySet<number>; live: ReadonlySet<number>; groups: readonly (readonly number[])[]; how: Arrange }

/** One layer among its siblings: a shape, a file group, or what a Ctrl+G group holds when it lies together. */
type Unit = LayerItem[];

/** How many layers from `at` on are all there is of one Ctrl+G group (shapes, and file groups that are in it whole); 1 = the layer stands by itself. */
function runLength(list: readonly LayerItem[], at: number, c: Moving): number {
  const first = drawnIn(c, [list[at]])[0];
  const left = new Set((c.groups.find((g) => g.includes(first)) ?? []).filter((o) => c.live.has(o)));
  for (let k = at; k < list.length && left.size > 0; k++) {
    const drawn = drawnIn(c, [list[k]]);
    if (!drawn.every((o) => left.delete(o))) return 1;
    if (left.size === 0) return k - at + 1;
  }
  return 1;
}

/** The layers of one list, a Ctrl+G group that lies together in it as one. */
function unitsOf(list: readonly LayerItem[], c: Moving): Unit[] {
  const out: Unit[] = [];
  for (let i = 0; i < list.length; i += out[out.length - 1].length) out.push(list.slice(i, i + runLength(list, i, c)));
  return out;
}

const drawnIn = (c: Moving, items: readonly LayerItem[]): number[] => ownersIn(items).filter((o) => c.live.has(o));
const isPicked = (c: Moving, u: Unit): boolean => drawnIn(c, u).every((o) => c.picked.has(o));

/** A layer that holds picked ones but is not picked whole: they move inside it. */
function inside(u: Unit, c: Moving): Unit {
  if (isPicked(c, u) || !drawnIn(c, u).some((o) => c.picked.has(o))) return u;
  if (u.length > 1) return movedAmong(u.flatMap((it) => inside([it], c)), (it) => isPicked(c, [it]), c.how);
  return isBox(u[0]) ? [{ box: u[0].box, items: arranged(u[0].items, c) }] : u;
}

/** One list after the move; layers with nothing drawn in them (emptied shapes) keep their place. */
function arranged(list: readonly LayerItem[], c: Moving): LayerItem[] {
  const shown = (it: LayerItem): boolean => drawnIn(c, [it]).length > 0;
  const units = unitsOf(list.filter(shown), c).map((u) => inside(u, c));
  const next = movedAmong(units, (u) => isPicked(c, u), c.how).flat();
  let k = 0;
  return list.map((it) => (shown(it) ? next[k++] : it));
}

/** The objects that have something drawn. */
export const liveOwners = (m: PathModel): Set<number> => new Set(m.subs.map((x) => x.owner).filter((o): o is number => o !== undefined));

/**
 * The session with what is picked arranged — groups, whole objects, and lines
 * or pieces picked inside a bigger shape (split off first, so they move alone).
 * The same session when nothing moves.
 */
export function arrangeSession(source: string, s: EditSession, how: Arrange): EditSession {
  const subs = pickedSubs(s);
  const { model } = release(s.model, partsToRelease(s.model, subs, false));
  const objects = [...new Set(subs.map((k) => model.subs[k].owner))].filter((o): o is number => o !== undefined);
  const was = stackOf(source, model);
  const tree = arranged(was, { picked: new Set(objects), live: liveOwners(model), groups: model.groups ?? [], how });
  if (JSON.stringify(tree) === JSON.stringify(was)) return s;
  return { ...commit(s, { ...model, tree }), objects };
}
