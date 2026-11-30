// pathedit_autosave.test.tsx — "Save changes after edit" in edit mode
// (2026-11-30): a checkbox after the Layers button. On: every finished change
// of the artwork is written to the SVG file at once (an interrupted app loses
// nothing), the session goes on — its undo history stays — and the whole
// session is ONE undo step in the app's history once the image is left.
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cutTails, findTails } from "../src/lib/tailcut";
import { EDIT_SETTINGS_KEY, forgetEditSettings, getEditSettings, setEditSettings } from "../src/svg/editsettings";
import SvgPathEditor, { type EditNav } from "../src/svg/pathedit/SvgPathEditor";
import { useAutosaveSession, type AutosaveSession } from "../src/svg/pathedit/useEditAutosave";
import { forgetCutSettings } from "../src/svg/tailcut/cutsettings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods });
const SRC = '<svg viewBox="0 0 100 100"><path d="M0 50L100 50"/><path d="M40 10L40 55"/></svg>';
const CUT = cutTails(SRC, findTails(SRC, 10)) as string;

let host: HTMLDivElement;
let ui: Root;
beforeEach(() => {
  localStorage.clear(); forgetEditSettings(); forgetCutSettings();
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); });
const q = (sel: string) => host.querySelector<HTMLElement>(sel);
const press = (k: string, mods: Partial<KeyboardEventInit> = { ctrlKey: true }) => act(async () => { window.dispatchEvent(key(k, mods)); });
const click = (sel: string) => act(async () => { q(sel)?.click(); });
const settle = () => act(async () => { await Promise.resolve(); });

describe("the setting", () => {
  it("is off by default and kept on this device", () => {
    expect(getEditSettings().autosave).toBe(false);
    setEditSettings({ autosave: true });
    expect(JSON.parse(localStorage.getItem(EDIT_SETTINGS_KEY) ?? "{}").autosave).toBe(true);
    forgetEditSettings();
    expect(getEditSettings().autosave).toBe(true);
    expect(getEditSettings().layers).toBe(true);
  });
});

