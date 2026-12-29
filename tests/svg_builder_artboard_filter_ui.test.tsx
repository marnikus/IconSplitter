// @vitest-environment happy-dom
// svg_builder_artboard_filter_ui.test.tsx — the filter bar above the Final
// artboards head (2026-12-08, user: "add filters to the SVG builder, same as SVG
// to upload… above the head"): it narrows the rows, the header checkbox and the
// bulk buttons act on what is shown, × Clear filters brings everything back, and
// the picks survive a reload.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import type { SheetMetadata } from "../src/lib/svgBuilder/types";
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

const tpl = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } }), [], "2026-12-01T00:00:00.000Z", "tpl-plain");
const accepted: SheetMetadata = { title: "Cybersecurity controls", description: "", tags: ["security"], state: "accepted", validation: null, fingerprint: null };
function board(id: string, over: Partial<FinalArtboard>): FinalArtboard {
  return { ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}`, ...over };
}
const BOARDS = [
  board("art-1", { title: "BREAKFAST", exportedAt: "2026-12-02T00:00:00.000Z", metadata: accepted }),
  board("art-2", { title: "CYBERSECURITY CONTROLS", exportedAt: "2026-12-02T00:00:00.000Z" }),
  board("art-3", { title: "CONTRACTS", placedIds: ["a", "~empty:0", "~empty:1", "~empty:2"] }),
];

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

describe("SVG builder: the Final artboards filters", () => {
  it("the bar sits above the list head and says how many artboards the selected templates have", async () => {
    await mount();
    const bar = q("builder-artboard-filters")!;
    const head = q("builder-artboards-check-all")!;
    expect(bar.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
    expect(text("builder-artboard-filter-count")).toBe("3 artboards");
    expect((q("builder-artboard-clear-filters") as HTMLButtonElement).disabled).toBe(true);
  });

  it("each filter narrows the rows; the header checkbox and the bulk buttons act on what is shown", async () => {
    await mount();
    await pickOnly(host, "builder-artboard-filter-exported", "no");
    expect(rows()).toEqual(["art-3"]);
    expect(text("builder-artboard-filter-count")).toBe("1 of 3 shown");
    await pickOnly(host, "builder-artboard-filter-exported", "all");
    await pickOnly(host, "builder-artboard-filter-metadata", "none");
    expect(rows()).toEqual(["art-2", "art-3"]);
    await pickOnly(host, "builder-artboard-filter-icons", "gaps");
    expect(rows()).toEqual(["art-3"]);
    await click("builder-artboards-check-all");
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
    expect(text("builder-artboards-remove")).toMatch(/\(1\)/);
    // the check hidden rows keep is not the bulk scope: clearing shows all three, one of them checked
    await click("builder-artboard-clear-filters");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
  });

  it("Search finds by title, id or metadata; no match says so and offers the way back", async () => {
    await mount();
    const type = async (value: string) => {
      const el = q("builder-artboard-search") as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      await act(async () => { setter?.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
      await settle(0);
    };
    await type("cyber");
    expect(rows()).toEqual(["art-1", "art-2"]); // art-1 by its metadata title, art-2 by its banner title
    await type("art-3");
    expect(rows()).toEqual(["art-3"]);
    await type("zebra");
    expect(rows()).toEqual([]);
    expect(text("builder-artboards-hint")).toMatch(/No artboard matches the filters/);
    await click("builder-artboard-clear-filters");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
  });

  // 2026-12-27 (user): "keep this number so I can sort in filters by this"
  it("Number of icons narrows the rows, Sort puts most or fewest first; × Clear filters keeps the order, a reload both", async () => {
    await mount();
    expect([...host.querySelectorAll("[data-testid^='builder-artboard-filter-iconcount-opt-']")].map((el) => (el as HTMLElement).dataset.testid!.split("-opt-")[1])).toEqual(["all", "1", "4"]);
    const sort = async (value: string) => { await act(async () => { const el = q("builder-artboard-sort") as HTMLSelectElement; el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }); await settle(0); };
    await sort("icons-fewest");
    expect(rows()).toEqual(["art-3", "art-1", "art-2"]);
    expect(text("builder-artboard-filter-count")).toBe("3 artboards");
    await pickOnly(host, "builder-artboard-filter-iconcount", "4");
    expect(rows()).toEqual(["art-1", "art-2"]);
    expect(text("builder-artboard-filter-count")).toBe("2 of 3 shown");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.builderArtboards)!)).toMatchObject({ iconCount: "4", sort: "icons-fewest" });
    unmount();
    resetAppStore();
    await mount();
    expect(rows()).toEqual(["art-1", "art-2"]);
    await click("builder-artboard-clear-filters");
    expect(rows()).toEqual(["art-3", "art-1", "art-2"]);
  });

  // 2026-12-08 (user, on "7 invalid left as they are — open them to see why"): "add the warning to see which one
  // has problems, and apply to the others — do not block the others of course".
  it("✓ Accept metadata accepts the valid ones, marks the invalid ones on their rows, and ⚠ N invalid shows only them", async () => {
    const good: SheetMetadata = { title: "Asian noodle soup bowl icon set", description: "Healthy enjoyment of hot meals. Bowls contain noodles steam and chopsticks",
      tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "noodles", "bowl", "steam", "soup"], state: "draft", validation: null, fingerprint: null };
    const bad: SheetMetadata = { title: "x", description: "", tags: [], state: "draft", validation: null, fingerprint: null };
    saveArtboards([board("art-1", { metadata: good }), board("art-2", { metadata: bad }), board("art-3", { metadata: good })]);
    await mount();
    expect(q("builder-artboard-invalid")).toBeNull(); // nothing is known to be invalid yet
    await click("builder-artboards-check-all");
    await click("builder-accept-metadata");
    expect(text("builder-artboard-meta-art-1")).toMatch(/accepted/);
    expect(text("builder-artboard-meta-art-3")).toMatch(/accepted/);
    expect(q("builder-artboard-meta-art-2")?.dataset.state).toBe("invalid");
    expect(text("builder-artboard-meta-art-2")).toMatch(/⚠/);
    expect(text("builder-artboard-meta-why-art-2")).not.toBe(""); // the reason is on the row, no need to open it
    expect(q("builder-artboard-meta-why-art-1")).toBeNull();
    expect(text("builder-toast")).toMatch(/accepted on 2 artboard\(s\) · 1 invalid/);
    expect(text("builder-artboard-invalid")).toBe("⚠ 1 invalid");
    await click("builder-artboard-invalid");
    expect(rows()).toEqual(["art-2"]);
  });

  // 2026-12-29 (user): "add option not sort by problems first but as checkbox display - problem items only"
  it("⚠ Problems only hides the sheets without a problem; N of M; the selection follows; × Clear filters unticks it; remembered", async () => {
    const invalid = { ...accepted, state: "invalid" } as SheetMetadata;
    saveArtboards([BOARDS[0], { ...BOARDS[1], metadata: invalid }, BOARDS[2]]);
    await mount();
    await click("builder-artboards-check-all");
    expect(text("builder-artboards-selected-count")).toBe("3 selected");
    await click("builder-artboard-problems-only");
    expect((q("builder-artboard-problems-only") as HTMLInputElement).checked).toBe(true);
    expect(rows()).toEqual(["art-2"]);
    expect(text("builder-artboard-filter-count")).toBe("1 of 3 shown");
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
    expect(text("builder-artboards-remove")).toMatch(/\(1\)/);
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.builderArtboards)!)).toMatchObject({ problemsOnly: true });
    unmount();
    resetAppStore();
    await mount();
    expect(rows()).toEqual(["art-2"]);
    expect((q("builder-artboard-problems-only") as HTMLInputElement).checked).toBe(true);
    await click("builder-artboard-clear-filters");
    expect((q("builder-artboard-problems-only") as HTMLInputElement).checked).toBe(false);
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
  });

  it("⚠ Problems only with nothing wrong says so plainly", async () => {
    await mount();
    await click("builder-artboard-problems-only");
    expect(rows()).toEqual([]);
    expect(text("builder-artboards-hint")).toMatch(/No artboards with problems/);
  });

  // 2026-12-29 (user): "add get data btn feature - same as using in other tabs already" — on the Final artboards bar.
  it("⧉ Get data is off with nothing selected, and copies only the checked artboards that are shown", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await mount();
    expect((q("builder-artboards-get-data") as HTMLButtonElement).disabled).toBe(true);
    await click("builder-artboards-check-all");
    await pickOnly(host, "builder-artboard-filter-exported", "yes"); // art-3 stays checked but hidden
    expect(text("builder-artboards-selected-count")).toBe("2 selected");
    await click("builder-artboards-get-data");
    expect(q("builder-artboards-get-data-dialog")).not.toBeNull();
    for (const [field, on] of [["svg", false], ["png", false], ["status", true], ["path", false]] as const) {
      if ((q(`builder-artboards-get-data-field-${field}`) as HTMLInputElement).checked !== on) await click(`builder-artboards-get-data-field-${field}`);
    }
    const preview = (q("builder-artboards-get-data-preview") as HTMLTextAreaElement).value;
    expect(preview).toBe("Metadata accepted · Exported, No metadata · Exported");
    await click("builder-artboards-get-data-copy");
    expect(writeText).toHaveBeenCalledWith(preview);
  });

  it("the picks are remembered across a reload", async () => {
    await mount();
    await pickOnly(host, "builder-artboard-filter-exported", "yes");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.builderArtboards) ?? "null")).toMatchObject({ exported: "yes" });
    unmount();
    resetAppStore();
    await mount();
    expect(rows()).toEqual(["art-1", "art-2"]);
    expect(text("builder-artboard-filter-count")).toBe("2 of 3 shown");
  });
});
