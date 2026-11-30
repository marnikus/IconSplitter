// svg_edit_live_color.test.tsx — the edit mode's colour applies LIVE to the
// selected shapes (2026-11-30, user: "select the object, click a swatch — the
// colour is not applied … after the colour changed it should apply live, to the
// fill or the stroke"). A shape that fills gets the fill; a line-only shape gets
// the stroke colour. Every way the bar changes the colour applies it (swatches,
// the picker, the hex field, close colours, swap); nothing selected = only the
// colour changes. Dragging in the picker is one undo step.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { colorObjects } from "../src/lib/pathedit/recolour";
import { IDENTITY, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects, objectData } from "../src/lib/pathedit/objects";
import { withPaint } from "../src/lib/pathedit/paintwrite";
import { annotatePaths } from "../src/lib/pathedit/svgdoc";
import { newSession } from "../src/lib/pathedit/session";
import type { EditorState } from "../src/lib/pathedit/gesture";
import EditColorBar from "../src/svg/pathedit/EditColorBar";
import { resetPaletteCache, changePalette } from "../src/svg/pathedit/editcolors";
import { livePaint } from "../src/svg/pathedit/livepaint";
import { useEditFill } from "../src/svg/pathedit/useEditFill";
import { saveSwatch } from "../src/lib/pathedit/palette";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const I = [IDENTITY, IDENTITY, IDENTITY];
const SRC = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L90 10L90 90L10 90Z"/><path fill="none" stroke="#000" d="M0 50L100 50"/></svg>';
const model = (): PathModel => loadObjects(SRC, I);

beforeEach(() => { localStorage.clear(); resetPaletteCache(); });

describe("colorObjects", () => {
  it("a filled shape gets the fill, a line-only shape the stroke colour", () => {
    const out = colorObjects(model(), [0, 1], "#28ACEE") as PathModel;
    expect(out.paint?.[0]).toBe("#28ACEE");
    expect(out.strokes?.[1]).toBe("#28ACEE");
    expect(out.paint?.[1]).toBeUndefined();
  });

  it("nothing selected → no change", () => {
    expect(colorObjects(model(), [], "#28ACEE")).toBeNull();
  });

  it("is written into the file and drawn on the artboard", () => {
    const out = colorObjects(model(), [1], "#28ACEE") as PathModel;
    expect(withPaint(SRC, out, { order: [0, 1], dOf: () => "" })).toContain('stroke="#28ACEE"');
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = annotatePaths(SRC);
    livePaint(root, out, (o) => objectData(out, o, IDENTITY), true);
    const line = root.querySelector('[data-edit-path="1"]') as SVGElement;
    expect(line.style.getPropertyValue("stroke")).toMatch(/#28acee|rgb\(40, 172, 238\)/i);
  });
});

describe("the colour bar applies to the selection", () => {
  let box: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
  afterEach(() => { act(() => ui.unmount()); box.remove(); });
  const el = (id: string) => box.querySelector(`[data-testid="${id}"]`) as HTMLInputElement;
  const show = (selected: number, got: string[]) =>
    act(() => { ui.render(<EditColorBar testid="ed" selected={selected} onFillSelected={() => undefined} onColor={(c) => got.push(c)} />); });

  it("a saved swatch, the hex field, the picker and swap apply the colour when shapes are selected", () => {
    changePalette((p) => saveSwatch(p, "#28ACEE"));
    const got: string[] = [];
    show(1, got);
    act(() => { el("ed-color-saved-28ACEE").click(); });
    const hex = el("ed-color-hex");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(hex, "#112233"); hex.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => { hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    const pick = el("ed-color-fg");
    act(() => { set.call(pick, "#445566"); pick.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => { el("ed-color-swap").click(); });
    expect(got.slice(0, 3)).toEqual(["#28ACEE", "#112233", "#445566"]);
    expect(got).toHaveLength(4);
  });

  it("with nothing selected only the colour changes", () => {
    changePalette((p) => saveSwatch(p, "#28ACEE"));
    const got: string[] = [];
    show(0, got);
    act(() => { el("ed-color-saved-28ACEE").click(); });
    expect(got).toEqual([]);
  });
});

describe("live colour in the session", () => {
  let box: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
  afterEach(() => { act(() => ui.unmount()); box.remove(); });

  it("changes in a row are ONE undo step; another edit in between starts a new one", () => {
    let state: EditorState = { session: { ...newSession(model()), objects: [0] } } as unknown as EditorState;
    let api: ReturnType<typeof useEditFill> | null = null;
    function Probe() {
      api = useEditFill(SRC, state, (s) => { state = s; });
      return null;
    }
    const render = () => act(() => { ui.render(<Probe />); });
    render();
    act(() => { api!.paintSelected("#111111"); }); render();
    act(() => { api!.paintSelected("#222222"); }); render();
    act(() => { api!.paintSelected("#333333"); }); render();
    expect(state.session.model.paint?.[0]).toBe("#333333");
    expect(state.session.undo).toHaveLength(1);
    expect(state.session.undo[0].paint?.[0]).toBeUndefined();
  });
});
