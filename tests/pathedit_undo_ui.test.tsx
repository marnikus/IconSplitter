// pathedit_undo_ui.test.tsx — Ctrl+Z on the ARTBOARD (2026-12-04, user: an
// anchor's handles changed the curve, then undo did not change it back). The
// mounted editor: a point is clicked, its curve handle dragged, and Ctrl+Z on
// the window puts the drawn path back exactly — also after 60 earlier steps of
// selecting, which used to make Ctrl+Z walk back through selections first.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = '<svg viewBox="0 0 100 100"><path fill="none" stroke="#000" d="M10 50C10 20 90 20 90 50"/></svg>';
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

const art = () => host.querySelector("[data-testid=e]") as HTMLElement;
const drawn = () => art().shadowRoot?.querySelector("[data-edit-path='0']")?.getAttribute("d");
/** Each pointer event in its own act, as a browser delivers them (a render between). */
const pointer = async (type: string, x: number, y: number) => {
  await act(async () => { art().dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x * SCALE, clientY: y * SCALE, pointerId: 1 })); });
};
const press = async (key: string, mods: Partial<KeyboardEventInit> = {}) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...mods })); }); };

describe("Ctrl+Z on the artboard", () => {
  for (const earlier of [0, 60]) {
    it(`a curve-handle drag is taken back on the drawn path (${earlier} earlier selection steps)`, async () => {
      for (let k = 0; k < earlier; k++) await press(k % 2 === 0 ? "Escape" : "a", { ctrlKey: k % 2 === 1 });
      await pointer("pointerdown", 10, 50); await pointer("pointerup", 10, 50); // the start point: its handle shows
      const before = drawn();
      await pointer("pointerdown", 10, 20);
      await pointer("pointermove", 25, 10);
      await pointer("pointermove", 30, 5);
      await pointer("pointerup", 30, 5);
      expect(drawn()).not.toBe(before);
      await press("z", { ctrlKey: true });
      expect(drawn()).toBe(before);
      await press("z", { ctrlKey: true, shiftKey: true });
      expect(drawn()).not.toBe(before);
    });
  }
});
