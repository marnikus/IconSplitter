// @vitest-environment happy-dom
// svg_edit_ctrl_right_fill.test.tsx — Ctrl + right-click fills (2026-11-30, user:
// "Ctrl + right click on an empty area fills this area with the current
// colour"). With ANY tool, Ctrl + right-click on a closed area fills it with the
// current colour, exactly like a click of the Fill tool (K) — one undo step, the
// tool stays. A plain right-click, or one outside every closed area, does nothing.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditorState, PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { withFg } from "../src/lib/pathedit/palette";
import { newSession } from "../src/lib/pathedit/session";
import { changePalette, resetPaletteCache } from "../src/svg/pathedit/editcolors";
import { useEditFill } from "../src/svg/pathedit/useEditFill";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A square outline (no fill): its inside is an empty closed area. */
const SRC = '<svg viewBox="0 0 100 100" fill="none" stroke="#000"><path d="M20 20L60 20L60 60L20 60Z"/></svg>';
const at = (x: number, y: number): PointerInput => ({ p: { x, y }, ctrl: true, alt: false, shift: false, unitsPerPx: 0.1 });

let box: HTMLDivElement;
let ui: Root;
beforeEach(() => { localStorage.clear(); resetPaletteCache(); box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
afterEach(() => { act(() => ui.unmount()); box.remove(); });

function press(x: number, y: number, e: Partial<PointerEvent>): { state: EditorState; used: boolean } {
  let state = { session: newSession(loadObjects(SRC, [IDENTITY])), drag: null, snap: null, marquee: null } as EditorState;
  let api: ReturnType<typeof useEditFill> | null = null;
  function Probe() { api = useEditFill(SRC, state, (s) => { state = s; }); return null; }
  act(() => { ui.render(<Probe />); });
  let used = false;
  act(() => { used = api!.onPress(at(x, y), { altKey: false, shiftKey: false, ...e } as PointerEvent); });
  return { state, used };
}

describe("Ctrl + right-click", () => {
  it("fills the empty closed area with the current colour — Select tool, one undo step, tool kept", () => {
    changePalette((p) => withFg(p, "#28ACEE"));
    const { state, used } = press(40, 40, { button: 2, ctrlKey: true });
    expect(used).toBe(true);
    expect(Object.values(state.session.model.paint ?? {})).toEqual(["#28ACEE"]);
    expect(state.session.undo).toHaveLength(1);
    expect(state.session.tool).toBe("select");
  });

  it("outside every closed area nothing is filled (the press is still taken: no menu, no selection)", () => {
    const { state, used } = press(90, 90, { button: 2, ctrlKey: true });
    expect(used).toBe(true);
    expect(state.session.undo).toHaveLength(0);
  });

  it("a plain right-click and a plain left click are not a fill", () => {
    expect(press(40, 40, { button: 2, ctrlKey: false }).used).toBe(false);
    expect(press(40, 40, { button: 0, ctrlKey: false }).used).toBe(false);
  });
});
