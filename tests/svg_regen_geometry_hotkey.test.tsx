// svg_regen_geometry_hotkey.test.tsx — Ctrl+Shift+G in the Generate SVG list
// (2026-12-13, user: "add the mark on this shortcut — mark to regenerate
// geometry and next icon"). It marks the ACTIVE row "Regenerate SVG —
// geometry" through the same `decide` as the △ button, so the list moves to the
// next pending row by itself (reviewact.advanceSvgReview). Plain G still
// generates; a row with no SVG, an open dialog and a text field stay silent.
// In the SVG edit mode the chord stays Ungroup (the editor owns the keyboard).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSvgHotkeys, type SvgHotActions } from "../src/svg/SvgHotkeys";
import { toRow } from "../src/svg/rowmodel";
import type { SvgRow } from "../src/svg/types";
import { pairMetaFor, svgSource, svgVersion } from "./helpers/svgpair";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function rowWith(id: string, withSvg: boolean): SvgRow {
  const source = svgSource(id, { dir: "a", name: `${id}_AI.png` });
  return toRow(source, withSvg ? pairMetaFor(source, [svgVersion(`a/${id}_AI.svg`)]) : null, false);
}

let host: HTMLDivElement;
let ui: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
afterEach(() => { act(() => ui.unmount()); host.remove(); });

interface Spies { decide: SvgHotActions["decide"]; generate: SvgHotActions["generate"] }

function Keys({ rows, active, spies, dialogOpen = false }: { rows: SvgRow[]; active: string | null; spies: Spies; dialogOpen?: boolean }) {
  const noop = () => undefined;
  useSvgHotkeys({ visible: rows, activeId: active, dialogOpen, setActive: noop, toggleCheck: noop, showCode: noop, dismissDialog: noop, ...spies }, true);
  return <input data-testid="field" />;
}

function press(init: KeyboardEventInit, target: EventTarget = window): KeyboardEvent {
  const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => { target.dispatchEvent(e); });
  return e;
}
const CHORD = { key: "G", ctrlKey: true, shiftKey: true };
const spies = (): Spies => ({ decide: vi.fn(), generate: vi.fn() });

describe("Ctrl+Shift+G in the Generate SVG list", () => {
  it("marks the active row Regenerate SVG — geometry, and the browser's own use of the chord is stopped", async () => {
    const s = spies();
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true), rowWith("r2", true)]} active="r1" spies={s} />); });
    const e = press(CHORD);
    expect(s.decide).toHaveBeenCalledTimes(1);
    expect(s.decide).toHaveBeenCalledWith(["r1"], "regen-geometry");
    expect(s.generate).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
  });

  it("works with ⌘ and with a lower-case key (Caps Lock)", async () => {
    const s = spies();
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true)]} active="r1" spies={s} />); });
    press({ key: "g", metaKey: true, shiftKey: true });
    expect(s.decide).toHaveBeenCalledWith(["r1"], "regen-geometry");
  });

  it("plain G still generates; Ctrl+G and Ctrl+Shift+Alt+G do nothing", async () => {
    const s = spies();
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true)]} active="r1" spies={s} />); });
    press({ key: "g" });
    expect(s.generate).toHaveBeenCalledWith(["r1"]);
    press({ key: "g", ctrlKey: true });
    press({ ...CHORD, altKey: true });
    expect(s.decide).not.toHaveBeenCalled();
    expect(s.generate).toHaveBeenCalledTimes(1);
  });

  it("stays silent for a row with no SVG, with no active row, behind a dialog and in a text field", async () => {
    const s = spies();
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", false)]} active="r1" spies={s} />); });
    expect(press(CHORD).defaultPrevented).toBe(false);
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true)]} active={null} spies={s} />); });
    press(CHORD);
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true)]} active="r1" spies={s} dialogOpen />); });
    press(CHORD);
    await act(async () => { ui.render(<Keys rows={[rowWith("r1", true)]} active="r1" spies={s} />); });
    press(CHORD, host.querySelector("[data-testid=field]") as HTMLElement);
    expect(s.decide).not.toHaveBeenCalled();
  });
});
