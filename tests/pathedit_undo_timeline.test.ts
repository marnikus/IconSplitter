// pathedit_undo_timeline.test.ts — edit mode's undo is ONE timeline (2026-12-04,
// user: "not all operations were in the stack: an anchor's handles changed the
// curve, then undo changed nothing there and only reverted other operations").
// Edits and selection changes are steps of one history, undone strictly
// newest-first and redone in the same order — also once the session holds more
// than the 50-step cap (the old two-stack design then undid every recent
// selection before any edit, so a curve change looked skipped).
import { describe, expect, it } from "vitest";
import { editorState, keyDown, pointerDown, pointerMove, pointerUp, type EditorState } from "../src/lib/pathedit/gesture";
import { fromPathData, IDENTITY, toPathData } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { commit, MAX_SESSION_HISTORY, newSession, recordPick, type EditSession } from "../src/lib/pathedit/session";

const undo = (st: EditorState) => keyDown(st, { key: "z", ctrl: true, shift: false }).state;
const redo = (st: EditorState) => keyDown(st, { key: "Z", ctrl: true, shift: true }).state;
const x1 = (s: EditSession) => s.model.subs[0].anchors[1].x;
const pickOf = (s: EditSession) => s.selection.map((r) => `${r.sub}:${r.i}`).join(",");

function edit(s: EditSession, x: number): EditSession { return commit(s, fromPathData(`M0 0L${x} 0`)); }
function pick(s: EditSession, i: number): EditSession { return recordPick(s, { ...s, selection: [{ sub: 0, i }] }); }

describe("one undo timeline", () => {
  for (const warm of [0, 55]) {
    it(`edits and selections undo newest-first and redo in order (${warm} earlier edits)`, () => {
      let s = newSession(fromPathData("M0 0L1 0"), [0]);
      for (let k = 0; k < warm; k++) s = edit(s, 100 + k);
      const start = x1(s);
      s = edit(s, 10); // E1
      s = pick(s, 0); // P1
      s = edit(s, 20); // E2
      s = pick(s, 1); // P2
      let st = editorState(s);
      const seen: string[] = [];
      for (let k = 0; k < 4; k++) { st = undo(st); seen.push(`${x1(st.session)}|${pickOf(st.session)}`); }
      // P2 back → selection 0:0; E2 back → x 10; P1 back → no selection; E1 back → x start
      expect(seen.map((v) => v.split("|")[0])).toEqual(["20", "10", "10", String(start)]);
      expect(seen[0].split("|")[1]).toBe("0:0");
      for (let k = 0; k < 4; k++) st = redo(st);
      expect(x1(st.session)).toBe(20);
      expect(pickOf(st.session)).toBe("0:1");
    });
  }

  it("keeps at most the cap, the oldest steps dropped first", () => {
    let s = newSession(fromPathData("M0 0L1 0"));
    for (let k = 1; k <= MAX_SESSION_HISTORY + 10; k++) s = edit(s, 1 + k);
    let st = editorState(s);
    for (let k = 0; k < MAX_SESSION_HISTORY + 10; k++) st = undo(st);
    expect(x1(st.session)).toBe(11); // 50 steps back from 61
  });

  it("an arrow nudge after other steps is its own step — a burst only joins the step the last nudge made", () => {
    let s = edit({ ...newSession(fromPathData("M0 0L1 0"), [0]), selection: [{ sub: 0, i: 1 }] }, 10); // E: x 10
    s = { ...s, selection: [{ sub: 0, i: 1 }] };
    const arrow = (st: EditorState) => keyDown(st, { key: "ArrowRight", ctrl: false, shift: false }).state;
    let st = arrow(editorState(s)); // x 11
    st = undo(st); // x 10, selection cleared
    st = { ...st, session: pick(st.session, 1) }; // re-picked, as a click does
    st = arrow(st); // x 11 again, within the burst time
    expect(x1(st.session)).toBe(11);
    st = undo(st);
    expect(x1(st.session)).toBe(10); // the nudge went back, not the edit before it
  });

  it("Alt on a smooth handle breaks its mirror — that alone is a step Ctrl+Z takes back", () => {
    const m = loadObjects('<svg viewBox="0 0 100 100"><path fill="none" stroke="#000" d="M0 50C0 20 40 20 50 20C60 20 100 20 100 50"/></svg>', [IDENTITY]);
    const s = { ...newSession(m, [0]), selection: [{ sub: 0, i: 1 }] };
    expect(s.model.subs[0].anchors[1].mode).toBe("smooth");
    const inp = { p: { x: 60, y: 20 }, ctrl: false, alt: true, shift: false, unitsPerPx: 1, target: 0 };
    let st = pointerDown(editorState(s), inp);
    expect(st.drag?.kind).toBe("handle");
    st = pointerUp(st);
    expect(st.session.model.subs[0].anchors[1].mode).toBe("broken");
    st = undo(st);
    expect(st.session.model.subs[0].anchors[1].mode).toBe("smooth");
  });

  it("a curve handle drag after a full history is still the first thing Ctrl+Z takes back", () => {
    const m = loadObjects('<svg viewBox="0 0 100 100"><path fill="none" stroke="#000" d="M10 50C10 20 90 20 90 50"/></svg>', [IDENTITY]);
    let s = newSession(m, [0]);
    for (let k = 0; k < 60; k++) s = pick(commit(s, { ...s.model, paint: { 0: k % 2 === 0 ? "#111111" : "#222222" } }), k % 2);
    s = { ...s, selection: [{ sub: 0, i: 0 }] };
    const before = toPathData(s.model);
    const inp = (x: number, y: number) => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 1, target: 0 });
    let st = pointerDown(editorState(s), inp(10, 20));
    expect(st.drag?.kind).toBe("handle");
    st = pointerUp(pointerMove(st, inp(30, 5)));
    expect(toPathData(st.session.model)).not.toBe(before);
    st = undo(st);
    expect(toPathData(st.session.model)).toBe(before);
  });
});
