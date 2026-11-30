// pickdrag.ts — the selection round a press (2026-11-29). (1) A press on one of
// SEVERAL selected objects — in the middle of its fill, or on its line — drags
// them all; when the pointer does not move, the release picks that one alone.
// (2) Selecting is part of the undo history: a press that changes the
// selection becomes an undo step of its own (session.ts `recordPick`) — at once
// when it starts no drag, else on release. Pure.

import type { EditorState, PointerInput } from "./gesture";
import { HIT_PX } from "./hitpx";
import type { AnchorRef } from "./model";
import { recordPick, type EditSession } from "./session";
import { pickedSubs } from "./split";
import { matesOf } from "./groups";

/**
 * The press at anchor `grab` of an object that is one of several selected: a
 * drag of everything picked, or null when this is no such press (Shift, a
 * single selection, an object that is not selected). `alone` is the selection a
 * plain click there makes — taken on release when the pointer did not move.
 */
export function pressAmong(st: EditorState, input: PointerInput, grab: AnchorRef, alone: EditSession): EditorState | null {
  const s = st.session;
  const owner = s.model.subs[grab.sub]?.owner;
  if (input.shift || owner === undefined || s.objects.length < 2 || !s.objects.includes(owner)) return null;
  const subs = pickedSubs(s);
  if (!subs.includes(grab.sub)) return null;
  const refs = subs.flatMap((sub) => s.model.subs[sub].anchors.map((_, i) => ({ sub, i })));
  const at = s.model.subs[grab.sub].anchors[grab.i];
  const still = { objects: alone.objects, selection: alone.selection };
  return { ...st, drag: { kind: "anchors", before: s.model, refs, grab, start: input.p, grabStart: { x: at.x, y: at.y }, minMove: HIT_PX.pull * input.unitsPerPx, still } };
}

/**
 * Shift+click on a selected object (2026-11-30, user): the selection without it — and its group — with all
 * their points; taken on release when the pointer did not move (a Shift+drag still moves and snaps).
 */
export function withoutObject(s: EditSession, owner: number): Pick<EditSession, "objects" | "selection"> {
  const mates = matesOf(s.model, owner);
  return { objects: s.objects.filter((o) => !mates.includes(o)), selection: s.selection.filter((r) => !mates.includes(s.model.subs[r.sub]?.owner ?? -1)) };
}

/** After a press: a selection it made without starting a drag is an undo step now; with a drag, the release decides. */
export function afterPress(from: EditSession, next: EditorState): EditorState {
  return next.drag === null ? { ...next, session: recordPick(from, next.session) } : { ...next, pickFrom: from };
}

/**
 * After a release (`st` as it was, `out` with the drag ended): a press among
 * several selected objects that never moved picks its own object alone, and a
 * selection that differs from the one at the press is an undo step.
 */
export function afterRelease(st: EditorState, out: EditorState): EditorState {
  const d = st.drag;
  const alone = d !== null && d.kind === "anchors" && d.minMove !== undefined ? d.still : undefined;
  const session = alone === undefined ? out.session : { ...out.session, ...alone };
  const { pickFrom, ...rest } = out;
  return { ...rest, session: pickFrom === undefined ? session : recordPick(pickFrom, session) };
}
