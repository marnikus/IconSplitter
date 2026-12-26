// @vitest-environment happy-dom
// svg_builder_icon_edit.test.ts — editing an icon from the artboard (2026-11-15):
// Finish writes the icon's SVG in the builder's folder as one undo step
// (history type builderSvgEdit); undo / redo write the other side back.
import { afterEach, describe, expect, it, vi } from "vitest";
import { serializePairMeta } from "../src/lib/pairmeta";
import { autoSaveTiming, followRows, followWritten, resetAutoSave } from "../src/library/autosave";
import { setLibraryMode } from "../src/state/librarymode";
import { writeSvgMarkup } from "../src/svg/svgedit";
import { applyBuilderSvgEdit, bindBuilderSvgEdit, saveIconEdit } from "../src/svgBuilder/iconedit";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { waitUntil } from "./helpers/quiet";
import { svgVersion } from "./helpers/svgpair";

const BEFORE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18"/></svg>';
const AFTER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h10"/></svg>';

function folder(): FakeDir {
  const root = new FakeDir("icons");
  const food = new FakeDir("food");
  food.children.set("apple_AI.svg", new FakeFile("apple_AI.svg", BEFORE.length, 1, BEFORE));
  root.children.set("food", food);
  return root;
}
const ICON = pairFile("food", "apple_AI.png", { versions: [svgVersion("food/apple_AI.svg", { version: 1, review: "approved" })] });
/** The same folder with the icon's picture and its pair file: approved. */
function library(): FakeDir {
  const root = folder(), food = root.children.get("food") as FakeDir, meta = serializePairMeta(ICON);
  food.children.set("apple_AI.png", new FakeFile("apple_AI.png", 20, 3100, "ai"));
  food.children.set("apple_AI.svg.json", new FakeFile("apple_AI.svg.json", meta.length, 3500, meta));
  return root;
}
const fileText = (root: FakeDir) => ((root.children.get("food") as FakeDir).children.get("apple_AI.svg") as FakeFile).text;

let unbind: (() => void) | null = null;
afterEach(() => { unbind?.(); unbind = null; });

describe("icon edit from the artboard", () => {
  it("Finish writes the SVG and records one undo step; undo and redo write the sides back", async () => {
    const root = folder();
    const written: string[] = [];
    unbind = bindBuilderSvgEdit({ root: () => root, written: (_path, markup) => { written.push(markup); } });
    const pushed: Array<{ type: string; before: unknown; after: unknown }> = [];
    const ok = await saveIconEdit({ id: "a", svgPath: "food/apple_AI.svg", label: "apple", before: BEFORE, after: AFTER, push: (e) => { pushed.push(e); } });
    expect(ok).toBe(true);
    expect(fileText(root)).toBe(AFTER);
    expect(written).toEqual([AFTER]); // the artboard redraws with the new text
    expect(pushed).toHaveLength(1);
    expect(pushed[0].type).toBe("builderSvgEdit");
    expect(await applyBuilderSvgEdit(pushed[0].before)).toBe(true);
    expect(fileText(root)).toBe(BEFORE);
    expect(await applyBuilderSvgEdit(pushed[0].after)).toBe(true);
    expect(fileText(root)).toBe(AFTER);
  });

  it("an unchanged Finish writes nothing; without a folder it refuses", async () => {
    const root = folder();
    unbind = bindBuilderSvgEdit({ root: () => root, written: () => undefined });
    const pushed: unknown[] = [];
    expect(await saveIconEdit({ id: "a", svgPath: "food/apple_AI.svg", label: "apple", before: BEFORE, after: BEFORE, push: (e) => { pushed.push(e); } })).toBe(false);
    expect(pushed).toHaveLength(0);
    unbind(); unbind = null;
    expect(await applyBuilderSvgEdit({ svgPath: "food/apple_AI.svg", markup: AFTER })).toBe(false);
  });
});

describe("an icon edited on the artboard, on 🗄 Database", () => {
  it("is saved to the database again by itself — only what was edited, and nothing on 📁 Folders", async () => {
    const root = library(), sent: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/library/icons/put")) sent.push(...(JSON.parse(String(init?.body)) as { icons: unknown[] }).icons);
      return new Response(JSON.stringify({ ok: true, saved: 1 }), { status: 200 });
    }));
    autoSaveTiming.quietMs = 20;
    const icon = { id: ICON.id, metaPath: "food/apple_AI.svg.json", svgPath: "food/apple_AI.svg" };
    setLibraryMode("folder");
    followWritten(root, icon);
    await new Promise((r) => setTimeout(r, 80));
    expect(sent).toEqual([]);
    setLibraryMode("database");
    await writeSvgMarkup(root, icon.svgPath, AFTER);
    followWritten(root, icon);
    await waitUntil(() => sent.length > 0, "the edited icon is saved");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ id: ICON.id, svg: AFTER });
    // Generate SVG's list, hidden, never saw this icon in the database: it does not take the save away
    followWritten(root, icon);
    followRows(root, [{ id: ICON.id, path: icon.svgPath, metaPath: icon.metaPath, approved: true }], 1);
    await waitUntil(() => sent.length === 2, "the second edit is saved");
    vi.unstubAllGlobals(); setLibraryMode("folder"); resetAutoSave();
  });
});
