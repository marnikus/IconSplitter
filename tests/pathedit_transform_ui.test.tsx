// pathedit_transform_ui.test.tsx — transform mode in the mounted editor
// (2026-12-04, user: Ctrl+T transform with a movable anchor point): E (and
// Ctrl+T where the browser passes it) or the toolbar's ⤧ button turns it on for
// the selected objects; the artboard shows the anchor point at the box centre;
// dragging it moves it; Esc ends the mode and keeps the selection.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = '<svg viewBox="0 0 100 100"><path fill="#00F" d="M10 10L50 10L50 50L10 50Z"/></svg>';
const SCALE = 2;
const ctm = () => ({ a: SCALE, b: 0, c: 0, d: SCALE, e: 0, f: 0, inverse: () => ({ a: 1 / SCALE, b: 0, c: 0, d: 1 / SCALE, e: 0, f: 0 }) });
const protos = () => ["Element", "SVGElement", "SVGGraphicsElement", "SVGGeometryElement", "SVGPathElement", "SVGSVGElement"]
  .map((n) => (globalThis as unknown as Record<string, { prototype: object } | undefined>)[n]?.prototype).filter((p): p is object => p !== undefined);

let host: HTMLDivElement;
let ui: Root;
beforeEach(async () => {
  for (const p of protos()) Object.defineProperty(p, "getScreenCTM", { configurable: true, writable: true, value: ctm });
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
});
afterEach(() => { act(() => ui.unmount()); host.remove(); for (const p of protos()) delete (p as { getScreenCTM?: unknown }).getScreenCTM; });

const q = (sel: string) => host.querySelector(sel);
const shadow = () => (q("[data-testid=e]") as HTMLElement).shadowRoot!;
const press = async (key: string, mods: Partial<KeyboardEventInit> = {}) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...mods })); }); };
const pointer = async (type: string, x: number, y: number) => {
  const node = q("[data-testid=e]") as HTMLElement;
  await act(async () => { node.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x * SCALE, clientY: y * SCALE, pointerId: 1 })); });
};
const pivot = () => shadow().querySelector("[data-transform-pivot]");
const ring = () => shadow().querySelector("[data-pivot-ring]");

describe("transform mode in the editor", () => {
  it("E turns it on for the selected object: the button is pressed, the anchor point shows at the box centre", async () => {
    await press("a", { ctrlKey: true });
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("false");
    await press("e");
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("true");
    expect(pivot()?.getAttribute("display")).toBeNull();
    expect(ring()?.getAttribute("cx")).toBe("30");
    expect(ring()?.getAttribute("cy")).toBe("30");
  });

  it("the anchor point is dragged; Esc ends the mode and the selection stays", async () => {
    await press("a", { ctrlKey: true });
    await press("t", { ctrlKey: true });
    await pointer("pointerdown", 30, 30);
    await pointer("pointermove", 40, 22);
    await pointer("pointerup", 40, 22);
    expect(ring()?.getAttribute("cx")).toBe("40");
    expect(ring()?.getAttribute("cy")).toBe("22");
    await press("Escape");
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("false");
    expect(pivot()?.getAttribute("display") ?? "none").toBe("none");
    expect(shadow().querySelector("[data-scale-box]")).not.toBeNull(); // still selected: the box stays
  });

  it("E with nothing selected says so; turning the mode on and off says so too", async () => {
    await press("Escape"); // deselect the only shape
    await press("e");
    expect(q("[data-testid=e-shapes-note]")?.textContent).toMatch(/Nothing to transform/);
    await press("a", { ctrlKey: true });
    await press("e");
    expect(q("[data-testid=e-shapes-note]")?.textContent).toMatch(/anchor point/);
    await press("e");
    expect(q("[data-testid=e-shapes-note]")?.textContent).toMatch(/ended/);
  });

  it("Ctrl+E turns it on and keeps the browser from taking the key", async () => {
    await press("a", { ctrlKey: true });
    const ev = new KeyboardEvent("keydown", { key: "e", ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => { window.dispatchEvent(ev); });
    expect(ev.defaultPrevented).toBe(true);
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("true");
    expect(pivot()).not.toBeNull();
  });

  it("works on a non-Latin keyboard layout: Ctrl+A and E by their physical keys (Russian: ф, у)", async () => {
    await press("Escape");
    await press("ф", { code: "KeyA", ctrlKey: true });
    await press("у", { code: "KeyE" });
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("true");
    await press("я", { code: "KeyZ", ctrlKey: true }); // Ctrl+Z: undo the select-all
    expect(shadow().querySelector("[data-scale-box]")).toBeNull();
  });

  it("the anchor point stands out on any artwork: a white disc behind the blue ring", async () => {
    await press("a", { ctrlKey: true });
    await press("e");
    expect(ring()?.getAttribute("style") ?? "").toMatch(/fill:\s*#fff/);
  });

  it("the ⤧ button turns it on and off; with nothing selected it is disabled", async () => {
    await press("Escape"); // the file's only shape starts selected: Esc deselects it
    expect((q("[data-testid=e-transform]") as HTMLButtonElement).disabled).toBe(true);
    await press("a", { ctrlKey: true });
    await act(async () => { (q("[data-testid=e-transform]") as HTMLButtonElement).click(); });
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => { (q("[data-testid=e-transform]") as HTMLButtonElement).click(); });
    expect(q("[data-testid=e-transform]")?.getAttribute("aria-pressed")).toBe("false");
  });
});
