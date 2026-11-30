// pathedit_isolate.test.tsx — isolate mode in edit mode (2026-11-29): the key
// 0 (top row or numpad) isolates the selected objects — everything else is
// dimmed and cannot be picked — and 0 again leaves it. The mode is shown by a
// light red background (5 % of the colour).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { doubleClick, editorState, keyDown, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { isLocked, toggleIsolate } from "../src/lib/pathedit/isolate";
import { IDENTITY } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { newSession } from "../src/lib/pathedit/session";
import { splitSession } from "../src/lib/pathedit/split";
import { EDIT_HOTKEYS, modalKeyAction } from "../src/svg/pathedit/hotkeys";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sq = (x: number, fill: string) => `<path fill="${fill}" d="M${x} 0L${x + 20} 0L${x + 20} 20L${x} 20Z"/>`;
/** Three squares side by side, 10 apart: red 0, green 1, blue 2. */
const SRC = `<svg viewBox="0 0 200 100">${sq(0, "red")}${sq(30, "green")}${sq(60, "blue")}</svg>`;
const LINES = '<svg fill="none" stroke="#000" stroke-width="2"><path d="M0 0L20 0M0 5L20 5"/><path d="M0 10L20 10"/><path d="M0 20L20 20"/></svg>';
const I = [IDENTITY, IDENTITY, IDENTITY];
const start = (objects: number[] = [], src = SRC): EditorState => editorState(newSession(loadObjects(src, I), objects));
const isolated = (objects: number[], src = SRC): EditorState => { const st = start(objects, src); return { ...st, session: toggleIsolate(st.session) }; };
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const click = (st: EditorState, input: PointerInput): EditorState => pointerUp(pointerDown(st, input));

describe("entering and leaving", () => {
  it("isolates the selected objects: every other object is locked; again leaves the mode", () => {
    const s = toggleIsolate(start([1]).session);
    expect(s.locked).toEqual([0, 2]);
    expect(isLocked(s, 0)).toBe(true);
    expect(isLocked(s, 1)).toBe(false);
    expect(s.objects).toEqual([1]);
    const out = toggleIsolate(s);
    expect(out.locked).toBeUndefined();
    expect(isLocked(out, 0)).toBe(false);
  });

  it("with nothing selected there is nothing to isolate", () => {
    const s = start().session;
    expect(toggleIsolate(s)).toBe(s);
  });

  it("the key 0 — top row or numpad, no modifier — asks for it, and the legend lists it", () => {
    const key = (k: string, code: string, ctrl = false) => modalKeyAction({ key: k, code, ctrlKey: ctrl, metaKey: false, shiftKey: false, altKey: false });
    expect(key("0", "Digit0")).toBe("isolate");
    expect(key("0", "Numpad0")).toBe("isolate");
    expect(key("Insert", "Numpad0")).toBe("isolate"); // the numpad's 0 with Num Lock off
    expect(key("0", "Digit0", true)).toBeNull();
    expect(EDIT_HOTKEYS.map((h) => h.keys)).toContain("0");
  });
});

describe("while isolated, nothing else can be picked", () => {
  it("a click on a locked fill picks nothing; the isolated one still moves", () => {
    const st = isolated([1]);
    expect(click(st, on(10, 10, { target: 0 })).session.objects).toEqual([1]);
    const moved = pointerUp(pointerMove(pointerDown(st, on(40, 10, { target: 1 })), on(45, 10, { target: 1 })));
    expect(moved.session.model.subs[1].anchors[0]).toMatchObject({ x: 35, y: 0 });
    expect(moved.session.locked).toEqual([0, 2]);
  });

  it("a box and Ctrl+A take only the isolated objects' points", () => {
    const boxed = pointerUp(pointerMove(pointerDown(isolated([1]), on(-5, -5)), on(90, 30)));
    expect(boxed.session.objects).toEqual([1]);
    expect(boxed.session.selection.map((r) => r.sub)).toEqual([1, 1, 1, 1]);
    const all = keyDown(isolated([1]), { key: "a", ctrl: true, shift: false }).state;
    expect(all.session.objects).toEqual([1]);
    expect(new Set(all.session.selection.map((r) => r.sub))).toEqual(new Set([1]));
  });

  it("a locked line is not picked by a click, a Shift+click or a double-click", () => {
    const st = isolated([1], LINES);
    expect(click(st, on(10, 20)).session.objects).toEqual([1]);
    expect(click(st, on(10, 20, { shift: true })).session.objects).toEqual([1]);
    expect(doubleClick(st, on(10, 20)).session.objects).toEqual([1]);
    expect(click(st, on(10, 10)).session.selection).toHaveLength(2);
  });

  it("an object made inside the mode (split off) is not locked", () => {
    const st = isolated([0], LINES);
    const picked = click(st, on(10, 5));
    const s = splitSession(picked.session);
    expect(s.objects).toEqual([3]);
    expect(isLocked(s, 3)).toBe(false);
    expect(click(editorState({ ...s, objects: [0], selection: [] }), on(10, 5)).session.objects).toEqual([3]);
  });
});

