// @vitest-environment happy-dom
// svg_builder_selection_controls.test.tsx — the builder's lists have the selection buttons of every other list tab (2026-12-27,
// user: "selecting controls missing for a list of item — it should have exact same features as other tabs"): Select all
// visible, ⇄ Invert, 🎲 Select random, Deselect all, on what the filters show, each one undo step; and one component
// (ui/SelectionControls) draws them in every tab.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { pickOnly } from "./helpers/multiselect";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const config = parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } });
const TEMPLATES = ["tpl-1", "tpl-2", "tpl-3"].map((id) => newTemplate(config, [], "2026-12-01T00:00:00.000Z", id));
const board = (id: string, over: Partial<FinalArtboard> = {}): FinalArtboard =>
  ({ ...newArtboard(TEMPLATES[0], [], { now: "2026-12-01T00:00:00.000Z", id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}`, ...over });
const EXPORTED = { exportedAt: "2026-12-02T00:00:00.000Z" };

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const checkedOf = (prefix: string) => [...host.querySelectorAll<HTMLInputElement>(`[data-testid^="${prefix}"]`)].filter((el) => el.checked).map((el) => el.dataset.testid!.replace(prefix, ""));
const boards = () => checkedOf("builder-artboard-check-");
const templates = () => checkedOf("builder-template-check-");
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const undone = async (id: "undo" | "redo", want: () => boolean) => { await click(`hist-${id}`); await waitUntil(want, `${id} arrived`); };

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  clearUploadNamesInMemory();
  resetAppStore();
  saveTemplates(TEMPLATES);
  saveArtboards([board("art-1", EXPORTED), board("art-2", EXPORTED), board("art-3"), board("art-4")]);
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click("builder-template-check-tpl-1");
  await waitUntil(() => q("builder-artboard-list") !== null, "the artboards are listed");
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("SVG builder: the selection buttons of the Final artboards", () => {
  it("Select all visible, Invert and Deselect all act like in every other list", async () => {
    expect([text("builder-artboards-selected-count"), text("builder-artboards-scope")]).toEqual(["0 selected", "across 4 artboards"]);
    await click("builder-artboard-check-art-2");
    await click("builder-artboards-invert-selection");
    expect(boards()).toEqual(["art-1", "art-3", "art-4"]);
    await click("builder-artboards-select-visible");
    expect(boards()).toEqual(["art-1", "art-2", "art-3", "art-4"]);
    expect(text("builder-artboards-selected-count")).toBe("4 selected");
    await click("builder-artboards-deselect");
    expect(boards()).toEqual([]);
  });

  it("only what the filters show is checked or flipped; Deselect all clears the hidden checks too", async () => {
    await click("builder-artboard-check-art-3"); // hidden in a moment
    await pickOnly(host, "builder-artboard-filter-exported", "yes");
    expect([text("builder-artboards-selected-count"), text("builder-artboards-scope")]).toEqual(["0 selected", "across 2 artboards"]);
    await click("builder-artboards-invert-selection");
    expect(text("builder-artboards-selected-count")).toBe("2 selected");
    await click("builder-artboard-clear-filters");
    expect(boards()).toEqual(["art-1", "art-2", "art-3"]);
    await pickOnly(host, "builder-artboard-filter-exported", "yes");
    await click("builder-artboards-deselect");
    await click("builder-artboard-clear-filters");
    expect(boards()).toEqual([]);
  });

  it("Select random draws from all shown rows, or from the checked ones when some are", async () => {
    expect(text("builder-artboards-random-scope")).toBe("from all 4");
    await click("builder-artboards-select-random");
    expect(boards()).toHaveLength(2);
    expect(text("builder-toast")).toBe("Selected 2 random items");
    await click("builder-artboards-deselect");
    for (const id of ["art-1", "art-2", "art-4"]) await click(`builder-artboard-check-${id}`);
    expect(text("builder-artboards-random-scope")).toBe("from 3 selected");
    await click("builder-artboards-select-random");
    expect(boards()).toHaveLength(2);
    expect(boards()).not.toContain("art-3");
  });

  it("every changed check is one undo step, and an undo opens no other sheet on the stage", async () => {
    await click("builder-artboard-check-art-1");
    await click("builder-artboards-select-visible");
    await click("builder-artboards-select-visible"); // changes nothing: no step
    await click("builder-artboards-deselect");
    const open = () => host.querySelector(".bld-artboard-row.is-open")?.getAttribute("data-testid") ?? null, before = open();
    await undone("undo", () => boards().length === 4);
    await undone("undo", () => boards().length === 1);
    expect([boards(), open()]).toEqual([["art-1"], before]);
    await undone("redo", () => boards().length === 4);
  });
});

describe("SVG builder: the selection buttons of the Saved templates", () => {
  it("the same buttons, and the artboards follow the checked templates", async () => {
    expect([text("builder-templates-selected-count"), text("builder-templates-scope")]).toEqual(["1 selected", "across 3 templates"]);
    await click("builder-templates-invert-selection");
    expect(templates()).toEqual(["tpl-2", "tpl-3"]);
    expect(q("builder-artboard-group-tpl-1")).toBeNull();
    await click("builder-templates-select-visible");
    expect(templates()).toHaveLength(3);
    await click("builder-templates-select-random");
    expect(templates()).toHaveLength(2);
    await click("builder-templates-deselect");
    expect(templates()).toEqual([]);
    await undone("undo", () => templates().length === 2);
  });
});
