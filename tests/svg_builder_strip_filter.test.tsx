// @vitest-environment happy-dom
// svg_builder_strip_filter.test.tsx — the stage's preview strip follows the
// Final artboards filters (2026-12-15, user: "filter artboards in the previews
// of the template as well — with 'Not exported' picked, hide them in the
// preview too; add a checkbox to activate / deactivate near the next-template
// buttons"). With the "Filter previews" checkbox on (the default) the strip
// and the ↑ ↓ keys keep only the artboards that pass the filters — the open
// artboard always stays; with it off they show every artboard as before.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_ARTBOARD_FILTER } from "../src/lib/svgBuilder/artboardfilter";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { stripArtboards } from "../src/svgBuilder/artboardview";
import { BUILDER_PREFS_KEY, DEFAULT_BUILDER_PREFS, parseBuilderPrefs } from "../src/svgBuilder/prefsstore";
import { steppedArtboard } from "../src/svgBuilder/stagenav";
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
const EXPORTED = "2026-12-02T00:00:00.000Z";
function board(id: string, exported: boolean): FinalArtboard {
  return { ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}`, exportedAt: exported ? EXPORTED : null };
}
const BOARDS = [board("art-1", true), board("art-2", false), board("art-3", true), board("art-4", false)];

describe("the strip's artboards — the pure part", () => {
  const sel = { checked: [], active: null, anchor: null };
  const base = {
    templates: [tpl], artboards: BOARDS, templateSel: sel, editingTemplateId: tpl.id as string | null, editingArtboardId: null as string | null,
    artboardFilter: { ...DEFAULT_ARTBOARD_FILTER, exported: "no" as const }, prefs: { ...DEFAULT_BUILDER_PREFS, stripFiltered: true },
  };
  const ids = (m: Parameters<typeof stripArtboards>[0]) => stripArtboards(m).map((a) => a.id);

  it("is on by default, and a stored false is kept", () => {
    expect(DEFAULT_BUILDER_PREFS.stripFiltered).toBe(true);
    expect(parseBuilderPrefs({}).stripFiltered).toBe(true);
    expect(parseBuilderPrefs({ stripFiltered: false }).stripFiltered).toBe(false);
  });

  it("keeps only the artboards that pass the filters; every one with no filter or with the option off", () => {
    expect(ids(base)).toEqual(["art-2", "art-4"]);
    expect(ids({ ...base, artboardFilter: DEFAULT_ARTBOARD_FILTER })).toEqual(["art-1", "art-2", "art-3", "art-4"]);
    expect(ids({ ...base, prefs: { ...base.prefs, stripFiltered: false } })).toEqual(["art-1", "art-2", "art-3", "art-4"]);
  });

  it("the open artboard always stays, in its place", () => {
    expect(ids({ ...base, editingTemplateId: null, editingArtboardId: "art-3" })).toEqual(["art-2", "art-3", "art-4"]);
  });

  it("↑ ↓ walk the same artboards", () => {
    expect(steppedArtboard(base, 1)).toBe("art-2");
    expect(steppedArtboard({ ...base, editingTemplateId: null, editingArtboardId: "art-2" }, 1)).toBe("art-4");
    expect(steppedArtboard({ ...base, editingTemplateId: null, editingArtboardId: "art-3" }, -1)).toBe("art-2");
    expect(steppedArtboard({ ...base, editingTemplateId: null, editingArtboardId: "art-2", prefs: { ...base.prefs, stripFiltered: false } }, 1)).toBe("art-3");
  });
});

describe("the strip in the builder", () => {
  let host: HTMLDivElement;
  let ui: Root;
  const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const text = (id: string) => q(id)?.textContent ?? "";
  const strip = () => [...host.querySelectorAll('[data-testid^="builder-strip-art-"]')].map((el) => (el as HTMLElement).dataset.testid!.replace("builder-strip-", ""));
  const click = async (id: string) => {
    await waitUntil(() => q(id) !== null, `element ${id}`);
    await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await settle(0);
  };

  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
    localStorage.clear();
    clearUploadNamesInMemory();
    resetAppStore();
    saveTemplates([tpl]);
    saveArtboards(BOARDS);
    host = document.createElement("div");
    document.body.appendChild(host);
    ui = createRoot(host);
    act(() => { ui.render(<Workbench />); });
    await click("tab-svg-builder");
    await click(`builder-template-check-${tpl.id}`);
    await click(`builder-template-${tpl.id}`); // the stage edits the template: its strip is shown
    await waitUntil(() => q("builder-artboard-strip") !== null, "the strip is shown");
  });

  afterEach(() => {
    act(() => ui.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("the checkbox sits beside ◀ ▶, is on, and the strip follows the Exported filter", async () => {
    const box = q("builder-strip-filtered") as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(q("builder-editing-next-template")!.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip()).toEqual(["art-1", "art-2", "art-3", "art-4"]);
    await pickOnly(host, "builder-artboard-filter-exported", "no");
    expect(strip()).toEqual(["art-2", "art-4"]);
    expect(text("builder-strip-filtered-count")).toBe("2 of 4");
  });

  it("unchecking shows every artboard again, and the choice is remembered", async () => {
    await pickOnly(host, "builder-artboard-filter-exported", "no");
    await click("builder-strip-filtered");
    expect((q("builder-strip-filtered") as HTMLInputElement).checked).toBe(false);
    expect(strip()).toEqual(["art-1", "art-2", "art-3", "art-4"]);
    expect(q("builder-strip-filtered-count")).toBeNull();
    expect(JSON.parse(localStorage.getItem(BUILDER_PREFS_KEY) ?? "null")).toMatchObject({ stripFiltered: false });
    await click("builder-strip-filtered");
    expect(strip()).toEqual(["art-2", "art-4"]);
  });

  it("a filter that hides every artboard leaves the checkbox and says 0 of 4", async () => {
    await pickOnly(host, "builder-artboard-filter-icons", "none");
    expect(strip()).toEqual([]);
    expect(text("builder-strip-filtered-count")).toBe("0 of 4");
    expect(q("builder-strip-filtered")).not.toBeNull();
  });
});
