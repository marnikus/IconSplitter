// @vitest-environment happy-dom
// svg_edit_eyedrop.test.tsx — the eyedropper (2026-11-30, user: "select the
// object, press I, click on a colour to copy it and apply it to this object").
// I picks the Eyedropper tool; a click on a shape takes the colour drawn there
// (the session's own first) as the current colour and puts it on the selected
// shapes — a filled one's fill, a line-only one's stroke — as one undo step per
// click. The click never changes the selection. Nothing selected: only the
// current colour changes.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditorState, PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { newSession, setTool } from "../src/lib/pathedit/session";
import { getPalette, resetPaletteCache } from "../src/svg/pathedit/editcolors";
import { useEditFill } from "../src/svg/pathedit/useEditFill";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const I = [IDENTITY, IDENTITY, IDENTITY];
const SRC = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L40 10L40 40L10 40Z"/><path fill="none" stroke="#000" d="M60 50L90 50"/></svg>';
const press = { p: { x: 25, y: 25 }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1 } as PointerInput;

/** A pointer event whose top element is drawn shape `o`. */
function clickOn(o: number): PointerEvent {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
  el.setAttribute("data-edit-path", String(o));
  return { composedPath: () => [el], altKey: false, shiftKey: false } as unknown as PointerEvent;
}

let box: HTMLDivElement;
let ui: Root;
beforeEach(() => { localStorage.clear(); resetPaletteCache(); box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
afterEach(() => { act(() => ui.unmount()); box.remove(); });

function harness(objects: number[]) {
  const model: PathModel = { ...loadObjects(SRC, I), paint: { 0: "#123456" } }; // the square's colour, set in this session
  let state = { session: setTool(newSession(model, objects), "eyedrop"), drag: null, snap: null, marquee: null } as EditorState;
  let api: ReturnType<typeof useEditFill> | null = null;
  function Probe() { api = useEditFill(SRC, state, (s) => { state = s; }); return null; }
  const render = () => act(() => { ui.render(<Probe />); });
  render();
  return { get state() { return state; }, press: (o: number) => { let used = false; act(() => { used = api!.onPress(press, clickOn(o)); }); render(); return used; } };
}

describe("the eyedropper", () => {
  it("copies the clicked colour onto the selected line-only shape (its stroke), one undo step", () => {
    const h = harness([1]);
    expect(h.press(0)).toBe(true);
    expect(getPalette().fg).toBe("#123456");
    expect(h.state.session.model.strokes?.[1]).toBe("#123456");
    expect(h.state.session.objects).toEqual([1]); // the selection stays
    expect(h.state.session.undo).toHaveLength(1);
    expect(h.state.session.tool).toBe("select"); // back to Select once applied (2026-11-30)
  });

  it("shows an eyedropper cursor, its tip on the picked point", () => {
    const css = readFileSync("src/index.css", "utf8");
    const rule = /\.svg-preview\.editing\[data-tool="eyedrop"\]\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toMatch(/cursor:\s*url\("data:image\/svg\+xml/);
    expect(rule).toMatch(/\)\s+\d+\s+\d+,\s*crosshair/); // hotspot, then a fallback
  });

  it("nothing selected: only the current colour changes", () => {
    const h = harness([]);
    h.press(0);
    expect(getPalette().fg).toBe("#123456");
    expect(h.state.session.undo).toHaveLength(0);
    expect(h.state.session.tool).toBe("select");
  });

  it("a click on no shape does nothing", () => {
    const h = harness([1]);
    const before = getPalette().fg;
    const e = { composedPath: () => [document.createElement("div")], altKey: false, shiftKey: false } as unknown as PointerEvent;
    let api: ReturnType<typeof useEditFill> | null = null;
    function Probe() { api = useEditFill(SRC, h.state, () => undefined); return null; }
    act(() => { ui.render(<Probe />); });
    act(() => { api!.onPress(press, e); });
    expect(getPalette().fg).toBe(before);
  });
});
