// @vitest-environment happy-dom
// svg_edit_selected_color.test.tsx — the colour bar follows the selection
// (2026-11-30, user: "if the user selects a new object the colour should change
// to this object automatically"). Selecting an object makes its colour the
// current colour: its fill, or — for a line-only shape — its line colour; the
// session's own colours first. Several selected: the one picked last. A colour
// the app cannot read (none, a gradient) leaves the current colour as it is.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditorState } from "../src/lib/pathedit/gesture";
import { IDENTITY } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { objectColor } from "../src/lib/pathedit/recolour";
import { newSession } from "../src/lib/pathedit/session";
import { getPalette, resetPaletteCache } from "../src/svg/pathedit/editcolors";
import { useSelectedColor } from "../src/svg/pathedit/useSelectedColor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const I = [IDENTITY, IDENTITY, IDENTITY];
const SRC = '<svg viewBox="0 0 100 100"><path fill="#593218" d="M10 10L40 10L40 40L10 40Z"/>'
  + '<path fill="none" stroke="#28acee" d="M60 50L90 50"/><path fill="url(#g)" d="M0 0L5 0L5 5Z"/></svg>';
const model = () => loadObjects(SRC, I);

describe("objectColor", () => {
  it("a filled shape: its fill; a line-only shape: its line colour", () => {
    expect(objectColor(SRC, model(), 0)).toBe("#593218");
    expect(objectColor(SRC, model(), 1)).toBe("#28ACEE");
  });

  it("the session's own colour first", () => {
    expect(objectColor(SRC, { ...model(), paint: { 0: "#111111" } }, 0)).toBe("#111111");
    expect(objectColor(SRC, { ...model(), strokes: { 1: "#222222" } }, 1)).toBe("#222222");
  });

  it("a colour it cannot read: none", () => {
    expect(objectColor(SRC, model(), 2)).toBeNull();
  });
});

describe("the current colour follows the selection", () => {
  let box: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { localStorage.clear(); resetPaletteCache(); box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
  afterEach(() => { act(() => ui.unmount()); box.remove(); });
  const state = (objects: number[]) => ({ session: newSession(model(), objects), drag: null, snap: null, marquee: null }) as EditorState;
  function Probe({ st }: { st: EditorState }) { useSelectedColor(SRC, st); return null; }
  const show = (st: EditorState) => act(() => { ui.render(<Probe st={st} />); });

  it("selecting an object takes its colour; selecting another takes that one's", () => {
    show(state([0]));
    expect(getPalette().fg).toBe("#593218");
    show(state([1]));
    expect(getPalette().fg).toBe("#28ACEE");
  });

  it("several selected: the one picked last; nothing selected: the colour stays", () => {
    show(state([1, 0]));
    expect(getPalette().fg).toBe("#593218");
    show(state([]));
    expect(getPalette().fg).toBe("#593218");
  });

  it("a colour changed by hand stays while the same objects stay selected", async () => {
    const st = state([0]);
    show(st);
    const { changePalette } = await import("../src/svg/pathedit/editcolors");
    const { withFg } = await import("../src/lib/pathedit/palette");
    act(() => { changePalette((p) => withFg(p, "#ABCDEF")); });
    show({ ...st, session: { ...st.session } });
    expect(getPalette().fg).toBe("#ABCDEF");
  });
});
