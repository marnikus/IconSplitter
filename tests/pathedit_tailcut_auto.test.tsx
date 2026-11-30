// pathedit_tailcut_auto.test.tsx — the cut preview in edit mode (2026-11-30):
// (1) a "Cutter algo" checkbox runs the preview by itself on every image opened
// in edit mode — the tails are highlighted, nothing is cut until the user
// confirms (Ctrl+L / Apply); (2) Ctrl+J shows the preview and the next Ctrl+J
// turns it off again.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cutTails, findTails } from "../src/lib/tailcut";
import { EDIT_HOTKEYS } from "../src/svg/pathedit/hotkeys";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";
import { CUT_SETTINGS_KEY, forgetCutSettings, getCutSettings, parseCutSettings, setCutSettings } from "../src/svg/tailcut/cutsettings";
import { setTailMarksHidden } from "../src/svg/tailcut/tailreview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods });
const SRC = '<svg viewBox="0 0 100 100"><path d="M0 50L100 50"/><path d="M40 10L40 55"/></svg>';
const TWO = '<svg viewBox="0 0 100 100"><path d="M0 50L100 50"/><path d="M40 10L40 55"/><path d="M70 90L70 45"/></svg>';
const CLEAN = '<svg viewBox="0 0 100 100"><path d="M0 50L100 50"/><path d="M40 10L40 40"/></svg>';
const CUT = cutTails(SRC, findTails(SRC, 10)) as string;

describe("the setting", () => {
  beforeEach(() => { localStorage.clear(); forgetCutSettings(); });

  it("is off by default, validated on read and kept on this device", () => {
    expect(getCutSettings().editPreview).toBe(false);
    expect(parseCutSettings({ editPreview: "yes" }).editPreview).toBe(false);
    setCutSettings({ editPreview: true });
    expect(JSON.parse(localStorage.getItem(CUT_SETTINGS_KEY) ?? "{}").editPreview).toBe(true);
    forgetCutSettings();
    expect(getCutSettings().editPreview).toBe(true);
  });

  it("the legend says Ctrl+J turns the preview on and off", () => {
    expect(EDIT_HOTKEYS.find((h) => h.keys === "Ctrl+J")?.text).toMatch(/again/i);
  });
});

describe("the cut preview in the edit surface", () => {
  const SCALE = 10;
  const ctm = () => ({ a: SCALE, b: 0, c: 0, d: SCALE, e: 0, f: 0, inverse: () => ({ a: 1 / SCALE, b: 0, c: 0, d: 1 / SCALE, e: 0, f: 0 }) });
  const protos = () => ["Element", "SVGElement", "SVGGraphicsElement", "SVGGeometryElement", "SVGPathElement", "SVGSVGElement"]
    .map((n) => (globalThis as unknown as Record<string, { prototype: object } | undefined>)[n]?.prototype).filter((p): p is object => p !== undefined);
  let host: HTMLDivElement;
  let ui: Root;
  let onFinish: ReturnType<typeof vi.fn<(markup: string) => void>>;
  beforeEach(() => {
    localStorage.clear();
    forgetCutSettings();
    setTailMarksHidden(false);
    for (const p of protos()) Object.defineProperty(p, "getScreenCTM", { configurable: true, writable: true, value: ctm });
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
    onFinish = vi.fn<(markup: string) => void>();
  });
  afterEach(() => { act(() => ui.unmount()); host.remove(); for (const p of protos()) delete (p as { getScreenCTM?: unknown }).getScreenCTM; });
  const q = (sel: string) => host.querySelector<HTMLElement>(sel);
  const marks = () => q("[data-testid=e]")?.shadowRoot?.querySelectorAll("[data-tail-mark] rect").length ?? 0;
  const note = () => q("[data-testid=e-cut-note]")?.textContent ?? "";
  const apply = () => q("[data-testid=e-cut-apply]") as HTMLButtonElement;
  const unsaved = () => !q("[data-testid=e-finish]")?.hasAttribute("disabled");
  const press = (k: string, mods: Partial<KeyboardEventInit> = { ctrlKey: true }) => act(async () => { window.dispatchEvent(key(k, mods)); });
  const click = (sel: string) => act(async () => { q(sel)?.click(); });
  const mount = async (source = SRC) => {
    await act(async () => {
      ui.render(<SvgPathEditor source={source} box={{ width: 240, height: 240 }} testid="e" label="icon" onFinish={onFinish} onCancel={vi.fn()} />);
    });
    await act(async () => {}); // the preview that runs by itself is drawn one effect later
  };

  it("the Cutter algo popup has the checkbox, and it sets the setting", async () => {
    await mount();
    await click("[data-testid=e-cut-settings]");
    const box = q("[data-testid=svg-cut-edit-preview]") as HTMLInputElement;
    expect(box.checked).toBe(false);
    await click("[data-testid=svg-cut-edit-preview]");
    expect(getCutSettings().editPreview).toBe(true);
    expect((q("[data-testid=svg-cut-edit-preview]") as HTMLInputElement).checked).toBe(true);
  });

  it("off: an opened image shows no preview by itself", async () => {
    await mount();
    expect(marks()).toBe(0);
    expect(note()).toBe("");
  });

  it("on: the preview runs as the image opens — highlighted, nothing cut, waiting for the user", async () => {
    setCutSettings({ editPreview: true });
    await mount();
    expect(marks()).toBe(1);
    expect(note()).toContain("1 tail");
    expect(apply().disabled).toBe(false);
    expect(unsaved()).toBe(false);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("on: the user confirms with Ctrl+L, and Finish writes the cut", async () => {
    setCutSettings({ editPreview: true });
    await mount();
    await press("l");
    expect(marks()).toBe(0);
    await click("[data-testid=e-finish]");
    expect(onFinish).toHaveBeenCalledWith(CUT);
  });

  it("on: it runs again on the next image, and says so when that one has no tails", async () => {
    setCutSettings({ editPreview: true });
    await mount();
    await mount(TWO);
    expect(marks()).toBe(2);
    expect(note()).toContain("2 tails");
    await mount(CLEAN);
    expect(marks()).toBe(0);
    expect(note()).toContain("No tails");
  });

  it("on: it only previews, even with Cut automatically on", async () => {
    setCutSettings({ editPreview: true, auto: true });
    await mount();
    expect(marks()).toBe(1);
    expect(unsaved()).toBe(false);
  });

  it("Ctrl+J shows the preview, Ctrl+J again turns it off, a third shows it again", async () => {
    await mount();
    await press("j");
    expect(marks()).toBe(1);
    await press("j");
    expect(marks()).toBe(0);
    expect(apply().disabled).toBe(true);
    expect(note()).toMatch(/preview off/i);
    expect(unsaved()).toBe(false);
    await press("l"); // nothing is highlighted any more: nothing is cut
    expect(unsaved()).toBe(false);
    await press("j");
    expect(marks()).toBe(1);
  });

  it("the preview that ran by itself is turned off by one Ctrl+J: the user declines the cut", async () => {
    setCutSettings({ editPreview: true });
    await mount();
    await press("j");
    expect(marks()).toBe(0);
    expect(apply().disabled).toBe(true);
    expect(unsaved()).toBe(false);
  });
});
