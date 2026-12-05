// svg_download_ui.test.tsx — Generate SVG "Download" in the pinned bulk bar
// (2026-12-05, user): a popup where the user ticks what to save (SVG, AI source
// image), picks the folder (its full path is shown) and saves the checked rows'
// shown versions there, through a progress bar that stays with its summary.
// first: this helper installs the in-memory folder store before any app module binds the real one
import { click, installSvgPanelHooks, makeRoot, mount, q, settle, stubClipboard, text, type PickerWindow } from "./helpers/svgpanel";
import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { resetDownloadChoice } from "../src/svg/download/downloadrows";

installSvgPanelHooks();
beforeEach(resetDownloadChoice);

const doc = () => document;
const byId = (id: string) => doc().querySelector(`[data-testid=${id}]`) as HTMLElement | null;

async function openWithAll(): Promise<void> {
  await mount(await makeRoot());
  await click(q("[data-testid=svg-check-all]") as HTMLElement);
  await click(q("[data-testid=svg-download]") as HTMLElement);
}

async function pickFolder(dest: FakeDir, copied: string): Promise<void> {
  stubClipboard(copied);
  (window as unknown as PickerWindow).showDirectoryPicker = () => Promise.resolve(dest);
  await click(byId("svg-download-folder") as HTMLElement);
  await settle();
}

const names = (dir: FakeDir) => [...dir.children.keys()].sort();

describe("Download in the Generate SVG bulk bar", () => {
  it("is off with nothing selected and counts the selected rows", async () => {
    await mount(await makeRoot());
    expect((q("[data-testid=svg-download]") as HTMLButtonElement).disabled).toBe(true);
    await click(q("[data-testid=svg-check-all]") as HTMLElement);
    expect(text("[data-testid=svg-download]")).toMatch(/Download \(2\)/);
  });

  it("the popup: both types ticked, no folder yet — Download waits for a folder", async () => {
    await openWithAll();
    expect(byId("svg-download-dialog")).not.toBeNull();
    expect((byId("svg-download-kind-svg") as HTMLInputElement).checked).toBe(true);
    expect((byId("svg-download-kind-ai") as HTMLInputElement).checked).toBe(true);
    expect(byId("svg-download-path")?.textContent).toMatch(/No folder chosen/);
    expect((byId("svg-download-go") as HTMLButtonElement).disabled).toBe(true);
  });

  it("the picked folder's full path is shown after the folder button", async () => {
    await openWithAll();
    await pickFolder(new FakeDir("exports"), "D:\\work\\exports");
    expect(byId("svg-download-path")?.textContent).toContain("D:\\work\\exports");
    expect((byId("svg-download-go") as HTMLButtonElement).disabled).toBe(false);
  });

  it("saves the shown SVG and the AI image of every selected row; a name in the folder is kept, the copy numbered", async () => {
    const dest = new FakeDir("exports");
    dest.children.set("fog_AI.svg", new FakeFile("fog_AI.svg", 3, 1, "old"));
    await openWithAll();
    await pickFolder(dest, "D:\\work\\exports");
    await click(byId("svg-download-go") as HTMLElement);
    await settle();
    expect(byId("svg-download-dialog")).toBeNull();
    expect(names(dest)).toEqual(["court_AI.png", "fog_AI (2).svg", "fog_AI.png", "fog_AI.svg"]);
    expect((dest.children.get("fog_AI.svg") as FakeFile).text).toBe("old");
    expect((dest.children.get("fog_AI (2).svg") as FakeFile).text).toMatch(/^<svg/);
    expect(byId("svg-download-progress-title")?.textContent).toMatch(/complete/i);
    expect(byId("svg-download-progress-file")?.textContent).toMatch(/3 files saved to D:\\work\\exports · 1 row has no SVG yet/);
  });

  it("SVG only: the AI images stay behind", async () => {
    const dest = new FakeDir("exports");
    await openWithAll();
    await click(byId("svg-download-kind-ai") as HTMLElement);
    await pickFolder(dest, "D:\\work\\exports");
    await click(byId("svg-download-go") as HTMLElement);
    await settle();
    expect(names(dest)).toEqual(["fog_AI.svg"]);
  });

  it("no type ticked: Download is off and says why", async () => {
    await openWithAll();
    await pickFolder(new FakeDir("exports"), "D:\\work\\exports");
    await click(byId("svg-download-kind-svg") as HTMLElement);
    await click(byId("svg-download-kind-ai") as HTMLElement);
    expect((byId("svg-download-go") as HTMLButtonElement).disabled).toBe(true);
    expect(byId("svg-download-summary")?.textContent).toMatch(/Tick SVG or AI source image/);
  });

  it("no path captured: the folder's name and how to give the path; a pasted path then shows", async () => {
    await openWithAll();
    await pickFolder(new FakeDir("exports"), "");
    expect(byId("svg-download-path")?.textContent).toMatch(/“exports” — full path not found yet: copy the folder's path in Explorer and press Ctrl\+V here/);
    const paste = new Event("paste", { bubbles: true });
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => "D:\\work\\exports" } });
    await act(async () => { document.body.dispatchEvent(paste); });
    await settle();
    expect(byId("svg-download-path")?.textContent).toBe("D:\\work\\exports");
  });

  it("warns when the folder is inside the opened folder (the next scan would find the copies)", async () => {
    const root = await makeRoot();
    await mount(root);
    await click(q("[data-testid=svg-check-all]") as HTMLElement);
    await click(q("[data-testid=svg-download]") as HTMLElement);
    expect(byId("svg-download-inside")).toBeNull();
    await pickFolder(root.children.get("architecture") as FakeDir, "");
    expect(byId("svg-download-inside")?.textContent).toMatch(/inside the opened folder/);
  });

  it("one download at a time: the button waits while one runs", async () => {
    const root = await makeRoot();
    const arch = root.children.get("architecture") as FakeDir;
    let release = () => undefined as void;
    const gate = new Promise<void>((r) => { release = r; });
    class Slow extends FakeFile { async getFile(): Promise<File> { await gate; return super.getFile(); } }
    await mount(root);
    await click(q("[data-testid=svg-check-all]") as HTMLElement);
    await click(q("[data-testid=svg-download]") as HTMLElement);
    const dest = new FakeDir("exports");
    await pickFolder(dest, "D:\\work\\exports");
    arch.children.set("fog_AI.svg", new Slow("fog_AI.svg", 6, 3200, "<svg/>")); // slow from here on: the scan already read it
    await click(byId("svg-download-go") as HTMLElement);
    await settle();
    const button = q("[data-testid=svg-download]") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toMatch(/A download is running/);
    await act(async () => { release(); });
    await settle();
    expect(button.disabled).toBe(false);
    expect([...dest.children.keys()].sort()).toEqual(["court_AI.png", "fog_AI.png", "fog_AI.svg"]);
  });

  it("while the popup is open the tab's own keys stay quiet; Esc closes it", async () => {
    await openWithAll();
    const seen: string[] = [];
    const spy = (e: KeyboardEvent) => { seen.push(e.key); };
    window.addEventListener("keydown", spy);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
    window.removeEventListener("keydown", spy);
    expect(seen).toEqual([]);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(byId("svg-download-dialog")).toBeNull();
  });
});
