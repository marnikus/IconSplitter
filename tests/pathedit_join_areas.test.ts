// pathedit_join_areas.test.ts — Ctrl+Shift + drag joins areas (2026-11-30,
// user: "holding Shift+Alt cuts areas — on Ctrl+Shift it should join areas
// into one object"), like Illustrator's Shape Builder. Every closed area the
// drag passes over goes into ONE object: the one painted on top where the drag
// started, which keeps its colour; every other shape loses those areas. One
// undo step. Ctrl+Shift on a line still inserts an anchor; in isolate mode a
// locked shape neither bounds an area nor loses any.
import { describe, expect, it } from "vitest";
import { editorState, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { polyArea, flattenCycle } from "../src/lib/pathedit/boolean";
import { subToSegs } from "../src/lib/pathedit/curvecut";
import { toggleIsolate } from "../src/lib/pathedit/isolate";
import { IDENTITY, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects, objectData } from "../src/lib/pathedit/objects";
import { newSession } from "../src/lib/pathedit/session";

const I = [IDENTITY, IDENTITY, IDENTITY];
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const cs = (x: number, y: number) => on(x, y, { ctrl: true, shift: true });
const start = (src: string, objects: number[] = []): EditorState => editorState(newSession(loadObjects(src, I), objects));
const drag = (st: EditorState, pts: [number, number][]) => {
  let s = pointerDown(st, cs(...pts[0]));
  for (const p of pts.slice(1)) s = pointerMove(s, cs(...p));
  return pointerUp(s);
};
const owners = (m: PathModel) => [...new Set(m.subs.map((s) => s.owner))].sort((a, b) => (a ?? 0) - (b ?? 0));
const areaOf = (m: PathModel, o: number) => m.subs.filter((s) => s.owner === o && s.closed).reduce((a, s) => a + Math.abs(polyArea(flattenCycle(subToSegs(s)))), 0);

/** Red square 0 (0–40) and blue square 1 (40–80) sharing the edge x = 40. */
const TOUCH = '<svg viewBox="0 0 100 100"><path fill="red" d="M0 0L40 0L40 40L0 40Z"/><path fill="blue" d="M40 0L80 0L80 40L40 40Z"/></svg>';
/** Red square 0 (0–40) overlapped by blue square 1 (20–60), drawn on top. */
const OVERLAP = '<svg viewBox="0 0 100 100"><path fill="red" d="M0 0L40 0L40 40L0 40Z"/><path fill="blue" d="M20 20L60 20L60 60L20 60Z"/></svg>';

describe("Ctrl+Shift + drag joins areas", () => {
  it("two touching squares, dragged from red into blue: one red object of both areas; blue is gone; one undo step", () => {
    const st = drag(start(TOUCH), [[20, 20], [60, 20]]);
    const m = st.session.model;
    expect(owners(m)).toEqual([0]);
    expect(areaOf(m, 0)).toBeCloseTo(3200, 0);
    expect(st.session.undo).toHaveLength(1);
  });

  it("overlap: dragged from red into the overlap — red gains it, blue loses it", () => {
    const st = drag(start(OVERLAP), [[10, 10], [30, 30]]);
    const m = st.session.model;
    expect(areaOf(m, 0)).toBeCloseTo(1600, 0); // the overlap was already red's area, now red is on top there
    expect(areaOf(m, 1)).toBeCloseTo(1600 - 400, 0);
  });

  it("a drag that joins nothing new records no undo step", () => {
    const st = drag(start(TOUCH), [[10, 10], [30, 30]]); // both points in red's own area
    expect(st.session.undo).toHaveLength(0);
    expect(owners(st.session.model)).toEqual([0, 1]);
  });

  it("Ctrl+Shift on a line still inserts an anchor (no join)", () => {
    const st = pointerUp(pointerDown(start(TOUCH, [0]), cs(20, 0)));
    expect(st.session.model.subs[0].anchors).toHaveLength(5);
    expect(owners(st.session.model)).toEqual([0, 1]);
  });

  it("isolate mode: a locked shape loses nothing and is byte for byte as it was", () => {
    const st0 = start(OVERLAP, [0]);
    const iso = { ...st0, session: toggleIsolate(st0.session) };
    const st = drag(iso, [[10, 10], [30, 30]]);
    expect(objectData(st.session.model, 1, IDENTITY)).toBe(objectData(iso.session.model, 1, IDENTITY));
  });
});
