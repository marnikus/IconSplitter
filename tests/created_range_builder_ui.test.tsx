// @vitest-environment happy-dom
// created_range_builder_ui.test.tsx — the "Created" From–to filter and the created sort of the SVG builder's
// Final artboards (2026-12-29, user: "add in tabs new sorting option (date creating - range to sort group of
// created icons)"). An artboard's own creation time (`created`); one without a real time is hidden while a
// range is set. The range narrows the rows, "N of M shown", the header checkbox and the bulk scope; × Clear
// filters resets it; it is remembered across a reload (iconSplitter.svgBuilder.artboardsView.v1).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";
import { setDay } from "./helpers/createdrange";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const tpl = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } }), [], "2026-12-01T00:00:00.000Z", "tpl-plain");
function board(id: string, created: string): FinalArtboard {
  return { ...newArtboard(tpl, [], { now: created, id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}` };
}
const BOARDS = [board("art-1", local(2026, 12, 1)), board("art-2", local(2026, 12, 10, 0)), board("art-3", "")];

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const rows = () => [...host.querySelectorAll('[data-testid^="builder-artboard-art-"]')].map((el) => (el as HTMLElement).dataset.testid!.replace("builder-artboard-", ""));
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const sort = async (value: string) => {
  await act(async () => { const el = q("builder-artboard-sort") as HTMLSelectElement; el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle(0);
};

async function mount(): Promise<void> {
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click(`builder-template-check-${tpl.id}`);
  await waitUntil(() => q("builder-artboard-list") !== null, "the artboards are listed");
}
function unmount(): void {
  act(() => ui.unmount());
  host.remove();
}
async function range(from: string, to: string): Promise<void> {
  if (q("builder-artboard-created-range-menu") === null) await click("builder-artboard-created-range");
  await setDay(host, "builder-artboard-created-range-from", from);
  await setDay(host, "builder-artboard-created-range-to", to);
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  clearUploadNamesInMemory();
  resetAppStore();
  saveTemplates([tpl]);
  saveArtboards(BOARDS);
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("SVG builder Final artboards: Created From–to", () => {
  it("the range hides the artboards created outside it, and those with no time; N of M shown", async () => {
    await mount();
    expect(text("builder-artboard-created-range")).toMatch(/any/);
    await range("2026-12-01", "2026-12-05");
    expect(rows()).toEqual(["art-1"]);
    expect(text("builder-artboard-filter-count")).toBe("1 of 3 shown");
    expect(text("builder-artboard-created-range")).toMatch(/1–5 Dec 2026/);
    await range("2026-12-10", "2026-12-10"); // the whole day, from its first minute
    expect(rows()).toEqual(["art-2"]);
    await range("2026-12-01", "2026-12-05"); // From after the old To moves To; the typed end wins, no swap while typing
    await setDay(host, "builder-artboard-created-range-from", "2026-12-10");
    await setDay(host, "builder-artboard-created-range-to", "2026-12-15");
    expect(text("builder-artboard-created-range")).toMatch(/10–15 Dec 2026/);
    expect(rows()).toEqual(["art-2"]);
    await click("builder-artboard-created-range-clear");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]); // "any" shows the artboard with no time too
    expect(text("builder-artboard-filter-count")).toBe("3 artboards");
  });

  it("a quick pick: Today", async () => {
    saveArtboards([...BOARDS, board("art-4", new Date().toISOString())]);
    await mount();
    await click("builder-artboard-created-range");
    await click("builder-artboard-created-range-pick-today");
    expect(rows()).toEqual(["art-4"]);
    expect(text("builder-artboard-created-range")).toMatch(/today/);
    await click("builder-artboard-created-range-pick-all");
    expect(rows()).toHaveLength(4);
  });

  it("Escape closes the popover", async () => {
    await mount();
    await click("builder-artboard-created-range");
    expect(q("builder-artboard-created-range-menu")).not.toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(q("builder-artboard-created-range-menu")).toBeNull();
  });

  it("the header checkbox acts on the shown rows; × Clear filters resets the range and the hidden check stays", async () => {
    await mount();
    await range("2026-12-01", "2026-12-05");
    await click("builder-artboards-check-all");
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
    await click("builder-artboard-clear-filters");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
    expect(text("builder-artboard-created-range")).toMatch(/any/);
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
  });

  it("the range is remembered across a reload", async () => {
    await mount();
    await range("2026-12-06", "2026-12-31");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.builderArtboards)!)).toMatchObject({ created: { from: "2026-12-06", to: "2026-12-31" } });
    unmount();
    resetAppStore();
    await mount();
    expect(rows()).toEqual(["art-2"]);
    expect(text("builder-artboard-filter-count")).toBe("1 of 3 shown");
  });

  it("Sort: newest or oldest created first; no time last both ways; × Clear filters keeps the order", async () => {
    await mount();
    await sort("created-newest");
    expect(rows()).toEqual(["art-2", "art-1", "art-3"]);
    await sort("created-oldest");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
    await range("2026-12-01", "2026-12-31");
    await click("builder-artboard-clear-filters");
    expect((q("builder-artboard-sort") as HTMLSelectElement).value).toBe("created-oldest");
  });
});
