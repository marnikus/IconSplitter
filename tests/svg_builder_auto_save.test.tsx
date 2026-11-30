// @vitest-environment happy-dom
// svg_builder_auto_save.test.tsx — "Auto-save" (2026-11-30): a remembered
// checkbox on the stage. When it is ticked, edits to the open artboard or the
// edited template are saved by themselves after a short pause, and leaving them
// never asks Save / Discard — they are saved first. Unticked, the question stays.
// Also: Save in the leave question keeps the save when the next step is
// ＋ Artboard (it used to be overwritten by the list as it was before the save).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { serializePairMeta } from "../src/lib/pairmeta";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { settle, waitUntil } from "./helpers/quiet";
import { setIndexRuntime } from "../src/svgBuilder/indexer/runtime";
import { BUILDER_ARTBOARDS_KEY } from "../src/svgBuilder/artboardstore";
import { BUILDER_TEMPLATES_KEY } from "../src/svgBuilder/templatestore";
import { parseBuilderPrefs } from "../src/svgBuilder/prefsstore";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const NAMES = ["home", "gear", "bell", "user", "mail", "lock", "star", "apple", "bread", "cake", "donut", "egg"];

function library(): FakeDir {
  const root = new FakeDir("icons");
  const dir = new FakeDir("set");
  root.children.set("set", dir);
  for (const stem of NAMES) {
    const meta = serializePairMeta(pairFile("set", `${stem}_AI.png`, { versions: [svgVersion(`set/${stem}_AI.svg`, { version: 1, review: "approved" })] }));
    dir.children.set(`${stem}_AI.png`, new FakeFile(`${stem}_AI.png`, 20, 3100, "ai"));
    dir.children.set(`${stem}_AI.svg`, new FakeFile(`${stem}_AI.svg`, SVG.length, 3400, SVG));
    dir.children.set(`${stem}_AI.svg.json`, new FakeFile(`${stem}_AI.svg.json`, meta.length, 3500, meta));
  }
  return root;
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  const el = q(id);
  if (el === null) throw new Error(`missing ${id}`);
  await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
async function typeIn(id: string, value: string): Promise<void> {
  const input = q(id) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); input.blur(); });
  await settle(0);
}
const savedArtboards = () => JSON.parse(localStorage.getItem(BUILDER_ARTBOARDS_KEY) ?? "[]") as Array<{ id: string; title: string }>;
const savedTemplates = () => JSON.parse(localStorage.getItem(BUILDER_TEMPLATES_KEY) ?? "[]") as Array<{ id: string; config: { grid: { rows: number } } }>;
const pause = () => act(async () => { await new Promise((r) => setTimeout(r, 900)); });

async function openLibrary(): Promise<void> {
  await click("tab-svg-builder");
  await click("builder-open-folder");
  await waitUntil(() => text("builder-library-count") === "12", "library scanned");
  await waitUntil(() => q("builder-artboard") !== null, "sheet composed");
}

/** A template and an artboard of it, the artboard open on the stage. */
async function withArtboard(): Promise<{ tpl: string; art: string }> {
  await openLibrary();
  await click("builder-template-save");
  const tpl = savedTemplates()[0].id;
  await click(`builder-template-add-artboard-${tpl}`);
  return { tpl, art: savedArtboards()[0].id };
}

async function tickAutoSave(): Promise<void> {
  const box = q("builder-auto-save") as HTMLInputElement;
  await act(async () => { box.click(); });
  await settle(0);
  expect(box.checked).toBe(true);
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  resetAppStore();
  const dir = library();
  (window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }).showDirectoryPicker = async () => dir;
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
});

afterEach(() => {
  setIndexRuntime(null);
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("Auto-save ticked", () => {
  it("an artboard edit is saved by itself after a pause — no Save button left", async () => {
    const { art } = await withArtboard();
    await tickAutoSave();
    await typeIn("builder-title", "Saved by itself");
    await pause();
    expect(savedArtboards().find((a) => a.id === art)?.title).toBe("Saved by itself");
    expect(q("builder-stage-artboard-save")).toBeNull();
  });

  it("one edit is saved once — no saving again and again while nothing changes", async () => {
    const { art } = await withArtboard();
    await tickAutoSave();
    const stamp = () => (JSON.parse(localStorage.getItem(BUILDER_ARTBOARDS_KEY) ?? "[]") as Array<{ id: string; title: string; updated: string }>).find((a) => a.id === art);
    await typeIn("builder-title", "Once");
    await pause();
    const first = stamp();
    expect(first?.title).toBe("Once");
    await pause();
    await pause();
    expect(stamp()?.updated).toBe(first?.updated); // every save stamps a new time
  });

  it("leaving an edited artboard at once never asks — the edit is kept", async () => {
    const { tpl, art } = await withArtboard();
    await tickAutoSave();
    await typeIn("builder-title", "Kept on leaving");
    await click(`builder-template-open-${tpl}`);
    await settle(0);
    expect(q("builder-leave-dialog")).toBeNull();
    expect(savedArtboards().find((a) => a.id === art)?.title).toBe("Kept on leaving");
    expect(q("builder-editing")?.dataset.kind).toBe("template");
  });

  it("an edited template is saved on leaving for ＋ Artboard, without a question", async () => {
    const { tpl } = await withArtboard();
    await tickAutoSave();
    await click("builder-edit-main-template");
    const rows = savedTemplates()[0].config.grid.rows;
    await click("builder-rows-dec");
    await click(`builder-template-add-artboard-${tpl}`);
    await settle(0);
    expect(q("builder-leave-dialog")).toBeNull();
    expect(savedTemplates()[0].config.grid.rows).toBe(rows - 1);
    expect(savedArtboards()).toHaveLength(2);
    expect(q("builder-editing")?.dataset.kind).toBe("artboard");
  });

  it("is remembered; off by default", () => {
    expect(parseBuilderPrefs({}).autoSave).toBe(false);
    expect(parseBuilderPrefs({ autoSave: true }).autoSave).toBe(true);
    expect(parseBuilderPrefs({ autoSave: "yes" }).autoSave).toBe(false);
  });
});

describe("Auto-save off", () => {
  it("still asks; Save then ＋ Artboard keeps the saved edit", async () => {
    const { tpl, art } = await withArtboard();
    await typeIn("builder-title", "Saved in the question");
    await click(`builder-template-add-artboard-${tpl}`);
    expect(q("builder-leave-dialog")).not.toBeNull();
    await click("builder-leave-save");
    await settle(0);
    expect(savedArtboards()).toHaveLength(2);
    expect(savedArtboards().find((a) => a.id === art)?.title).toBe("Saved in the question");
  });
});
