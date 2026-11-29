// pathedit_draw_empty.test.tsx — Draw in empty space (2026-11-29). A line
// started with nothing selected belonged to no object, and one started with a
// fill selected became part of that fill: neither is drawn as a line, so only
// the points ("dots") showed and Finish did not write it. A new line now goes
// into the first selected object that draws a line — and when there is none it
// becomes an OBJECT OF ITS OWN, drawn and written like the file's first line.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorState, keyDown, pointerDown, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY } from "../src/lib/pathedit/model";
import { loadObjects, writeObjects } from "../src/lib/pathedit/objects";
import { newSession, setTool } from "../src/lib/pathedit/session";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Object 0 is a fill, object 1 a line. */
const SRC = '<svg viewBox="0 0 200 100"><path fill="red" d="M0 0L20 0L20 20L0 20Z"/><path fill="none" stroke="#000" stroke-width="2" d="M0 40L20 40"/></svg>';
const I = [IDENTITY, IDENTITY];
const start = (objects: number[] = []): EditorState => editorState(setTool(newSession(loadObjects(SRC, I), objects), "draw"));
const on = (x: number, y: number): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1 });
const click = (st: EditorState, x: number, y: number): EditorState => pointerUp(pointerDown(st, on(x, y)));
const three = (st: EditorState): EditorState => click(click(click(st, 100, 50), 120, 50), 120, 70);

describe("Draw in empty space makes a line that is drawn", () => {
  it("nothing selected: the line is a new object, drawn like the file's line shape, and selected", () => {
    const s = three(start()).session;
    expect(s.model.subs).toHaveLength(3);
    expect(s.model.subs[2]).toMatchObject({ owner: 2, paints: false, halfStroke: 1, closed: false });
    expect(s.model.subs[2].anchors).toHaveLength(3);
    expect(s.model.adds).toEqual([{ owner: 2, above: 1, own: true, like: 1 }]);
    expect(s.objects).toEqual([2]);
    expect(s.active).toBe(2);
    expect(writeObjects(SRC, s, I)).toBe(SRC.replace("</svg>", '<path d="M100 50L120 50L120 70" fill="none" stroke="#000" stroke-width="2"/></svg>'));
  });

  it("a fill selected: the line does not become part of the fill — it is its own object", () => {
    const s = three(start([0])).session;
    expect(s.model.subs[2].owner).toBe(2);
    expect(s.model.subs.filter((x) => x.owner === 0)).toHaveLength(1);
    expect(s.objects).toEqual([0, 2]);
    expect(writeObjects(SRC, s, I)).toContain('<path d="M100 50L120 50L120 70" fill="none" stroke="#000" stroke-width="2"/>');
  });

  it("a line object selected: the new line goes into it, as before", () => {
    const s = three(start([1])).session;
    expect(s.model.subs[2].owner).toBe(1);
    expect(s.model.adds).toBeUndefined();
    expect(writeObjects(SRC, s, I)).toContain('d="M0 40L20 40M100 50L120 50L120 70"');
  });

  it("a second line started after Esc goes into the new (selected) line object; undoing every click takes the object away", () => {
    const one = click(click(start(), 100, 50), 120, 50);
    const two = click(click(keyDown(one, { key: "Escape", ctrl: false, shift: false }).state, 100, 80), 120, 80);
    expect(two.session.model.subs.map((x) => x.owner)).toEqual([0, 1, 2, 2]);
    expect(two.session.model.adds).toHaveLength(1);
    const undo = (st: EditorState): EditorState => keyDown(st, { key: "z", ctrl: true, shift: false }).state;
    const back = undo(undo(undo(undo(two))));
    expect(back.session.model.subs.map((x) => x.owner)).toEqual([0, 1]);
    expect(back.session.model.adds ?? []).toEqual([]);
  });
});

describe("on the edit surface", () => {
  const SCALE = 10;
  const ctm = () => ({ a: SCALE, b: 0, c: 0, d: SCALE, e: 0, f: 0, inverse: () => ({ a: 1 / SCALE, b: 0, c: 0, d: 1 / SCALE, e: 0, f: 0 }) });
  const protos = () => ["Element", "SVGElement", "SVGGraphicsElement", "SVGGeometryElement", "SVGPathElement", "SVGSVGElement"]
    .map((n) => (globalThis as unknown as Record<string, { prototype: object } | undefined>)[n]?.prototype).filter((p): p is object => p !== undefined);
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => {
    for (const p of protos()) Object.defineProperty(p, "getScreenCTM", { configurable: true, writable: true, value: ctm });
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  });
  afterEach(() => { act(() => ui.unmount()); host.remove(); for (const p of protos()) delete (p as { getScreenCTM?: unknown }).getScreenCTM; });
  const node = () => host.querySelector("[data-testid=e]") as HTMLElement;
  const tap = (x: number, y: number) => act(async () => {
    for (const type of ["pointerdown", "pointerup"]) node().dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x * SCALE, clientY: y * SCALE, pointerId: 1 }));
  });

  it("two clicks with the pen in empty space show a line on the artboard, not two dots", async () => {
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", bubbles: true, cancelable: true })); });
    await tap(100, 50);
    await tap(120, 50);
    const drawn = node().shadowRoot?.querySelector('[data-edit-path="2"]');
    expect(drawn?.getAttribute("d")).toBe("M100 50L120 50");
    expect(drawn?.getAttribute("stroke")).toBe("#000");
    expect(drawn?.getAttribute("fill")).toBe("none");
  });
});
