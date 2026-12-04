// pathedit_transform.test.ts — Ctrl+T transform mode in edit mode (2026-12-04,
// user: "Ctrl+T activates the transform tool for the active object or the group
// of selected objects; in transform mode an anchor point, normally in the
// centre, that the user can drag to a new place; transform + Shift sizes around
// the anchor point in all directions proportionally"). The anchor point (pivot)
// is kept relative to the selection box, so it follows the objects when they
// move; rotation turns around it; Shift + a scale handle scales evenly about it.
import { describe, expect, it } from "vitest";
import { editorState, HIT_PX, keyDown, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY, toPathData } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { boxHandles, rotateHandleOf, selectionBox, type Box } from "../src/lib/pathedit/scale";
import { newSession, type EditSession } from "../src/lib/pathedit/session";
import { toggleTransform, transformPivot } from "../src/lib/pathedit/transform";
import { modalKeyAction } from "../src/svg/pathedit/hotkeys";

const SRC = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L50 10L50 50L10 50Z"/><path fill="#F00" d="M60 60L90 60L90 90L60 90Z"/></svg>';
const I = [IDENTITY, IDENTITY];
const at = (x: number, y: number, o: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 1, ...o });
const PAD = HIT_PX.scalePad;

function transforming(objects = [0]): EditorState {
  return editorState(toggleTransform(newSession(loadObjects(SRC, I), objects)));
}
const boxOf = (s: EditSession): Box => selectionBox(s.model, s.selection)!;
const handle = (s: EditSession, id: string) => boxHandles(boxOf(s), PAD).find((h) => h.id === id)!.p;
const drag = (st: EditorState, from: PointerInput, to: [number, number], o: Partial<PointerInput> = {}) =>
  pointerUp(pointerMove(pointerDown(st, from), at(to[0], to[1], o)));

