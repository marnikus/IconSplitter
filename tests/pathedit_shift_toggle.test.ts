// pathedit_shift_toggle.test.ts — Shift+click toggles whole objects after a box
// selection (2026-11-30, user: "when the user selects several anchors or
// objects by rectangle, then clicks an object holding Shift, it should
// unselect an already selected object or add a new one"). Wherever the click
// lands on the object — its fill, its outline, or a stroke-only line — a
// selected object leaves the selection with all its points; an unselected one
// joins it. Shift+drag on a selected anchor still moves (and snaps).
import { describe, expect, it } from "vitest";
import { editorState, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { newSession } from "../src/lib/pathedit/session";

const I = [IDENTITY, IDENTITY, IDENTITY];
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const start = (src: string): EditorState => editorState(newSession(loadObjects(src, I), []));
const box = (st: EditorState, a: [number, number], b: [number, number]) => pointerUp(pointerMove(pointerDown(st, on(...a)), on(...b)));
const shiftClick = (st: EditorState, x: number, y: number, target: number | null = null) => pointerUp(pointerDown(st, on(x, y, { shift: true, target })));
const subsOf = (st: EditorState) => [...new Set(st.session.selection.map((r) => r.sub))].sort();

/** Filled squares 0 (0–20) and 1 (30–50), and a filled square 2 (60–80). */
const FILLS = '<svg viewBox="0 0 100 100"><path fill="red" d="M0 0L20 0L20 20L0 20Z"/><path fill="green" d="M30 0L50 0L50 20L30 20Z"/><path fill="blue" d="M60 0L80 0L80 20L60 20Z"/></svg>';
/** Stroke-only lines 0, 1, 2 at y = 0, 10, 20. */
const LINES = '<svg viewBox="0 0 100 100" fill="none" stroke="#000" stroke-width="2"><path d="M0 0L40 0"/><path d="M0 10L40 10"/><path d="M0 20L40 20"/></svg>';

describe("Shift+click after a box selection", () => {
  it("on the fill of a selected object: it leaves, with all its points", () => {
    let st = box(start(FILLS), [-5, -5], [55, 25]); // squares 0 and 1
    expect(st.session.objects).toEqual([0, 1]);
    st = shiftClick(st, 40, 10, 1);
    expect(st.session.objects).toEqual([0]);
    expect(subsOf(st)).toEqual([0]);
  });

  it("on the OUTLINE of a selected object: it leaves too (not just that line's two points)", () => {
    let st = box(start(FILLS), [-5, -5], [55, 25]);
    st = shiftClick(st, 40, 0, 1); // on square 1's top edge
    expect(st.session.objects).toEqual([0]);
    expect(subsOf(st)).toEqual([0]);
  });

  it("on an unselected object: it joins the selection", () => {
    let st = box(start(FILLS), [-5, -5], [55, 25]);
    st = shiftClick(st, 70, 10, 2);
    expect(st.session.objects).toEqual([0, 1, 2]);
    expect(subsOf(st)).toEqual([0, 1]); // the boxed points stay
  });

  it("a stroke-only line: a selected one leaves, an unselected one joins", () => {
    let st = box(start(LINES), [-5, -5], [45, 12]); // lines 0 and 1
    expect(st.session.objects).toEqual([0, 1]);
    st = shiftClick(st, 20, 10);
    expect(st.session.objects).toEqual([0]);
    st = shiftClick(st, 20, 20);
    expect(st.session.objects).toEqual([0, 2]);
  });

  it("Shift+drag on a selected point still moves the selection", () => {
    let st = box(start(FILLS), [-5, -5], [25, 25]); // square 0
    st = pointerUp(pointerMove(pointerDown(st, on(20, 0, { shift: true })), on(24, 3, { shift: true })));
    expect(st.session.model.subs[0].anchors[1]).toMatchObject({ x: 24, y: 3 });
  });
});
