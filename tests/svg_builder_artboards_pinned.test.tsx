// @vitest-environment happy-dom
// svg_builder_artboards_pinned.test.tsx — the Final artboards filters and list
// head stay at the top while the list scrolls (2026-12-15, user: "when I
// scroll this should be pinned to the top"). Both sit in one sticky bar,
// `builder-artboards-top`, placed right under the builder's own pinned header:
// its height is measured into `--bld-header-h` on the panel (pinnedoffset.ts).
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const tpl = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-a");

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  resetAppStore();
  saveTemplates([tpl]);
  saveArtboards([newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id: "art-1", placedIds: ["a"] })]);
  // the builder's pinned header is 57 px tall here (happy-dom lays nothing out)
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.testid === "builder-header" ? 57 : 0;
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Final artboards: the pinned top bar", () => {
  it("holds the filters and the list head, not the rows", async () => {
    await click("tab-svg-builder");
    await click(`builder-template-check-${tpl.id}`);
    await waitUntil(() => q("builder-artboard-list") !== null, "the artboards are listed");
    const top = q("builder-artboards-top")!;
    expect(top.classList.contains("bld-artboards-top")).toBe(true);
    expect(top.contains(q("builder-artboard-filters"))).toBe(true);
    expect(top.contains(q("builder-artboards-check-all"))).toBe(true);
    expect(top.contains(q("builder-artboard-zoom"))).toBe(true);
    expect(top.contains(q("builder-artboard-list"))).toBe(false);
  });

  it("the header's height is handed to the panel, so the bar stops right under it", async () => {
    await click("tab-svg-builder");
    await waitUntil(() => q("builder-panel")!.style.getPropertyValue("--bld-header-h") !== "", "the header was measured");
    expect(q("builder-panel")!.style.getPropertyValue("--bld-header-h")).toBe("57px");
  });

  it("the bar is sticky under that height, opaque, and below the header's layer", () => {
    const css = readFileSync("src/svgBuilder/svgBuilder.css", "utf8");
    const rule = /\.bld-artboards-top\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/top:\s*var\(--bld-header-h, 0px\)/);
    expect(rule).toMatch(/background:\s*var\(--v2-surface\)/);
    expect(Number(/z-index:\s*(\d+)/.exec(rule)?.[1])).toBeLessThan(20);
  });
});
