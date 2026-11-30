// @vitest-environment happy-dom
// combined_root_folders.test.tsx — the FOLDERS dropdown (2026-12-01, user: "a
// drop list with checkboxes so the user can quickly add, remove or uncheck some
// folders in the list"). A combined root keeps every folder the user added, each
// checked or not: an unchecked folder stays in the list but is not scanned; ✕
// takes it out of the list. The last checked folder cannot be unchecked. The
// list — checks included — is what is remembered.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { combineRoots, foldersOf, membersOf, packRoot, unpackRoot, withFolderChecked, withoutFolder } from "../src/lib/combinedroot";
import { readTextAt } from "../src/lib/fs";
import { OpenFolderButton } from "../src/ui/FolderBar";
import { pickRootWithPath } from "../src/ui/pickroot";
import { FakeDir, FakeFile } from "./helpers/fakefs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dir = (name: string, file: string) => { const d = new FakeDir(name); d.children.set(file, new FakeFile(file, 1, 1, name)); return d; };

describe("checked and unchecked folders", () => {
  it("an unchecked folder stays in the list but is not read", async () => {
    const a = dir("A", "a.svg"), b = dir("B", "b.svg");
    const both = await combineRoots(a, b);
    const onlyA = withFolderChecked(both, 1, false);
    expect(foldersOf(onlyA).map((f) => [f.handle.name, f.on])).toEqual([["A", true], ["B", false]]);
    expect(membersOf(onlyA)).toEqual([a]);
    expect(await readTextAt(onlyA, "b.svg").catch(() => null)).toBeNull();
    expect(onlyA.name).toBe("A");
    const again = withFolderChecked(onlyA, 1, true);
    expect(await readTextAt(again, "b.svg")).toBe("B");
  });

  it("the last checked folder stays checked; ✕ takes a folder out — one left alone is a plain folder again", async () => {
    const a = dir("A", "a.svg"), b = dir("B", "b.svg");
    const onlyA = withFolderChecked(await combineRoots(a, b), 1, false);
    expect(withFolderChecked(onlyA, 0, false)).toBe(onlyA);
    expect(withoutFolder(onlyA, 1)).toBe(a);
    const onlyB = withoutFolder(await combineRoots(a, b), 0);
    expect(onlyB).toBe(b);
    expect(membersOf(withoutFolder(onlyA, 0))).toEqual([b]); // removing the only checked one checks what is left
  });

  it("adding a folder that is in the list unchecked checks it again", async () => {
    const a = dir("A", "a.svg"), b = dir("B", "b.svg");
    const onlyA = withFolderChecked(await combineRoots(a, b), 1, false);
    expect(membersOf(await combineRoots(onlyA, b))).toEqual([a, b]);
  });

  it("the checks are remembered", async () => {
    const a = dir("A", "a.svg"), b = dir("B", "b.svg");
    const back = unpackRoot(packRoot(withFolderChecked(await combineRoots(a, b), 0, false)))!;
    expect(foldersOf(back).map((f) => f.on)).toEqual([false, true]);
    expect(membersOf(back)).toEqual([b]);
  });
});

describe("the dropdown beside Open folder", () => {
  let box: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { box = document.createElement("div"); document.body.append(box); ui = createRoot(box); });
  afterEach(() => { act(() => ui.unmount()); box.remove(); });
  const q = (id: string) => box.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  it("lists the folders; unchecking one re-opens the tab's folder as the new root — no dialog", async () => {
    const a = dir("A", "a.svg"), b = dir("B", "b.svg");
    const both = await combineRoots(a, b);
    const taken: unknown[] = [];
    // what every tab's Open folder does: the shared pick (which hands back the queued root instead of opening the dialog)
    const open = () => { void pickRootWithPath((h) => { taken.push(h); }); };
    act(() => { ui.render(<OpenFolderButton testid="t-open" onClick={open} root={both} />); });
    expect(q("t-open-folders")?.textContent).toContain("2");
    expect(q("t-open-folder-0")).not.toBeNull();
    await act(async () => { (q("t-open-folder-check-1") as HTMLInputElement).click(); await Promise.resolve(); await Promise.resolve(); });
    expect(taken).toHaveLength(1);
    expect(membersOf(taken[0] as FakeDir)).toEqual([a]);
    await act(async () => { q("t-open-folder-remove-0")!.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(taken[1]).toBe(b);
  });

  it("a single folder has no dropdown", () => {
    act(() => { ui.render(<OpenFolderButton testid="t-open" onClick={() => undefined} root={dir("A", "a.svg")} />); });
    expect(q("t-open-folders")).toBeNull();
    expect(q("t-open-add")).not.toBeNull();
  });
});
