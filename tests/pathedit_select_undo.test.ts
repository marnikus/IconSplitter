// pathedit_select_undo.test.ts — edit mode (2026-11-29). (1) A press on one of
// SEVERAL selected objects — in the middle of its fill, or on its line — drags
// them all; a press that does not move picks that one alone. (2) Selecting is
// part of the undo history: Ctrl+Z takes the last change of the selection back
// before it takes back the edit made before it, Ctrl+Y / Ctrl+Shift+Z redo both.
import { describe, expect, it } from "vitest";
import { doubleClick, editorState, keyDown, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY, toPathData } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { newSession, recordPick } from "../src/lib/pathedit/session";
import { selectOwners } from "../src/lib/pathedit/layertree";

const sq = (x: number, fill: string) => `<path fill="${fill}" d="M${x} 0L${x + 20} 0L${x + 20} 20L${x} 20Z"/>`;
/** Three squares side by side, 10 apart: red 0, green 1, blue 2. */
const SRC = `<svg viewBox="0 0 200 100">${sq(0, "red")}${sq(30, "green")}${sq(60, "blue")}</svg>`;
const LINES = '<svg fill="none" stroke="#000" stroke-width="2"><path d="M0 0L20 0"/><path d="M0 10L20 10"/><path d="M0 20L20 20"/></svg>';
const I = [IDENTITY, IDENTITY, IDENTITY];
const start = (objects: number[] = [], src = SRC): EditorState => editorState(newSession(loadObjects(src, I), objects));
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const click = (st: EditorState, input: PointerInput): EditorState => pointerUp(pointerDown(st, input));
const drag = (st: EditorState, a: PointerInput, b: PointerInput): EditorState => pointerUp(pointerMove(pointerDown(st, a), b));
const key = (st: EditorState, k: string, shift = false): EditorState => keyDown(st, { key: k, ctrl: true, shift }).state;
const undo = (st: EditorState) => key(st, "z");
const redo = (st: EditorState) => key(st, "y");
const d = (st: EditorState, owner: number) => toPathData({ subs: st.session.model.subs.filter((s) => s.owner === owner) });

describe("dragging several selected objects", () => {
  it("a drag from the middle of one selected fill moves every selected object, and keeps them selected", () => {
    const both = click(click(start(), on(10, 10, { target: 0 })), on(40, 10, { target: 1, shift: true }));
    expect(both.session.objects).toEqual([0, 1]);
    const moved = drag(both, on(10, 10, { target: 0 }), on(13, 14, { target: 0 }));
    expect(d(moved, 0)).toBe("M3 4L23 4L23 24L3 24Z");
    expect(d(moved, 1)).toBe("M33 4L53 4L53 24L33 24Z");
    expect(d(moved, 2)).toBe("M60 0L80 0L80 20L60 20Z");
    expect(moved.session.objects).toEqual([0, 1]);
    expect(moved.session.undo).toHaveLength(1);
  });

  it("a press on one of them that does not move picks that one alone", () => {
    const both = start([0, 1]);
    const picked = click(both, on(40, 10, { target: 1 }));
    expect(picked.session.objects).toEqual([1]);
    expect(picked.session.undo).toHaveLength(0);
  });

  it("a press on an object that is not selected still picks it alone and moves only it", () => {
    const moved = drag(start([0, 1]), on(70, 10, { target: 2 }), on(73, 10, { target: 2 }));
    expect(moved.session.objects).toEqual([2]);
    expect(d(moved, 2)).toBe("M63 0L83 0L83 20L63 20Z");
    expect(d(moved, 0)).toBe("M0 0L20 0L20 20L0 20Z");
  });

  it("Shift+press on one of them still takes it out of the selection", () => {
    expect(pointerDown(start([0, 1]), on(10, 10, { target: 0, shift: true })).session.objects).toEqual([1]);
  });

  it("works for lines: a drag on one selected line moves every selected line shape", () => {
    const moved = drag(start([0, 1], LINES), on(10, 10), on(10, 15));
    expect(d(moved, 0)).toBe("M0 5L20 5");
    expect(d(moved, 1)).toBe("M0 15L20 15");
    expect(d(moved, 2)).toBe("M0 20L20 20");
    expect(moved.session.objects).toEqual([0, 1]);
    expect(click(start([0, 1], LINES), on(10, 10)).session.objects).toEqual([1]);
  });
});

