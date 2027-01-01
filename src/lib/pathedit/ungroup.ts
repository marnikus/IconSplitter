// ungroup.ts — Ctrl+Shift+G (2026-11-28; the file's own groups 2027-01-01,
// user: "can not ungroup if it in groups"). A selected shape can be in a group
// of the file (`<g>`), in groups inside groups, and in a Ctrl+G group. Each
// press takes ONE level apart, as Illustrator does: the outermost group that is
// selected whole — or, when only a part of it is picked, the group right round
// that part. What was in a file group stands in its place, in the same order,
// and looks as before (treewrite.ts writes what it had from the group). Pure.

import { canOpen } from "./adopt";
import { heldByCopies } from "./copies";
import { docTree } from "./doctree";
import { matesOf, withMates } from "./groups";
import { liveOwners } from "./layers";
import type { LayerBox, LayerItem, PathModel } from "./model";
import { commit, type EditSession } from "./session";
import { isBox, ownersIn, stackOf } from "./stack";

/** A group round a shape: a file group, or a Ctrl+G group (`box` null), with the drawn shapes in it. */
interface Round { box: number | null; members: readonly number[] }

const tagOf = (source: string, n: number): string => { const b = docTree(source).boxes.get(n); return b === undefined ? "" : source.slice(b.start, b.head); };

/** The file groups round `owner`, the inner one first. */
function boxesRound(list: readonly LayerItem[], owner: number): LayerBox[] {
  const box = list.filter(isBox).find((b) => ownersIn(b.items).includes(owner));
  return box === undefined ? [] : [...boxesRound(box.items, owner), box];
}

/** Every group round a shape, the inner one first: its Ctrl+G group lies inside each file group that holds all of its members. */
function roundsOf(m: PathModel, stack: readonly LayerItem[], owner: number): Round[] {
  const live = liveOwners(m);
  const boxes: Round[] = boxesRound(stack, owner).map((b) => ({ box: b.box, members: ownersIn(b.items).filter((o) => live.has(o)) }));
  const mates = matesOf(m, owner);
  if (mates.length < 2) return boxes;
  const at = boxes.findIndex((b) => mates.every((o) => b.members.includes(o)));
  boxes.splice(at < 0 ? boxes.length : at, 0, { box: null, members: mates });
  return boxes;
}

/** The group this press takes apart for a selected shape: the outermost one selected whole, else the one right round it. */
function toOpen(s: EditSession, stack: readonly LayerItem[], owner: number): Round | undefined {
  const rounds = roundsOf(s.model, stack, owner);
  return rounds.filter((r) => r.members.every((o) => s.objects.includes(o))).at(-1) ?? rounds[0];
}

const opened = (list: readonly LayerItem[], gone: ReadonlySet<number>): LayerItem[] =>
  list.flatMap((it) => (!isBox(it) ? [it] : gone.has(it.box) ? opened(it.items, gone) : [{ box: it.box, items: opened(it.items, gone) }]));

const itemsOf = (list: readonly LayerItem[], n: number): LayerItem[] =>
  list.filter(isBox).flatMap((b) => (b.box === n ? b.items : itemsOf(b.items, n)));

/** Why file group `n` must stay a group, or null when it can be taken apart. */
function heldBy(source: string, stack: readonly LayerItem[], n: number): string | null {
  if (!canOpen(tagOf(source, n))) return "a clip, mask, filter or class works on the whole of it";
  return heldByCopies(source, n, itemsOf(stack, n)) ? "the file draws a part of it a second time (<use>)" : null;
}

/** The file groups and Ctrl+G groups the next press takes apart, and the file groups that must stay. */
function planOf(s: EditSession, source: string): { stack: LayerItem[]; boxes: Set<number>; groups: number[][]; held: { n: number; why: string }[] } {
  const stack = stackOf(source, s.model);
  const rounds = s.objects.map((o) => toOpen(s, stack, o)).filter((r): r is Round => r !== undefined);
  const named = [...new Set(rounds.flatMap((r) => (r.box === null ? [] : [r.box])))];
  const mine = rounds.filter((r) => r.box === null).flatMap((r) => r.members);
  const held = named.flatMap((n) => { const why = heldBy(source, stack, n); return why === null ? [] : [{ n, why }]; });
  return { stack, held, boxes: new Set(named.filter((n) => !held.some((h) => h.n === n))), groups: (s.model.groups ?? []).filter((g) => !g.some((o) => mine.includes(o))) };
}

/** Ctrl+Shift+G: one level of groups round the selected shapes is taken apart; its shapes stay selected. The same session when there is none. */
export function ungroupSession(s: EditSession, source: string): EditSession {
  const { stack, boxes, groups } = planOf(s, source);
  if (boxes.size === 0 && groups.length === (s.model.groups ?? []).length) return s;
  return { ...commit(s, { ...s.model, tree: opened(stack, boxes), groups }), objects: withMates(s.model, s.objects) };
}

/** Why a file group stays as it is — it has an effect on the whole of it — or null when none does. */
export function whyNotUngrouped(s: EditSession, source: string): string | null {
  const { held } = planOf(s, source);
  if (held.length === 0) return null;
  const names = held.map(({ n }) => `“${docTree(source).boxes.get(n)?.label ?? "<Group>"}”`).join(", ");
  return `${names} stays a group — ${[...new Set(held.map((h) => h.why))].join("; ")}`;
}
