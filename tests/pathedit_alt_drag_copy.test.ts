// pathedit_alt_drag_copy.test.ts — Alt + drag copies (2026-11-30, user: "hold
// Alt + drag an object copies it, as in Figma"). In the Select tool, Alt held on
// a shape and dragged leaves the shape where it was and moves a COPY of it — the
// whole selection when the pressed shape is selected, else that shape (with its
// group). The copies become the selection; the copy and its move are ONE undo
// step. Alt + click without a move keeps its old meaning (Alt + click on a line
// of the selection removes that segment).
import { describe, expect, it } from "vitest";
import { editorState, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY, toPathData, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects, objectData } from "../src/lib/pathedit/objects";
import { newSession } from "../src/lib/pathedit/session";
import { withPaint } from "../src/lib/pathedit/paintwrite";

const I = [IDENTITY, IDENTITY, IDENTITY];
// object 0: a filled square; object 1: a stroked line
const SRC = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L40 10L40 40L10 40Z"/><path fill="none" stroke="#000" stroke-width="2" d="M60 50L90 50"/></svg>';
const at = (x: number, y: number, mods: Partial<PointerInput> = {}): PointerInput =>
  ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, target: null, ...mods });
const alt = (x: number, y: number, target: number | null = null) => at(x, y, { alt: true, target });
const start = (objects: number[] = []): EditorState => editorState(newSession(loadObjects(SRC, I), objects));
const owners = (m: PathModel) => [...new Set(m.subs.map((s) => s.owner))].sort((a, b) => (a ?? 0) - (b ?? 0));
const dataOf = (m: PathModel, o: number) => objectData(m, o, IDENTITY);

describe("Alt + drag", () => {
  it("on an unselected filled shape: the shape stays, a moved copy is made and selected", () => {
    const st = pointerUp(pointerMove(pointerDown(start(), alt(25, 25, 0)), alt(35, 45, 0)));
    const m = st.session.model;
    expect(owners(m)).toEqual([0, 1, 2]);
    expect(dataOf(m, 0)).toBe("M10 10L40 10L40 40L10 40Z");
    expect(dataOf(m, 2)).toBe("M20 30L50 30L50 60L20 60Z");
    expect(st.session.objects).toEqual([2]);
    expect(st.session.undo).toHaveLength(1);
    expect(owners(st.session.undo[0])).toEqual([0, 1]); // one undo takes the copy away
  });

  it("on a line of the selection: every selected shape is copied and moved together", () => {
    const st0 = start([0, 1]);
    const st = pointerUp(pointerMove(pointerDown(st0, alt(75, 50, 1)), alt(75, 60, 1)));
    const m = st.session.model;
    expect(owners(m)).toEqual([0, 1, 2, 3]);
    expect(dataOf(m, 1)).toBe("M60 50L90 50");
    expect([dataOf(m, 2), dataOf(m, 3)].sort()).toEqual(["M10 20L40 20L40 50L10 50Z", "M60 60L90 60"].sort());
    expect([...st.session.objects].sort()).toEqual([2, 3]);
    expect(st.session.undo).toHaveLength(1);
  });

  it("a copy keeps its look and is written as its own shape", () => {
    const st = pointerUp(pointerMove(pointerDown(start(), alt(25, 25, 0)), alt(35, 25, 0)));
    const m = st.session.model;
    expect(m.subs.find((s) => s.owner === 2)?.paints).not.toBe(false);
    expect(m.adds?.find((a) => a.owner === 2)?.like).toBe(0); // written as a copy of the square's own element
    const out = withPaint(SRC, m, { order: [0, 1, 2], dOf: (o) => dataOf(m, o) });
    expect(out.match(/fill="#00F"/g)).toHaveLength(2);
  });

  it("Alt + click without a move copies nothing (a line's segment is still removed)", () => {
    const st0 = start([1]);
    const st = pointerUp(pointerDown(st0, alt(75, 50, 1)));
    expect(owners(st.session.model)).not.toContain(2); // no copy
    expect(toPathData(st.session.model)).not.toContain("M60 50L90 50"); // its only segment went, as before
  });

  it("a small wobble under the drag distance copies nothing", () => {
    const st = pointerUp(pointerMove(pointerDown(start(), alt(25, 25, 0)), alt(25.05, 25, 0)));
    expect(owners(st.session.model)).toEqual([0, 1]);
  });

  it("Alt + drag on empty space is still the box that takes points away", () => {
    const st = pointerUp(pointerMove(pointerDown(start(), alt(50, 80)), alt(55, 90)));
    expect(owners(st.session.model)).toEqual([0, 1]);
  });
});
