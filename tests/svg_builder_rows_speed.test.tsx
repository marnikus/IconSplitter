// @vitest-environment happy-dom
// svg_builder_rows_speed.test.tsx — how fast a big artboard list gets its
// pictures (2026-12-16, user: "the time of loading of rows increased… reduce
// the time of loading assets to the item rows — 95 % less; tests of 3k+ assets,
// less than 3 sec").
// Measured before this date on this fixture (3 000 icons, 750 artboards of 4):
// listing them read ALL 3 000 icon files and composed all 750 pictures, and no
// picture showed before the last file was in. Now a picture is drawn — and its
// icons read — only for the first rows and the rows near the visible area
// (ui/LazyPreview, the other tabs' rule): at most 5 % of the files up front.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { discoverBuilderAssets } from "../src/svgBuilder/discovery";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { EAGER_ROWS } from "../src/ui/LazyPreview";
import { countedLibrary } from "./helpers/countfs";
import { waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

/** A controllable IntersectionObserver: nothing is "near" until the test says so. */
class FakeObserver {
  static all: FakeObserver[] = [];
  watched = new Set<Element>();
  constructor(public cb: IntersectionObserverCallback) { FakeObserver.all.push(this); }
  observe(el: Element) { this.watched.add(el); }
  unobserve(el: Element) { this.watched.delete(el); }
  disconnect() { this.watched.clear(); }
  fire() { this.cb([...this.watched].map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry), this as unknown as IntersectionObserver); }
}

const ICONS = 3000;
const PER = 4;
const BOARDS = ICONS / PER;
const realMs = () => Number(process.hrtime.bigint()) / 1e6;

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const pictures = () => host.querySelectorAll('[data-testid="builder-artboard-list"] img[data-testid^="builder-artboard-preview-"]').length;
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  FakeObserver.all = [];
  localStorage.clear();
  resetAppStore();
  clearScanCaches();
});
afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("3 000 icons on 750 artboards", () => {
  it("lists every row, draws the first ones in under 3 s and reads at most 5 % of the icon files for it; the rest load when near", async () => {
    const ids = (await discoverBuilderAssets(countedLibrary(ICONS).root)).assets.map((a) => a.id);
    clearScanCaches();
    const tpl = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, columns: PER, rows: 1 } }), [], "2026-12-01T00:00:00.000Z", "tpl-a");
    saveTemplates([tpl]);
    saveArtboards(Array.from({ length: BOARDS }, (_, k) => ({
      ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id: `art-${k}`, placedIds: ids.slice(k * PER, k * PER + PER) }), name: `Sheet ${k}` })));
    const lib = countedLibrary(ICONS);
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => lib.root;
    host = document.createElement("div");
    document.body.appendChild(host);
    ui = createRoot(host);
    act(() => { ui.render(<Workbench />); });
    await click("tab-svg-builder");
    await click("builder-open-folder");
    await waitUntil(() => q("builder-library-count")?.textContent === String(ICONS) && q("builder-busy") === null, "the library is scanned", 120000);

    lib.reset();
    const start = realMs();
    await click(`builder-template-check-${tpl.id}`);
    await waitUntil(() => pictures() >= EAGER_ROWS, "the first rows have their pictures", 60000);
    const took = realMs() - start;
    expect(host.querySelectorAll('[data-testid^="builder-artboard-check-art-"]')).toHaveLength(BOARDS); // every row is listed at once
    expect(pictures()).toBe(EAGER_ROWS); // the others wait for the scroll
    expect(took).toBeLessThan(3000);
    expect(lib.ops.stat).toBeLessThanOrEqual(ICONS * 0.05); // was: all 3 000 files

    await act(async () => { for (const o of [...FakeObserver.all]) o.fire(); }); // scrolled: everything is near
    await waitUntil(() => pictures() === BOARDS, "every row draws once it is near", 120000);
  }, 300000);
});
