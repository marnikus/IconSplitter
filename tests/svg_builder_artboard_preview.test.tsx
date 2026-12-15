// @vitest-environment happy-dom
// svg_builder_artboard_preview.test.tsx — the Final artboards pictures
// (2026-12-15, user: "add in the list of artboards an option to preview the
// artboards with the zoom in/out bar — reuse it from other tabs" and "display
// the full preview of an artboard as a popup quick preview on hover on the
// small thumbnail — same as in the history of uploads; reuse code").
//  - PREVIEW slider in the list head: the shared 48–800 px zoom (ui/ZoomSliderBase),
//    remembered in the builder prefs;
//  - hovering a thumbnail (in the list or in the stage strip) floats the whole
//    artboard beside it: the shared ui/HoverPreview the upload history uses.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { BUILDER_PREFS_KEY, DEFAULT_BUILDER_PREFS, parseBuilderPrefs } from "../src/svgBuilder/prefsstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { HOVER_LARGE, hoverPreviewAt } from "../src/ui/HoverPreview";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const tpl = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: 4, rows: 1 } }), [], "2026-12-01T00:00:00.000Z", "tpl-plain");
function board(id: string): FinalArtboard {
  return { ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id, placedIds: ["a", "b", "c", "d"] }), name: `Sheet ${id}` };
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const hover = async (el: Element, type: "mouseover" | "mouseout") => {
  await act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true })); });
};

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  clearUploadNamesInMemory();
  resetAppStore();
  saveTemplates([tpl]);
  saveArtboards([board("art-1"), board("art-2")]);
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click(`builder-template-check-${tpl.id}`);
  await waitUntil(() => q("builder-artboard-list") !== null, "the artboards are listed");
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("Final artboards: the PREVIEW zoom", () => {
  it("starts at today's 56 px; a stored value is clamped into the shared range", () => {
    expect(DEFAULT_BUILDER_PREFS.artboardZoom).toBe(56);
    expect(parseBuilderPrefs({}).artboardZoom).toBe(56);
    expect(parseBuilderPrefs({ artboardZoom: 5000 }).artboardZoom).toBe(800);
  });

  it("the slider in the list head sizes every picture and is remembered", async () => {
    const zoom = q("builder-artboard-zoom") as HTMLInputElement;
    expect([zoom.min, zoom.max, zoom.value]).toEqual(["48", "800", "56"]);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(zoom, "300"); zoom.dispatchEvent(new Event("input", { bubbles: true })); zoom.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(text("builder-artboard-zoom-value")).toContain("300");
    expect((q("builder-artboards") as HTMLElement).style.getPropertyValue("--art-h")).toBe("300px");
    expect(JSON.parse(localStorage.getItem(BUILDER_PREFS_KEY) ?? "{}").artboardZoom).toBe(300);
  });
});

describe("Final artboards: the quick preview on hover", () => {
  it("floats the whole artboard beside a list thumbnail while the pointer is on it", async () => {
    const thumb = q("builder-artboard-preview-art-1") as HTMLImageElement;
    expect(q("builder-artboard-hover-art-1")).toBeNull();
    await hover(thumb, "mouseover");
    const pop = q("builder-artboard-hover-art-1");
    expect(pop?.getAttribute("role")).toBe("tooltip");
    expect(pop?.classList.contains("stock-history-hover-preview")).toBe(true); // the upload history's own popup
    expect(pop?.querySelector("img")?.getAttribute("src")).toBe(thumb.getAttribute("src"));
    expect(q("builder-artboard-hover-art-2")).toBeNull();
    await hover(thumb, "mouseout");
    expect(q("builder-artboard-hover-art-1")).toBeNull();
  });

  it("works on the stage strip's thumbnails too", async () => {
    await click(`builder-template-${tpl.id}`);
    await waitUntil(() => q("builder-artboard-strip") !== null, "the strip is shown");
    const thumb = q("builder-strip-art-2")!.querySelector("img")!;
    await hover(thumb, "mouseover");
    expect(q("builder-strip-art-2")!.parentElement!.querySelector('[data-testid="builder-artboard-hover-art-2"]')).not.toBeNull();
  });

  it("stays inside the window, and a thumbnail already that big gets no popup", () => {
    const at = (rect: Partial<DOMRect>) => hoverPreviewAt({ getBoundingClientRect: () => ({ right: 0, top: 0, height: 56, ...rect }) } as Element, HOVER_LARGE);
    expect(at({ right: 200, top: 100 })).toEqual({ left: 208, top: 100 });
    expect(at({ right: window.innerWidth - 10, top: window.innerHeight - 10 })).toEqual({
      left: Math.max(8, window.innerWidth - HOVER_LARGE.width), top: Math.max(8, window.innerHeight - HOVER_LARGE.height) });
    expect(at({ height: HOVER_LARGE.height })).toBeNull();
  });
});
