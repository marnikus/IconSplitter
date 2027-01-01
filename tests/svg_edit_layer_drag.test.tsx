// svg_edit_layer_drag.test.tsx — dragging rows of the Layers panel (2027-01-01,
// user: "make dragging layers in the layer panel possible, also changing layers
// between groups"): a line shows where the layers land, a group's row lights up
// when they go inside it, letting go moves them in one undo step, Esc puts the
// drag down, and a press without a move still only selects.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAt, type RowBox } from "../src/lib/pathedit/layerdrop";
import { EDIT_SETTINGS_KEY, forgetEditSettings } from "../src/svg/editsettings";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const H = 30;
/** Rows as the list shows them: key and depth; 30 px each. */
const rows = (...list: [string, number][]): RowBox[] => list.map(([key, depth], k) => ({ key, depth, top: k * H, height: H }));
const LIST = rows(["g1", 0], ["o3", 1], ["g2", 1], ["o2", 2], ["o1", 2], ["o0", 0]);

describe("where a dragged row lands", () => {
  const at = (y: number, x = 200) => dropAt(LIST, { x, y });
  it("above or below a shape, by the half of its row the pointer is on", () => {
    expect(at(H + 4)).toMatchObject({ at: "above", key: "o3" });
    expect(at(5 * H + 26)).toMatchObject({ at: "below", key: "o0" });
  });
  it("a group's row: its upper edge is above the group, the rest of it is inside", () => {
    expect(at(3)).toMatchObject({ at: "above", key: "g1" });
    expect(at(18)).toMatchObject({ at: "inside", key: "g1" });
    expect(at(2 * H + 20)).toMatchObject({ at: "inside", key: "g2" });
  });
  it("under the last layer of a group, the pointer's side chooses how far out it goes", () => {
    expect(at(4 * H + 26)).toMatchObject({ at: "below", key: "o1", depth: 2 });
    expect(at(4 * H + 26, 22)).toMatchObject({ at: "below", key: "g2", depth: 1 });
    expect(at(4 * H + 26, 2)).toMatchObject({ at: "below", key: "g1", depth: 0 });
    expect(at(3 * H + 26, 2)).toMatchObject({ at: "below", key: "o2", depth: 2 }); // not the last one: it stays inside
  });
  it("past the ends of the list: on top of everything, under everything", () => {
    expect(at(-20)).toMatchObject({ at: "above", key: "g1" });
    expect(at(900)).toMatchObject({ at: "below", key: "o0" });
    expect(dropAt(rows(["g1", 0], ["o3", 1]), { x: 200, y: 500 })).toMatchObject({ at: "below", key: "g1" });
    expect(dropAt([], { x: 0, y: 0 })).toBeNull();
  });
});