describe("Ctrl+T transform mode", () => {
  it("takes the selected object whole into a box with the anchor point at its centre; again it ends", () => {
    const st = transforming();
    const s = st.session;
    expect(s.tool).toBe("select");
    expect(s.selection).toHaveLength(4);
    expect(transformPivot(s)).toEqual({ x: 30, y: 30 });
    const off = toggleTransform(s);
    expect(transformPivot(off)).toBeNull();
    expect(off.selection).toHaveLength(4); // the selection stays
  });

  it("a group or several selected objects are transformed together; nothing selected: no transform", () => {
    const s = transforming([0, 1]).session;
    expect(s.selection).toHaveLength(8);
    expect(transformPivot(s)).toEqual({ x: 50, y: 50 });
    const none = newSession(loadObjects(SRC, I), []);
    expect(toggleTransform(none)).toBe(none);
  });

  it("the anchor point is dragged to a new place — no change to the drawing, no undo step; it snaps to the box's corners", () => {
    let st = transforming();
    const before = toPathData(st.session.model);
    st = pointerDown(st, at(30, 30));
    expect(st.drag?.kind).toBe("pivot");
    st = pointerUp(pointerMove(st, at(35, 22)));
    expect(transformPivot(st.session)).toEqual({ x: 35, y: 22 });
    expect(toPathData(st.session.model)).toBe(before);
    expect(st.session.undo).toHaveLength(0);
    st = drag(st, at(35, 22), [11, 9]); // near the top-left corner
    expect(transformPivot(st.session)).toEqual({ x: 10, y: 10 });
  });

  it("Shift + a corner handle scales evenly in every direction around the anchor point", () => {
    let st = transforming();
    const se = handle(st.session, "se");
    st = drag(st, at(se.x, se.y), [se.x + 20, se.y + 20], { shift: true });
    const b = boxOf(st.session);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(30);
    expect((b.y0 + b.y1) / 2).toBeCloseTo(30);
    expect(b.x1 - b.x0).toBeGreaterThan(40);
    expect(b.x1 - b.x0).toBeCloseTo(b.y1 - b.y0);
    expect(st.session.undo).toHaveLength(1); // one step
  });

  it("Shift + an edge handle also scales both directions about the anchor point", () => {
    let st = transforming();
    const e = handle(st.session, "e");
    st = drag(st, at(e.x, e.y), [e.x + 26, e.y], { shift: true });
    const b = boxOf(st.session);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(30);
    expect((b.y0 + b.y1) / 2).toBeCloseTo(30);
    expect(b.y1 - b.y0).toBeCloseTo(b.x1 - b.x0);
    expect(b.y1 - b.y0).toBeGreaterThan(40);
  });

  it("with the anchor point moved to a corner, Shift-scaling keeps that corner where it is", () => {
    let st = drag(transforming(), at(30, 30), [10, 10]);
    const se = handle(st.session, "se");
    st = drag(st, at(se.x, se.y), [se.x + 20, se.y + 20], { shift: true });
    const b = boxOf(st.session);
    expect(b.x0).toBeCloseTo(10);
    expect(b.y0).toBeCloseTo(10);
    expect(b.x1).toBeGreaterThan(50);
  });

  it("without Shift a handle scales as before: the opposite side stays", () => {
    let st = transforming();
    const se = handle(st.session, "se");
    st = drag(st, at(se.x, se.y), [se.x + 20, se.y + 5]);
    const b = boxOf(st.session);
    expect(b.x0).toBeCloseTo(10);
    expect(b.y0).toBeCloseTo(10);
    expect(b.x1).toBeCloseTo(70);
    expect(b.y1).toBeCloseTo(55);
  });

  it("rotation turns around the anchor point", () => {
    let st = drag(transforming(), at(30, 30), [10, 10]);
    const knob = rotateHandleOf(boxOf(st.session), PAD, HIT_PX.rotateStem);
    st = drag(st, at(knob.x, knob.y), [knob.x + 40, knob.y + 30]);
    const corner = st.session.model.subs[0].anchors[0];
    expect(corner.x).toBeCloseTo(10);
    expect(corner.y).toBeCloseTo(10);
    expect(toPathData(st.session.model)).not.toContain("M10 10L50 10");
    expect(transformPivot(st.session)!.x).toBeCloseTo(10); // the anchor point stays put after the turn
    expect(transformPivot(st.session)!.y).toBeCloseTo(10);
  });

  it("the anchor point follows the objects when they are moved", () => {
    let st = transforming();
    st = drag(st, at(20, 20, { target: 0 }), [25, 27]);
    expect(transformPivot(st.session)).toEqual({ x: 35, y: 37 });
  });

  it("Ctrl+Z takes a transform back in one step", () => {
    let st = transforming();
    const before = toPathData(st.session.model);
    const se = handle(st.session, "se");
    st = drag(st, at(se.x, se.y), [se.x + 20, se.y + 20], { shift: true });
    st = keyDown(st, { key: "z", ctrl: true, shift: false }).state;
    expect(toPathData(st.session.model)).toBe(before);
  });

  it("after Ctrl+Z the mode still shows its box and anchor point, and the next Shift-scale works", () => {
    let st = transforming();
    const se = handle(st.session, "se");
    st = drag(st, at(se.x, se.y), [se.x + 20, se.y + 20], { shift: true });
    st = keyDown(st, { key: "z", ctrl: true, shift: false }).state;
    expect(transformPivot(st.session)).toEqual({ x: 30, y: 30 });
    const again = handle(st.session, "se");
    st = drag(st, at(again.x, again.y), [again.x + 20, again.y + 20], { shift: true });
    const b = boxOf(st.session);
    expect((b.x0 + b.x1) / 2).toBeCloseTo(30);
    expect(b.x1 - b.x0).toBeGreaterThan(40);
  });

  it("when the box is gone (nothing picked), one Ctrl+T / E brings the mode back — it does not first turn it off", () => {
    const hidden = { ...transforming().session, selection: [] };
    expect(transformPivot(hidden)).toBeNull();
    const back = toggleTransform(hidden);
    expect(transformPivot(back)).toEqual({ x: 30, y: 30 });
  });

  it("Esc and Enter end transform mode and keep the selection; Enter does not leave the edit mode", () => {
    const esc = keyDown(transforming(), { key: "Escape", ctrl: false, shift: false });
    expect(transformPivot(esc.state.session)).toBeNull();
    expect(esc.state.session.selection).toHaveLength(4);
    const enter = keyDown(transforming(), { key: "Enter", ctrl: false, shift: false });
    expect(enter.finish).toBe(false);
    expect(transformPivot(enter.state.session)).toBeNull();
  });

  it("Ctrl+T and E (Illustrator's key, where the browser keeps Ctrl+T) ask for transform mode", () => {
    const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent("keydown", { key: k, ...mods });
    expect(modalKeyAction(key("t", { ctrlKey: true }))).toBe("transform");
    expect(modalKeyAction(key("e"))).toBe("transform");
  });

  it("Ctrl+E asks for it too (Chrome never passes Ctrl+T to a page); a non-Latin layout's E key works by its physical key", () => {
    const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent("keydown", { key: k, ...mods });
    expect(modalKeyAction(key("e", { ctrlKey: true }))).toBe("transform");
    expect(modalKeyAction(key("у", { code: "KeyE" }))).toBe("transform"); // Russian layout: the E key types "у"
    expect(modalKeyAction(key("у", { code: "KeyE", ctrlKey: true }))).toBe("transform");
    expect(modalKeyAction(key("у", { code: "KeyE", ctrlKey: true, shiftKey: true }))).toBe("expand-stroke");
  });
});
