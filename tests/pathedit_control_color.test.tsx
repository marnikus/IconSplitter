// pathedit_control_color.test.tsx — the colour of the edit mode's controls
// (2026-11-30): anchors, handles, the selection box with its knobs, the
// box-select frame and the skew frame are drawn in ONE colour the user picks —
// in the edit mode's top bar or in "Edit settings" — remembered on this device.
// Blue by default. The red marks (snap, cut hints) keep their own colour.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EditSettingsButton from "../src/svg/EditSettingsButton";
import { CONTROL_COLOR_DEFAULT, EDIT_SETTINGS_KEY, forgetEditSettings, getEditSettings, setEditSettings } from "../src/svg/editsettings";
import { STYLE_ANCHOR, STYLE_ANCHOR_SEL } from "../src/svg/pathedit/overlaymarks";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = '<svg viewBox="0 0 24 24"><path d="M2 2L12 2L12 12"/></svg>';
let host: HTMLDivElement;
let ui: Root;
beforeEach(() => { localStorage.clear(); forgetEditSettings(); host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
afterEach(() => { act(() => ui.unmount()); host.remove(); });
const q = <T extends HTMLElement>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
/** Sets a controlled input the way a user's pick does. */
const pick = (el: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("the setting", () => {
  it("is blue by default, validated, and kept on this device", () => {
    expect(CONTROL_COLOR_DEFAULT).toBe("#1a8cff");
    expect(getEditSettings().controlColor).toBe("#1a8cff");
    setEditSettings({ controlColor: "#FF00AA" });
    expect(getEditSettings().controlColor).toBe("#ff00aa");
    setEditSettings({ controlColor: "nope" });
    expect(getEditSettings().controlColor).toBe("#ff00aa"); // a bad value changes nothing
    expect(JSON.parse(localStorage.getItem(EDIT_SETTINGS_KEY) ?? "{}").controlColor).toBe("#ff00aa");
    forgetEditSettings();
    expect(getEditSettings().controlColor).toBe("#ff00aa");
    localStorage.setItem(EDIT_SETTINGS_KEY, JSON.stringify({ controlColor: 7 }));
    forgetEditSettings();
    expect(getEditSettings().controlColor).toBe("#1a8cff");
  });
});

describe("the controls are drawn in that colour", () => {
  it("every control style takes the colour from one variable, blue when it is not set", () => {
    expect(STYLE_ANCHOR).toContain("stroke:var(--ov-c, #1a8cff)");
    expect(STYLE_ANCHOR_SEL).toContain("fill:var(--ov-c, #1a8cff)");
  });

  it("the artboard carries the chosen colour, and follows a change at once", async () => {
    setEditSettings({ controlColor: "#00aa55" });
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 240, height: 240 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
    const board = () => q("e")?.style.getPropertyValue("--ov-c");
    expect(board()).toBe("#00aa55");
    await act(async () => { setEditSettings({ controlColor: "#ff8800" }); });
    expect(board()).toBe("#ff8800");
  });
});

describe("where it is picked", () => {
  it("in the edit mode's top bar: a colour field, and a reset to blue once it differs", async () => {
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 240, height: 240 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
    const field = q<HTMLInputElement>("e-control-color") as HTMLInputElement;
    expect(field.type).toBe("color");
    expect(field.value).toBe("#1a8cff");
    expect(q("e-toolbar")?.contains(field)).toBe(true);
    expect(q("e-control-color-reset")).toBeNull();
    await pick(field, "#ff00aa");
    expect(getEditSettings().controlColor).toBe("#ff00aa");
    expect(q("e")?.style.getPropertyValue("--ov-c")).toBe("#ff00aa");
    await act(async () => { q("e-control-color-reset")?.click(); });
    expect(getEditSettings().controlColor).toBe("#1a8cff");
    expect(q("e-control-color-reset")).toBeNull();
  });

  it("in Edit settings too", async () => {
    await act(async () => { ui.render(<EditSettingsButton />); });
    await act(async () => { q("svg-edit-settings")?.click(); });
    const field = q<HTMLInputElement>("svg-edit-control-color") as HTMLInputElement;
    expect(field.value).toBe("#1a8cff");
    await pick(field, "#123456");
    expect(getEditSettings().controlColor).toBe("#123456");
  });
});
