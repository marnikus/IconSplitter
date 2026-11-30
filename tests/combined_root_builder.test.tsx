// @vitest-environment happy-dom
// combined_root_builder.test.tsx — ＋ Add folder end to end in the SVG builder
// (2026-11-30): a second folder joins the open one, the library lists the icons
// of both as one group, the row names both folders, no icon-map.json is written
// outside a _split_output folder, and Open folder starts over with one.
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
import { membersOf } from "../src/lib/combinedroot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async () => null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';

function library(name: string, folder: string, stems: string[]): FakeDir {
  const root = new FakeDir(name);
  const dir = new FakeDir(folder);
  root.children.set(folder, dir);
  for (const stem of stems) {
    const meta = serializePairMeta(pairFile(folder, `${stem}_AI.png`, { versions: [svgVersion(`${folder}/${stem}_AI.svg`, { version: 1, review: "approved" })] }));
    dir.children.set(`${stem}_AI.png`, new FakeFile(`${stem}_AI.png`, 20, 3100, "ai"));
    dir.children.set(`${stem}_AI.svg`, new FakeFile(`${stem}_AI.svg`, SVG.length, 3400, SVG));
    dir.children.set(`${stem}_AI.svg.json`, new FakeFile(`${stem}_AI.svg.json`, meta.length, 3500, meta));
  }
  return root;
}

let host: HTMLDivElement;
let ui: Root;
let picks: FakeDir[];
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  const el = q(id);
  if (el === null) throw new Error(`missing ${id}`);
  await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  stored.clear();
  resetAppStore();
  picks = [];
  (window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }).showDirectoryPicker = async () => picks.shift()!;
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

describe("＋ Add folder in the SVG builder", () => {
  it("two folders become one library; Open folder starts over", async () => {
    const a = library("Picked", "food", ["apple", "bread", "cake"]);
    const b = library("Other", "tools", ["gear", "bell"]);
    const c = library("Solo", "one", ["star"]);
    picks = [a, b, c];
    await click("tab-svg-builder");
    expect(q("builder-open-folder-add")).toBeNull(); // nothing to add to yet
    await click("builder-open-folder");
    await waitUntil(() => text("builder-library-count") === "3", "first folder scanned");

    await click("builder-open-folder-add");
    await waitUntil(() => text("builder-library-count") === "5", "both folders in one list");
    expect(text("builder-folder-path")).toContain("2 folders combined");
    expect(text("builder-folder-path")).toContain("Picked");
    expect(text("builder-folder-path")).toContain("Other");
    const kept = (stored.get("__svgBuilder__") as { source: FakeDir }).source;
    expect(membersOf(kept)).toEqual([a, b]); // remembered as both

    // neither is (or holds) a _split_output folder: no icon-map.json is written into them (2026-11-30)
    await settle(50);
    expect(a.children.has("icon-map.json") || b.children.has("icon-map.json")).toBe(false);

    await click("builder-open-folder");
    await waitUntil(() => text("builder-library-count") === "1", "one folder again");
    expect(text("builder-folder-path")).not.toContain("combined");
  });
});