describe("dragging in the panel", () => {
  const SRC = '<svg viewBox="0 0 90 90"><g id="bun" fill="#FFB020"><path d="M0 0L9 0L9 9Z"/><path d="M10 0L19 0L19 9Z"/></g><g id="seeds" fill="#FFF3D0"><path d="M20 0L29 0L29 9Z"/></g></svg>';
  let host: HTMLDivElement;
  let ui: Root;
  const onFinish = vi.fn();
  beforeEach(async () => {
    localStorage.removeItem(EDIT_SETTINGS_KEY); forgetEditSettings(); onFinish.mockClear();
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={onFinish} onCancel={vi.fn()} />); });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function rect(this: HTMLElement) {
      const k = keys().indexOf(this.dataset.testid?.replace("e-layer-", "") ?? "");
      return (k < 0 ? { left: 0, top: 0, width: 220, height: 600, right: 220, bottom: 600 } : { left: 0, top: k * H, width: 220, height: H, right: 220, bottom: (k + 1) * H }) as DOMRect;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); act(() => ui.unmount()); host.remove(); });
  const q = (id: string) => host.querySelector(`[data-testid="e-${id}"]`) as HTMLElement | null;
  const keys = () => Array.from(host.querySelectorAll('[data-testid^="e-layer-"]')).map((el) => (el as HTMLElement).dataset.testid?.replace("e-layer-", "") ?? "");
  const fire = (to: EventTarget, type: string, y: number, x = 200) => act(async () => { to.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })); });
  const grab = async (key: string) => { const y = keys().indexOf(key) * H + 15; await fire(q(`layer-${key}`) as HTMLElement, "pointerdown", y); return y; };
  const key = (k: string, init: KeyboardEventInit = {}) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init })); });
  const picked = () => keys().filter((k) => q(`layer-${k}`)?.getAttribute("aria-selected") === "true");

  it("a shape dragged onto another group's row goes into it; Ctrl+Z takes it back in one step", async () => {
    expect(keys()).toEqual(["g1", "o2", "g0", "o1", "o0"]);
    await grab("o0");
    await fire(window, "pointermove", 20);
    expect(q("layer-g1")?.className).toContain("drop-inside");
    expect(q("layers-drag")?.textContent).toContain("<Path>");
    await fire(window, "pointerup", 20);
    expect(keys()).toEqual(["g1", "o0", "o2", "g0", "o1"]);
    expect(picked()).toEqual(["o0"]);
    expect(q("layers-drag")).toBeNull();
    await act(async () => { q("finish")?.click(); });
    expect(onFinish.mock.calls[0][0]).toContain('<g id="seeds" fill="#FFF3D0"><path d="M20 0L29 0L29 9Z"/><path d="M0 0L9 0L9 9Z" fill="#FFB020"/></g>');
    await key("z", { ctrlKey: true });
    expect(keys()).toEqual(["g1", "o2", "g0", "o1", "o0"]);
  });

  it("a whole group is dragged by its row; the line shows the place", async () => {
    await grab("g1");
    await fire(window, "pointermove", 4 * H + 26, 2);
    expect(q("layers-line")?.style.top).toBe(`${5 * H}px`);
    await fire(window, "pointerup", 4 * H + 26, 2);
    expect(keys()).toEqual(["g0", "o1", "o0", "g1", "o2"]);
  });

  it("all selected rows go together", async () => {
    await act(async () => { q("layer-o0")?.click(); });
    await act(async () => { q("layer-o2")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })); });
    await grab("o0");
    await fire(window, "pointermove", 3 * H + 3);
    expect(q("layers-drag")?.textContent).toContain("2 layers");
    await fire(window, "pointerup", 3 * H + 3);
    expect(keys()).toEqual(["g0", "g1", "o2", "o0", "o1"]);
  });

  it("Esc puts the drag down; a press without a move only selects; a group is never dropped into itself", async () => {
    await grab("o0");
    await fire(window, "pointermove", 20);
    await key("Escape");
    expect(q("layers-drag")).toBeNull();
    await fire(window, "pointerup", 20);
    expect(keys()).toEqual(["g1", "o2", "g0", "o1", "o0"]);
    const y = await grab("o1");
    await fire(window, "pointermove", y + 2);
    await fire(window, "pointerup", y + 2);
    await act(async () => { q("layer-o1")?.click(); });
    expect(picked()).toEqual(["o1"]);
    await grab("g0");
    await fire(window, "pointermove", 3 * H + 3);
    expect(q("layers-line")).toBeNull();
    await fire(window, "pointerup", 3 * H + 3);
    expect(keys()).toEqual(["g1", "o2", "g0", "o1", "o0"]);
  });

  it("Ctrl+Shift+G opens a section chosen in the list, Ctrl+[ moves one, and the bar says what happened", async () => {
    await act(async () => { q("layer-g1")?.click(); });
    await key("[", { code: "BracketLeft", ctrlKey: true });
    expect(keys()).toEqual(["g0", "o1", "o0", "g1", "o2"]);
    await act(async () => { q("layer-g0")?.click(); });
    await key("G", { ctrlKey: true, shiftKey: true });
    expect(q("shapes-note")?.textContent).toBe("Ungrouped");
    expect(keys()).toEqual(["o1", "o0", "g1", "o2"]);
    const art = host.querySelector('[data-testid="e"]')?.shadowRoot?.querySelector("svg");
    expect(Array.from(art?.children ?? []).filter((el) => !el.hasAttribute("data-edit-overlay")).map((el) => el.tagName)).toEqual(["g", "path", "path"]);
  });
});