describe("the checkbox and the saving in the edit surface", () => {
  let onAutoSave: ReturnType<typeof vi.fn<(markup: string) => Promise<boolean>>>;
  let onGo: ReturnType<typeof vi.fn<EditNav["onGo"]>>;
  beforeEach(() => { onAutoSave = vi.fn<(markup: string) => Promise<boolean>>(async () => true); onGo = vi.fn<EditNav["onGo"]>(); });
  const mount = (withSave = true) => act(async () => {
    const nav: EditNav = { canPrev: true, canNext: true, position: "1 / 2 · icon", onGo };
    ui.render(<SvgPathEditor source={SRC} box={{ width: 240, height: 240 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()}
      nav={nav} {...(withSave ? { onAutoSave } : {})} />);
  });
  /** One real edit: the tail cutter's highlight and apply. */
  const cut = async () => { await press("j"); await press("l"); await settle(); };
  const note = () => q("[data-testid=e-autosave-note]")?.textContent ?? "";

  it("sits right after the Layers button, off; a click turns it on", async () => {
    await mount();
    const box = q("[data-testid=e-autosave]") as HTMLInputElement;
    expect(box.type).toBe("checkbox");
    expect(box.checked).toBe(false);
    expect(q("[data-testid=e-layers-toggle]")?.nextElementSibling?.contains(box)).toBe(true);
    expect(box.closest("label")?.textContent).toContain("Save changes after edit");
    await click("[data-testid=e-autosave]");
    expect(getEditSettings().autosave).toBe(true);
    expect((q("[data-testid=e-autosave]") as HTMLInputElement).checked).toBe(true);
  });

  it("is not offered where the editor cannot save by itself", async () => {
    await mount(false);
    expect(q("[data-testid=e-autosave]")).toBeNull();
  });

  it("off: an edit writes nothing", async () => {
    await mount();
    await cut();
    expect(onAutoSave).not.toHaveBeenCalled();
    expect(q("[data-testid=e-cancel]")?.textContent).toBe("Cancel");
  });

  it("on: nothing is written while nothing changed; an edit is written at once, in full, and says so", async () => {
    setEditSettings({ autosave: true });
    await mount();
    await settle();
    expect(onAutoSave).not.toHaveBeenCalled();
    await cut();
    expect(onAutoSave).toHaveBeenCalledTimes(1);
    expect(onAutoSave).toHaveBeenLastCalledWith(CUT);
    expect(note()).toMatch(/saved/i);
  });

  it("on: an undo is a change too — the file gets the artwork as it is now; the session's history stays", async () => {
    setEditSettings({ autosave: true });
    await mount();
    await cut();
    await press("z"); await settle();
    expect(onAutoSave).toHaveBeenLastCalledWith(SRC);
    await press("z", { ctrlKey: true, shiftKey: true }); await settle();
    expect(onAutoSave).toHaveBeenLastCalledWith(CUT);
    expect(onAutoSave).toHaveBeenCalledTimes(3);
  });

  it("on: turning it on with unsaved changes writes them", async () => {
    await mount();
    await cut();
    await click("[data-testid=e-autosave]"); await settle();
    expect(onAutoSave).toHaveBeenLastCalledWith(CUT);
  });

  it("on: a failed write is said, and the next change tries again", async () => {
    setEditSettings({ autosave: true });
    onAutoSave.mockResolvedValueOnce(false);
    await mount();
    await cut();
    expect(note()).toMatch(/not saved/i);
    await press("z"); await settle();
    expect(onAutoSave).toHaveBeenLastCalledWith(SRC);
    expect(note()).toMatch(/^saved/i);
  });

  it("on: going to the next image never asks — the changes go with it; Cancel is Close", async () => {
    setEditSettings({ autosave: true });
    await mount();
    await cut();
    await click("[data-testid=e-next]");
    expect(q("[data-testid=e-leave]")).toBeNull();
    expect(onGo).toHaveBeenLastCalledWith(1, CUT);
    expect(q("[data-testid=e-cancel]")?.textContent).toBe("Close");
  });
});

describe("one image's autosave session (the editor's host)", () => {
  let writes: string[];
  let records: [string, string][];
  let api: AutosaveSession;
  let gate: Promise<void> | null;
  const io = {
    write: async (m: string) => { if (gate) await gate; writes.push(m); return !m.includes("FAIL"); },
    record: (before: string, after: string) => { records.push([before, after]); },
  };
  function Host({ svg }: { svg: string | null }) {
    const s = useAutosaveSession(svg, io);
    useEffect(() => { api = s; });
    return <i data-testid="src">{s.source ?? "none"}</i>;
  }
  beforeEach(() => { writes = []; records = []; gate = null; });
  const show = (svg: string | null) => act(async () => { ui.render(<Host svg={svg} />); });
  const leave = () => act(async () => { ui.render(<b />); await Promise.resolve(); });
  const src = () => q("[data-testid=src]")?.textContent;

  it("untouched: the editor works on the file's text, Finish is the caller's own save, leaving records nothing", async () => {
    await show(null); expect(src()).toBe("none");
    await show("A"); expect(src()).toBe("A");
    await show("A2"); expect(src()).toBe("A2");
    expect(api.save("B")).toBeNull();
    expect(await api.discard()).toBe(true);
    await leave();
    expect(writes).toEqual([]);
    expect(records).toEqual([]);
  });

  it("autosave writes; the editor keeps working on the text it opened; leaving records ONE step for the session", async () => {
    await show("A");
    expect(await api.autosave("B")).toBe(true);
    await show("B"); // the file was read again after the write
    expect(src()).toBe("A"); // …the session is not restarted
    expect(await api.autosave("B")).toBe(true); // nothing new: no write
    expect(await api.autosave("C")).toBe(true);
    expect(await api.save("D")).toBe(true); // Finish: written here, no step of its own
    expect(writes).toEqual(["B", "C", "D"]);
    expect(records).toEqual([]);
    await leave();
    expect(records).toEqual([["A", "D"]]);
  });

  it("Discard puts the opened text back, and then there is nothing to record", async () => {
    await show("A");
    await api.autosave("B");
    expect(await api.discard()).toBe(true);
    expect(writes).toEqual(["B", "A"]);
    await leave();
    expect(records).toEqual([]);
  });

  it("writes never overtake each other, and a failed one keeps the last good text as the saved one", async () => {
    await show("A");
    let open = () => {};
    gate = new Promise<void>((r) => { open = r; });
    const first = api.autosave("B");
    const second = api.autosave("C FAIL");
    const third = api.save("D") as Promise<boolean>;
    gate = null; open();
    expect(await Promise.all([first, second, third])).toEqual([true, false, true]);
    expect(writes).toEqual(["B", "C FAIL", "D"]);
    await leave();
    expect(records).toEqual([["A", "D"]]);
  });
});