describe("isolate mode on the edit surface", () => {
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });
  const q = (id: string) => host.querySelector(`[data-testid="e-${id}"]`) as HTMLElement | null;
  const mount = () => act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
  const press = (id: string) => act(async () => { q(id)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
  const zero = (code = "Digit0") => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", code, bubbles: true, cancelable: true })); });
  const surface = () => host.querySelector(".svg-edit-surface") as HTMLElement;
  const shape = (o: number) => (q("") ?? host).querySelector(".svg-preview")?.shadowRoot?.querySelector(`[data-edit-path="${o}"]`) as SVGElement;

  it("0 isolates the selected object: light red background, the others dimmed and locked in the list; 0 again leaves", async () => {
    await mount();
    expect(q("isolate")?.getAttribute("aria-pressed")).toBe("false");
    await zero(); // nothing selected: nothing happens
    expect(surface().classList.contains("isolating")).toBe(false);
    await press("layer-o1");
    await zero();
    expect(surface().classList.contains("isolating")).toBe(true);
    expect(q("isolate")?.getAttribute("aria-pressed")).toBe("true");
    expect(shape(0).style.opacity).toBe("0.25");
    expect(shape(1).style.opacity).toBe("");
    expect(q("layer-o0")?.classList.contains("locked")).toBe(true);
    expect(q("layer-o1")?.classList.contains("locked")).toBe(false);
    await press("layer-o0"); // a locked row cannot be selected
    expect(q("layer-o0")?.getAttribute("aria-selected")).toBe("false");
    expect(q("layer-o1")?.getAttribute("aria-selected")).toBe("true");
    await zero("Numpad0");
    expect(surface().classList.contains("isolating")).toBe(false);
    expect(shape(0).style.opacity).toBe("");
    expect(q("layer-o0")?.classList.contains("locked")).toBe(false);
  });

  it("isolates EVERY selected object, not one — picked in the list with Ctrl, or by a Shift+click on the board (2026-11-30)", async () => {
    await mount();
    await press("layer-o0");
    await act(async () => { q("layer-o2")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })); });
    await zero();
    expect(shape(0).style.opacity).toBe("");
    expect(shape(2).style.opacity).toBe("");
    expect(shape(1).style.opacity).toBe("0.25");
    expect(q("layer-o0")?.classList.contains("locked")).toBe(false);
    expect(q("layer-o2")?.classList.contains("locked")).toBe(false);
    expect(q("layer-o1")?.classList.contains("locked")).toBe(true);
  });

  it("the button does the same, and the mode's background is light red at 5 %", async () => {
    await mount();
    await press("layer-o2");
    await press("isolate");
    expect(surface().classList.contains("isolating")).toBe(true);
    await press("isolate");
    expect(surface().classList.contains("isolating")).toBe(false);
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/\.svg-edit-surface\.isolating \{ background: rgb\(255 64 64 \/ 5%\); \}/);
    expect(css).toMatch(/\.svg-edit-surface\.isolating \.svg-edit-board \{[^}]*inset 0 0 0 9999px rgb\(255 64 64 \/ 5%\)/);
  });
});

describe("several objects isolated together (2026-11-30)", () => {
  it("Shift+click and the box pick several; 0 isolates them all", () => {
    let st = click(start(), on(10, 10, { target: 0 }));
    st = click(st, on(70, 10, { target: 2, shift: true }));
    expect(st.session.objects).toEqual([0, 2]);
    expect(toggleIsolate(st.session).locked).toEqual([1]);
    const boxed = pointerUp(pointerMove(pointerDown(start(), on(-5, -5)), on(55, 30)));
    expect(toggleIsolate(boxed.session).locked).toEqual([2]);
  });
});
