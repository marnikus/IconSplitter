// @vitest-environment happy-dom
// pathedit_isolate_cuts.test.tsx — in isolate mode, crossings are only between
// the isolated objects (2026-11-30, user). A locked object neither bounds an
// Alt+Shift line cut nor closes an area for the Fill tool or an Alt+Shift fill
// cut, and the locked objects come out of every cut exactly as they went in.
// With isolate mode off, everything crosses as before.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { editorState, hoverAt, pointerDown, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { toggleIsolate } from "../src/lib/pathedit/isolate";
import { IDENTITY, toPathData, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects, objectData } from "../src/lib/pathedit/objects";
import { newSession, setTool } from "../src/lib/pathedit/session";
import { resetPaletteCache } from "../src/svg/pathedit/editcolors";
import { useEditFill } from "../src/svg/pathedit/useEditFill";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const I = [IDENTITY, IDENTITY, IDENTITY];
/** A free horizontal line (0) crossed by a vertical line (1) at x = 80. */
const CROSS = '<svg viewBox="0 0 100 100" fill="none" stroke="#000"><path d="M0 10L100 10"/><path d="M80 0L80 20"/></svg>';
/** A free line (0) and a square outline (1) that alone closes an area. */
const BOXED = '<svg viewBox="0 0 100 100" fill="none" stroke="#000"><path d="M0 90L100 90"/><path d="M20 20L60 20L60 60L20 60Z"/></svg>';
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const start = (src: string, objects: number[]): EditorState => editorState(newSession(loadObjects(src, I), objects));
const isolated = (src: string, objects: number[]): EditorState => { const st = start(src, objects); return { ...st, session: toggleIsolate(st.session) }; };
const cutAt = (st: EditorState, x: number, y: number) => pointerUp(pointerDown(st, on(x, y, { alt: true, shift: true })));
const data = (m: PathModel, o: number) => objectData(m, o, IDENTITY);

describe("Alt+Shift line cut", () => {
  it("not isolated: the tail past the crossing goes", () => {
    const st = cutAt(start(CROSS, [0, 1]), 90, 10);
    expect(data(st.session.model, 0)).toBe("M0 10L80 10");
  });

  it("isolated without the crossing line: no crossing, nothing is cut, and no red hint", () => {
    const st0 = isolated(CROSS, [0]);
    const st = cutAt(st0, 90, 10);
    expect(toPathData(st.session.model)).toBe(toPathData(st0.session.model));
    expect(hoverAt(st0, on(90, 10, { alt: true, shift: true })).cutHint ?? null).toBeNull();
  });

  it("isolated WITH the crossing line: it still cuts there; nothing locked changes", () => {
    const st = cutAt(isolated(CROSS, [0, 1]), 90, 10);
    expect(data(st.session.model, 0)).toBe("M0 10L80 10");
  });
});

describe("Fill tool in isolate mode", () => {
  let box: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { localStorage.clear(); resetPaletteCache(); box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
  afterEach(() => { act(() => ui.unmount()); box.remove(); });

  function fillClick(st0: EditorState, x: number, y: number): EditorState {
    let state = { ...st0, session: setTool(st0.session, "fill") };
    let api: ReturnType<typeof useEditFill> | null = null;
    function Probe() { api = useEditFill(BOXED, state, (s) => { state = s; }); return null; }
    act(() => { ui.render(<Probe />); });
    act(() => { api!.onPress(on(x, y), { altKey: false, shiftKey: false } as PointerEvent); });
    return state;
  }

  it("not isolated: the square's inside fills", () => {
    const st = fillClick(start(BOXED, [0]), 40, 40);
    expect(st.session.undo).toHaveLength(1);
  });

  it("isolated without the square: its inside is no closed area — nothing fills; the square is untouched", () => {
    const st0 = isolated(BOXED, [0]);
    const st = fillClick(st0, 40, 40);
    expect(st.session.undo).toHaveLength(0);
    expect(data(st.session.model, 1)).toBe(data(st0.session.model, 1));
  });
});

describe("Alt+Shift fill cut in isolate mode", () => {
  /** A free filled square (0) split by a line (1) across its middle. */
  const SPLIT = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L90 10L90 90L10 90Z"/><path fill="none" stroke="#000" d="M0 50L100 50"/></svg>';
  it("not isolated: only the half under the click is cut out", () => {
    const st = cutAt(start(SPLIT, [0]), 50, 30);
    expect(data(st.session.model, 0)).not.toBe("M10 10L90 10L90 90L10 90Z");
    expect(st.session.undo).toHaveLength(1);
  });

  it("isolated without the line: the line does not split the area; the locked line is byte for byte as it was", () => {
    const st0 = isolated(SPLIT, [0]);
    const plain = cutAt(start(SPLIT, [0]), 50, 30);
    const st = cutAt(st0, 50, 30);
    expect(st.session.undo).toHaveLength(1);
    expect(data(st.session.model, 0)).not.toBe(data(plain.session.model, 0));
    expect(data(st.session.model, 1)).toBe(data(st0.session.model, 1));
  });
});
