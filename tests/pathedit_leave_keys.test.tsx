// pathedit_leave_keys.test.tsx — leaving the edit mode by key (2026-11-30).
// Esc — once there is nothing left for it to end or deselect — leaves the edit
// mode, asking Save / Discard / Stay when the artwork was edited. Enter saves
// and leaves; with nothing edited there is nothing to save, and it still leaves
// (before, Enter did nothing then).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cutTails, findTails } from "../src/lib/tailcut";
import { forgetEditSettings, setEditSettings } from "../src/svg/editsettings";
import { EDIT_HOTKEYS } from "../src/svg/pathedit/hotkeys";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";
import { forgetCutSettings } from "../src/svg/tailcut/cutsettings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods });
const SRC = '<svg viewBox="0 0 100 100"><path d="M0 50L100 50"/><path d="M40 10L40 55"/></svg>';
const CUT = cutTails(SRC, findTails(SRC, 10)) as string;

let host: HTMLDivElement;
let ui: Root;
let onFinish: ReturnType<typeof vi.fn<(markup: string) => void>>;
let onCancel: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  localStorage.clear(); forgetEditSettings(); forgetCutSettings();
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  onFinish = vi.fn<(markup: string) => void>(); onCancel = vi.fn<() => void>();
});
afterEach(() => { act(() => ui.unmount()); host.remove(); });
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = (k: string, mods: Partial<KeyboardEventInit> = {}) => act(async () => { window.dispatchEvent(key(k, mods)); });
const mount = (more: { onAutoSave?: (m: string) => Promise<boolean> } = {}) => act(async () => {
  ui.render(<SvgPathEditor source={SRC} box={{ width: 240, height: 240 }} testid="e" label="icon" onFinish={onFinish} onCancel={onCancel} {...more} />);
});
/** One real edit: the tail cutter's highlight and apply. */
const edit = async () => { await press("j", { ctrlKey: true }); await press("l", { ctrlKey: true }); };

describe("Enter", () => {
  it("with nothing edited there is nothing to save — it leaves the edit mode", async () => {
    await mount();
    await press("Enter");
    expect(onFinish).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("with edits it saves and leaves (the host closes after the write)", async () => {
    await mount();
    await edit();
    await press("Enter");
    expect(onFinish).toHaveBeenCalledWith(CUT);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe("Esc", () => {
  it("with nothing edited and nothing selected it leaves at once", async () => {
    await mount();
    await press("Escape");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(q("e-leave")).toBeNull();
  });

  it("first ends what is going on: selected points, then selected shapes — only then it leaves", async () => {
    await mount();
    await press("a", { ctrlKey: true });
    await press("Escape"); // the points
    await press("Escape"); // the shapes
    expect(onCancel).not.toHaveBeenCalled();
    await press("Escape");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("with edits it asks; Esc again stays, and nothing is saved or dropped", async () => {
    await mount();
    await edit();
    await press("Escape");
    expect(q("e-leave")?.textContent).toContain("unsaved changes");
    expect(q("e-leave-save")?.textContent).toMatch(/save and leave/i);
    expect(q("e-leave-discard")?.textContent).toMatch(/discard and leave/i);
    expect(onCancel).not.toHaveBeenCalled();
    await press("Escape");
    expect(q("e-leave")).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("…Save (or Enter) in the question saves and leaves", async () => {
    await mount();
    await edit();
    await press("Escape");
    await press("Enter");
    expect(onFinish).toHaveBeenCalledWith(CUT);
    expect(q("e-leave")).toBeNull();
  });

  it("…Discard in the question leaves without saving", async () => {
    await mount();
    await edit();
    await press("Escape");
    await act(async () => { q("e-leave-discard")?.click(); });
    expect(onFinish).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("with Save changes after edit on there is nothing to ask: it leaves with the changes", async () => {
    setEditSettings({ autosave: true });
    await mount({ onAutoSave: async () => true });
    await edit();
    await press("Escape");
    expect(q("e-leave")).toBeNull();
    expect(onFinish).toHaveBeenCalledWith(CUT);
  });
});

describe("the legend", () => {
  it("says what Esc and Enter do", () => {
    const text = (k: string) => EDIT_HOTKEYS.find((h) => h.keys === k)?.text ?? "";
    expect(text("Esc")).toMatch(/leave/i);
    expect(text("Enter")).toMatch(/save and leave/i);
  });
});
