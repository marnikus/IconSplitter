// pathedit_undo_every_op.test.ts — every edit in edit mode is a step Ctrl+Z
// takes back exactly and Ctrl+Shift+Z puts back (2026-12-04, user: "make sure
// absolutely all operations are undone in edit mode"). One table: each operation
// runs on the same drawing (two overlapping filled squares and a curved line),
// must change it, and one Ctrl+Z must restore the drawing, the paint, the layer
// order and the point types exactly; one redo must bring the change back.
// Box scale / rotate / skew have their own undo tests (pathedit_scale, _rotate, _skew).
import { describe, expect, it } from "vitest";
import { fillAt, paintObjects } from "../src/lib/pathedit/bucket";
import { editorState, keyDown, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { groupSession } from "../src/lib/pathedit/groups";
import { arrangeSession } from "../src/lib/pathedit/layers";
import { IDENTITY, toPathData, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { colorObjects } from "../src/lib/pathedit/recolour";
import { commit, newSession, paintKey, setTool, type EditSession } from "../src/lib/pathedit/session";
import { combineSession, splitSession } from "../src/lib/pathedit/split";
import { ungroupSession } from "../src/lib/pathedit/ungroup";

const SRC = '<svg viewBox="0 0 100 100"><path fill="#0000FF" d="M10 10L50 10L50 50L10 50Z"/><path fill="#FF0000" d="M30 30L70 30L70 70L30 70Z"/>'
  + '<path fill="none" stroke="#000" stroke-width="2" d="M0 90C20 70 60 70 80 90"/></svg>';
const I = Array.from({ length: 3 }, () => IDENTITY);
const all = (m: PathModel, sub: number) => m.subs[sub].anchors.map((_, i) => ({ sub, i }));

/** Everything a step could change, as one comparable text. */
const keyOf = (m: PathModel) => JSON.stringify([toPathData(m, 4), paintKey(m), m.tree ?? [], m.subs.map((s) => [s.owner, s.anchors.map((a) => a.mode).join(",")])]);

function start(objects: number[], selection: Array<{ sub: number; i: number }> = []): EditorState {
  return editorState({ ...newSession(loadObjects(SRC, I), objects), selection });
}
const at = (x: number, y: number, o: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 1, ...o });
const drag = (st: EditorState, from: PointerInput, to: [number, number]) => pointerUp(pointerMove(pointerDown(st, from), at(...to)));
const key = (st: EditorState, k: string, ctrl = false, shift = false) => keyDown(st, { key: k, ctrl, shift }).state;
const step = (st: EditorState, f: (s: EditSession) => EditSession) => ({ ...st, session: f(st.session) });
const applied = (st: EditorState, next: PathModel | null) => step(st, (s) => (next === null ? s : commit(s, next)));

type Case = [string, () => EditorState, (st: EditorState) => EditorState];
const CASES: Case[] = [
  ["drag an anchor", () => start([0]), (st) => drag(st, at(10, 10, { target: 0 }), [15, 12])],
  ["drag a segment", () => start([0]), (st) => drag(st, at(30, 10, { target: 0 }), [32, 4])],
  ["drag a curve handle", () => start([2], [{ sub: 2, i: 0 }]), (st) => drag(st, at(20, 70, { target: 2 }), [35, 50])],
  ["Ctrl+click an anchor: corner ↔ smooth", () => start([0]), (st) => pointerUp(pointerDown(st, at(10, 10, { ctrl: true, target: 0 })))],
  ["Ctrl+click a line: a new anchor", () => start([0]), (st) => pointerUp(pointerDown(st, at(30, 10, { ctrl: true, target: 0 })))],
  ["Delete an anchor", () => start([0], [{ sub: 0, i: 0 }]), (st) => key(st, "Delete")],
  ["Ctrl+Delete: break at an anchor", () => start([0], [{ sub: 0, i: 0 }]), (st) => key(st, "Delete", true)],
  ["Delete a whole shape (no points picked)", () => start([1]), (st) => key(st, "Delete")],
  ["Delete one shape of a group", () => step(step(start([0, 1]), groupSession), (s) => ({ ...s, objects: [1], selection: [] })), (st) => key(st, "Delete")],
  ["arrow-key nudge", () => start([0], [{ sub: 0, i: 0 }]), (st) => key(st, "ArrowRight")],
  ["Ctrl+X cut", (): EditorState => { const st = start([0]); return { ...st, session: { ...st.session, selection: all(st.session.model, 0) } }; }, (st) => key(st, "x", true)],
  ["Ctrl+C then Ctrl+V paste", (): EditorState => { const st = start([0]); return { ...st, session: { ...st.session, selection: all(st.session.model, 0) } }; }, (st) => key(key(st, "c", true), "v", true)],
  ["Draw: a click adds a point", () => step(start([2]), (s) => setTool(s, "draw")), (st) => pointerUp(pointerDown(st, at(95, 5)))],
  ["Fill tool: an overlap filled", () => start([]), (st) => applied(st, fillAt(st.session.model, { x: 40, y: 40 }, "#00FF00", 3))],
  ["Fill selected", () => start([0]), (st) => applied(st, paintObjects(st.session.model, [0], "#00FF00"))],
  ["live colour on the selection", () => start([2]), (st) => applied(st, colorObjects(st.session.model, [2], "#00FF00"))],
  ["Group", () => start([0, 1]), (st) => step(st, groupSession)],
  ["Ungroup", () => step(start([0, 1]), groupSession), (st) => step(st, (s) => ungroupSession(s, SRC))],
  ["Combine", () => start([0, 1]), (st) => step(st, combineSession)],
  ["Split (a square and the line combined, the line's points picked)", () => step(step(start([0, 2]), combineSession), (s) => ({ ...s, selection: all(s.model, 2) })), (st) => step(st, splitSession)],
  ["Bring forward (Ctrl+])", () => start([0]), (st) => step(st, (s) => arrangeSession(SRC, s, "forward"))],
];

describe("every edit-mode operation is one undo step", () => {
  for (const [name, setup, op] of CASES) {
    it(name, () => {
      const first = setup();
      const before = keyOf(first.session.model);
      const done = op(first);
      const after = keyOf(done.session.model);
      expect(after, "the operation changed the drawing").not.toBe(before);
      const back = key(done, "z", true);
      expect(keyOf(back.session.model)).toBe(before);
      const again = key(back, "Z", true, true);
      expect(keyOf(again.session.model)).toBe(after);
    });
  }
});