describe("selecting is part of undo", () => {
  it("Ctrl+Z walks back through the selections, Ctrl+Y forward again", () => {
    const st = click(click(start(), on(10, 10, { target: 0 })), on(40, 10, { target: 1 }));
    expect(st.session.objects).toEqual([1]);
    const one = undo(st);
    expect(one.session.objects).toEqual([0]);
    const none = undo(one);
    expect(none.session.objects).toEqual([]);
    expect(undo(none).session).toBe(none.session); // nothing left to undo
    expect(redo(none).session.objects).toEqual([0]);
    expect(redo(redo(none)).session.objects).toEqual([1]);
    expect(key(none, "z", true).session.objects).toEqual([0]); // Ctrl+Shift+Z redoes too
  });

  it("in order with the edits: the selection made after an edit is undone before that edit", () => {
    let st = click(start(), on(10, 10, { target: 0 }));
    st = drag(st, on(10, 10, { target: 0 }), on(15, 10, { target: 0 }));
    st = click(st, on(40, 10, { target: 1 }));
    expect(st.session.objects).toEqual([1]);
    const back = undo(st);
    expect(back.session.objects).toEqual([0]);
    expect(d(back, 0)).toBe("M5 0L25 0L25 20L5 20Z"); // the move is still there
    const unmoved = undo(back);
    expect(d(unmoved, 0)).toBe("M0 0L20 0L20 20L0 20Z");
    const again = redo(unmoved);
    expect(d(again, 0)).toBe("M5 0L25 0L25 20L5 20Z");
    expect(redo(again).session.objects).toEqual([1]);
  });

  it("a new selection or edit drops the selections that could be redone", () => {
    const st = click(click(start(), on(10, 10, { target: 0 })), on(40, 10, { target: 1 }));
    const other = click(undo(st), on(70, 10, { target: 2 }));
    expect(redo(other).session).toBe(other.session);
    expect(undo(other).session.objects).toEqual([0]);
  });

  it("every way of selecting counts: Shift+press (no drag), a box, Esc, Ctrl+A, a double-click, the Layers list", () => {
    const shifted = pointerDown(start([0]), on(40, 10, { target: 1, shift: true }));
    expect(shifted.session.objects).toEqual([0, 1]);
    expect(undo(shifted).session.objects).toEqual([0]);
    const boxed = drag(start(), on(-5, -5), on(25, 25));
    expect(boxed.session.selection).toHaveLength(4);
    expect(undo(boxed).session.selection).toEqual([]);
    expect(undo(boxed).session.objects).toEqual([]);
    const all = key(start(), "a");
    expect(undo(all).session.objects).toEqual([]);
    const escaped = keyDown(start([0]), { key: "Escape", ctrl: false, shift: false }).state;
    expect(escaped.session.objects).toEqual([]);
    expect(undo(escaped).session.objects).toEqual([0]);
    const twice = doubleClick(start(), on(10, 10, { target: 0 }));
    expect(twice.session.objects).toEqual([0]);
    expect(undo(twice).session.objects).toEqual([]);
    const s = start([0]).session;
    const listed = recordPick(s, selectOwners(s, [2], false));
    expect(undo(editorState(listed)).session.objects).toEqual([0]);
  });

  it("a selection that did not change is no step; an edit is still one step", () => {
    const st = click(start([0]), on(10, 10, { target: 0 }));
    expect(st.session.picks ?? []).toEqual([]);
    const moved = drag(start([0]), on(10, 10, { target: 0 }), on(15, 10, { target: 0 }));
    expect(moved.session.picks ?? []).toEqual([]);
    expect(d(undo(moved), 0)).toBe("M0 0L20 0L20 20L0 20Z");
  });
});
