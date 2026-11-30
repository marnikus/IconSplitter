// altcopy.ts — Alt + drag copies (2026-11-30, user: "hold Alt + drag an object
// copies it, as in Figma"). In the Select tool an Alt press on a shape — its
// painted area, its drawn line, or a line of the selection — arms a copy: once
// the pointer moves past the drag distance, the shapes are copied in place
// (each as its own new object drawn like the original, clipboard.ts paste) and
// the COPIES move; the originals stay. The pressed shape copies the whole
// selection when it is selected, else itself with its group. The copies become
// the selection, and copy + move are one undo step (the anchor drag's `undoTo`).
// A release without that move does what the Alt press did before (`fallback`:
// Alt + click on a line of the selection still removes that segment). Pure.

import type { EditorState, PointerInput } from "./gesture";
import { copyPieces, pastePieces } from "./clipboard";
import { matesOf } from "./groups";
import { objectAt, type Hit } from "./hit";
import { HIT_PX } from "./hitpx";
import { isLocked, pickModel } from "./isolate";
import type { AnchorRef, PathModel, Pt } from "./model";
import type { EditSession } from "./session";
import { strokeLineAt } from "./strokepress";

/** The armed copy: nothing is copied until the pointer moves `minMove` from `start`. */
export interface CopyDrag { kind: "copy"; start: Pt; objects: number[]; minMove: number; /** The state the Alt press makes without the copy. */ fallback: EditorState }

/** The shape a single click picks: within the click tolerance (Edit settings, screen px) of its line, or on its painted fill. */
export function pickedObject(s: EditSession, input: PointerInput): number | null {
  const r = (input.pickPx ?? HIT_PX.pick) * input.unitsPerPx;
  const target = isLocked(s, input.target ?? undefined) ? null : input.target; // isolate mode: a locked shape is not there to pick
  return objectAt(pickModel(s), input.p, { anchor: r, handle: r, segment: r }) ?? target ?? null;
}

/** The object an Alt press is on: a line of the selection, a drawn line, or a painted area; anchors and handles keep their Alt meaning. */
function pressedObject(s: EditSession, input: PointerInput, hit: Hit): number | null {
  if (hit.kind === "segment") return s.model.subs[hit.sub]?.owner ?? null;
  if (hit.kind !== "none") return null;
  const line = strokeLineAt(pickModel(s), input.p, (input.pickPx ?? HIT_PX.pick) * input.unitsPerPx);
  return (line === null ? undefined : s.model.subs[line]?.owner) ?? pickedObject(s, input);
}

/** An Alt press of the Select tool on a shape arms a copy; null = the press works as before (`plain`). */
export function armCopy(st: EditorState, input: PointerInput, hit: Hit, plain: EditorState): EditorState | null {
  const s = st.session;
  if (s.tool !== "select" || !input.alt || input.shift || input.ctrl) return null;
  const owner = pressedObject(s, input, hit);
  if (owner === null) return null;
  const objects = s.objects.includes(owner) ? [...s.objects] : matesOf(s.model, owner);
  const drag: CopyDrag = { kind: "copy", start: input.p, objects, minMove: HIT_PX.pull * input.unitsPerPx, fallback: plain };
  return { ...st, drag };
}

/** Each object copied in place as a new object of its own; their anchors and owners. */
export function copyObjects(m: PathModel, objects: readonly number[]): { model: PathModel; selection: AnchorRef[]; owners: number[] } {
  let model = m;
  const selection: AnchorRef[] = [];
  const owners: number[] = [];
  for (const o of objects) {
    const refs = model.subs.flatMap((sub, k) => (sub.owner === o ? sub.anchors.map((_, i) => ({ sub: k, i })) : []));
    const pieces = copyPieces(model, refs);
    if (pieces.length === 0) continue;
    const out = pastePieces(model, pieces, o);
    model = out.model;
    selection.push(...out.selection);
    if (out.owner !== null) owners.push(out.owner);
  }
  return { model, selection, owners };
}

/** Past the drag distance: the copies made and selected — the session the anchor drag then moves; null = not yet / nothing to copy. */
export function startCopy(s: EditSession, d: CopyDrag, p: Pt): { session: EditSession; refs: AnchorRef[] } | null {
  if (Math.hypot(p.x - d.start.x, p.y - d.start.y) <= d.minMove) return null;
  const out = copyObjects(s.model, d.objects);
  if (out.selection.length === 0) return null;
  return { session: { ...s, model: out.model, objects: out.owners, selection: out.selection, active: null }, refs: out.selection };
}
