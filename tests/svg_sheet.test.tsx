// svg_sheet.test.tsx — Generate SVG's small preview (2026-12-24, docs/current/sor/svg-small-preview.md): a popup under
// the pinned bar with every row's chosen SVG at a small size, the SVG builder's zoom and pan, and the row's own tools
// beside the icon under the pointer. What is not shown (declined, no SVG) must never be touched from it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SvgPanel from "../src/svg/SvgPanel";
import { pairId } from "../src/lib/pairing";
import { parsePairMeta, serializePairMeta, withReview } from "../src/lib/pairmeta";
import type { ReviewStatus } from "../src/lib/svgmodel";
import { getAppState, patchSvg, resetAppStore } from "../src/state/appstore";
import { SVG_HANDLE_KEY } from "../src/state/handlekeys";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { clearKnownRoots } from "../src/lib/knownroots";
import { closeSvgEditor, getSvgEditorId } from "../src/svg/pathedit/editmodalstore";
import { SVG_SHEET } from "../src/svg/sheet/svgsheetstore";
import { setLazyPreviews } from "../src/ui/lazypreviews";
import HistoryBar from "../src/ui/HistoryBar";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { waitUntil } from "./helpers/quiet";
import { svgVersion } from "./helpers/svgpair";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
  loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
}));

const id = (name: string) => pairId("icons", name, "");
const file = (name: string, text: string, at = 1000) => new FakeFile(name, text.length, at, text);
const art = (mark: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M8 8L56 8L56 56Z" stroke="${mark}" fill="none"/></svg>`;
/** name → review status, its SVG versions (the colour marks each), the chosen one. */
const ICONS: Record<string, { review: ReviewStatus; versions: string[]; preferred?: number }> = {
  apple: { review: "approved", versions: ["#a00001", "#a00002"], preferred: 1 },
  berry: { review: "pending", versions: ["#b00001"] },
  cherry: { review: "declined", versions: ["#c00001"] },
  date: { review: "pending", versions: [] },
  elder: { review: "needs-review", versions: ["#e00001"] },
  fig: { review: "regen-geometry", versions: ["#f00001"] },
};
const SHOWN = ["apple", "berry", "elder", "fig"];

function makeRoot(): FakeDir {
  const dir = new FakeDir("sheet-root"), sub = new FakeDir("icons");
  Object.entries(ICONS).forEach(([name, icon], i) => {
    const add = (f: FakeFile) => sub.children.set(f.name, f);
    add(file(`${name}.png`, "orig", 1000 + i)); add(file(`${name}_AI.png`, "ai", 2000 + i));
    const versions = icon.versions.map((mark, k) => {
      const svg = k === 0 ? `${name}_AI.svg` : `${name}_AI_v${k + 1}.svg`;
      add(file(svg, art(mark), 3000 + i));
      return svgVersion(`icons/${svg}`, { version: k + 1 });
    });
    const meta = withReview(pairFile("icons", `${name}_AI.png`, { id: id(name), versions, preferred: icon.preferred ?? null }), icon.review);
    add(file(`${name}_AI.svg.json`, serializePairMeta(meta)));
  });
  dir.children.set("icons", sub);
  const records = Object.keys(ICONS).map((n) => ({ pair_id: id(n), source: `icons/${n}.png`, ai_result: `icons/${n}_AI.png`, decision: "approved", reviewed_at: "2026-10-01T09:00:00.000Z" }));
  dir.children.set("review-decisions.json", file("review-decisions.json", JSON.stringify({ records })));
  return dir;
}

let host: HTMLDivElement, root: Root, disk: FakeDir;
const q = <T extends HTMLElement = HTMLElement>(tid: string) => host.querySelector<T>(`[data-testid="${tid}"]`);
const flush = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const click = async (tid: string, init: MouseEventInit = {}) => { await act(async () => { q(tid)!.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init })); }); await flush(); };
const press = async (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => { await act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); }); await flush(); };
const names = (prefix: string) => [...host.querySelectorAll(`[data-testid^="${prefix}"]`)].map((n) => Object.keys(ICONS).find((k) => n.getAttribute("data-testid") === prefix + id(k)));
const cells = () => names("svg-sheet-cell-");
const cell = (name: string) => q(`svg-sheet-cell-${id(name)}`)!;
const drawn = (name: string) => cell(name).querySelector(".svg-sheet-art")!.shadowRoot!.innerHTML;
const hover = async (name: string) => { await act(async () => { cell(name).dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); await flush(260); };
async function reviewOnDisk(name: string): Promise<ReviewStatus> {
  const read = parsePairMeta(await (await ((disk.children.get("icons") as FakeDir).children.get(`${name}_AI.svg.json`) as FakeFile).getFile()).text());
  if (!read.ok) throw new Error(`the pair file of ${name} is damaged`);
  return read.meta.review;
}
async function type(tid: string, value: string) {
  const el = q<HTMLInputElement>(tid)!;
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { el.blur(); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
}

beforeEach(async () => {
  localStorage.clear(); stored.clear(); resetAppStore(); clearKnownRoots(); closeSvgEditor(); SVG_SHEET.reset(); setLazyPreviews(false);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no network"); }));
  Object.defineProperty(window, "showDirectoryPicker", { configurable: true, value: async () => null });
  disk = makeRoot();
  stored.set(SVG_HANDLE_KEY, { source: disk });
  host = document.createElement("div"); host.className = "app-main"; document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<HistoryProvider><SvgPanel /><HistoryBar /></HistoryProvider>));
  await waitUntil(() => q("svg-shown")?.textContent === "Showing 6 of 6", "rows loaded", 20000);
});
afterEach(async () => {
  closeSvgEditor(); await act(async () => root.unmount()); host.remove(); SVG_SHEET.reset(); setLazyPreviews(true); vi.unstubAllGlobals(); resetAppStore();
});
const openSheet = async () => { await click("svg-sheet-toggle"); await flush(40); };

describe("the popup", () => {
  it("marks the page while it is shown, so what it covers is not painted; another tab is not touched", async () => {
    const marked = () => host.hasAttribute("data-small-preview");
    expect(marked()).toBe(false);
    await openSheet();
    expect(marked()).toBe(true);
    await act(async () => root.render(<HistoryProvider><SvgPanel active={false} /><HistoryBar /></HistoryProvider>));
    expect(marked()).toBe(false);
    await act(async () => root.render(<HistoryProvider><SvgPanel active /><HistoryBar /></HistoryProvider>));
    expect(marked()).toBe(true);
    await click("svg-sheet-close");
    expect(marked()).toBe(false);
    // a :has() on this page is checked again for every icon coming in (measured: three times slower to fill)
    expect(readFileSync(path.join(process.cwd(), "src/ui/sheet/previewSheet.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain(":has(");
  });
  // 2026-12-25, user: "in preview … it freezing a lot now": 1,500 covered rows were laid out again at every change, 8 times per decline
  it("takes the covered rows out of the page's layout, which keeps its height; closing shows the row that is active by then", async () => {
    const css = readFileSync(path.join(process.cwd(), "src/ui/sheet/previewSheet.css"), "utf8");
    expect(css).toMatch(/\[data-small-preview\] \.svg \.svg-rows > \* \{ display: none; \}/);
    expect(css).toMatch(/\[data-small-preview\] \.svg \.svg-rows \{[^}]*contain: strict;[^}]*height: var\(--svg-covered-h\)/);
    Object.defineProperty(q("svg-rows")!, "offsetHeight", { configurable: true, value: 4321 });
    await openSheet();
    expect(host.style.getPropertyValue("--svg-covered-h")).toBe("4321px");
    await act(async () => { cell("elder").dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await flush();
    const row = host.querySelector<HTMLElement>(`[data-testid="svg-row-${id("elder")}"]`)!, shownAt: boolean[] = [];
    row.scrollIntoView = () => { shownAt.push(host.hasAttribute("data-small-preview")); };
    await click("svg-sheet-close");
    expect(shownAt).toEqual([]); // it is in sight: the list does not move
    await openSheet();
    row.getBoundingClientRect = () => ({ top: 5000, bottom: 5120 }) as DOMRect;
    await click("svg-sheet-close");
    expect(shownAt).toEqual([false]); // once, when the rows are there again
  });
  it("is switched on and off in the pinned bar, which stays in reach", async () => {
    expect(q("svg-sheet")).toBeNull();
    expect(q("svg-bulkbar-pin")!.contains(q("svg-sheet-toggle"))).toBe(true);
    await openSheet();
    expect(q("svg-sheet")).not.toBeNull();
    expect(q("svg-sheet-toggle")!.getAttribute("aria-pressed")).toBe("true");
    await click("svg-sheet-toggle");
    expect(q("svg-sheet")).toBeNull();
    await openSheet();
    await click("svg-sheet-close");
    expect(q("svg-sheet")).toBeNull();
  });
  it("lies over the rows, under the pinned bar's menus and every dialog", () => {
    const own = readFileSync(path.resolve(__dirname, "../src/ui/sheet/previewSheet.css"), "utf8"), app = readFileSync(path.resolve(__dirname, "../src/index.css"), "utf8");
    const layer = (css: string, rule: RegExp) => Number(rule.exec(css)![1]);
    const sheet = layer(own, /\.svg-sheet \{[^}]*z-index: (\d+)/);
    expect(sheet).toBeGreaterThan(2);
    expect(sheet).toBeLessThan(layer(app, /\.svg-bulkbar-pin \{[^}]*z-index: (\d+)/));
    expect(sheet).toBeLessThan(layer(app, /\.svg-backdrop \{[^}]*z-index: (\d+)/));
  });
  it("shows each icon once, in the list's order: the chosen version, any status but declined, none without an SVG", async () => {
    const order = names("svg-row-").filter((n) => n !== undefined && SHOWN.includes(n));
    await openSheet();
    expect(cells()).toEqual(order);
    expect([...cells()].sort()).toEqual(SHOWN);
    expect(drawn("apple")).toContain("#a00001"); // version 1 is the chosen one, not the newest
    expect(drawn("apple")).not.toContain("#a00002");
    expect(q("svg-sheet-count")!.textContent).toContain("4 icons");
    expect(q("svg-sheet-hidden")!.textContent).toMatch(/1 declined.*1 without an SVG/);
  });
  it("follows the list's filter", async () => {
    await openSheet();
    await type("svg-search", "berry");
    await waitUntil(() => cells().length === 1, "filtered");
    expect(cells()).toEqual(["berry"]);
    await type("svg-search", "cherry");
    await waitUntil(() => q("svg-sheet-empty") !== null, "nothing to show is said");
    expect(q("svg-sheet-empty")!.textContent).toMatch(/declined/i);
  });
});

describe("its look", () => {
  it("the icon size is typed or picked, and remembered", async () => {
    await openSheet();
    expect(cell("apple").style.width).toBe("48px");
    await click("svg-sheet-size-24");
    expect(cell("apple").style.width).toBe("24px");
    await type("svg-sheet-size", "40");
    expect(cell("apple").style.width).toBe("40px");
    SVG_SHEET.reset();
    await flush();
    await openSheet();
    expect(cell("apple").style.width).toBe("40px");
  });
  it("lies on the bar's preview background; guides and status marks can be switched", async () => {
    await openSheet();
    await click("svg-bg-black");
    expect(q("svg-sheet-page")!.getAttribute("data-bg")).toBe("#000000");
    expect(cell("elder").getAttribute("data-review")).toBe("needs-review");
    const board = q("svg-sheet-board")!;
    expect(board.classList.contains("has-marks")).toBe(true);
    await click("svg-sheet-marks");
    await click("svg-sheet-guides");
    expect(board.classList.contains("has-marks")).toBe(false);
    expect(board.classList.contains("has-guides")).toBe(true);
  });
  it("zooms like the SVG builder's sheet: buttons, Ctrl + wheel, 1:1", async () => {
    await openSheet();
    const zoom = () => q("svg-sheet-zoom")!.textContent;
    expect(zoom()).toBe("100%");
    await click("svg-sheet-zoom-in");
    expect(zoom()).toBe("110%");
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true });
    Object.defineProperty(wheel, "deltaY", { value: -100 }); // happy-dom drops both
    Object.defineProperty(wheel, "ctrlKey", { value: true });
    await act(async () => { q("svg-sheet-canvas")!.dispatchEvent(wheel); });
    expect(parseInt(zoom()!, 10)).toBeGreaterThan(125);
    expect(cell("apple").style.width).toBe("48px"); // the sheet is magnified, its icons stay the size that is tested
    await click("svg-sheet-zoom-1");
    expect(zoom()).toBe("100%");
  });
});

describe("the tools beside an icon", () => {
  it("hovering brings the row's own tools for that icon; leaving takes them away", async () => {
    await openSheet();
    await hover("berry");
    const bar = q("svg-sheet-tools")!;
    expect(bar.textContent).toContain("berry");
    for (const tool of ["generate", "needs-review", "ai-polished", "approve", "decline", "review-reset", "regen-overlaps", "regen-geometry", "row-image-regen", "location", "copy", "code", "history", "remove", "edit-btn"]) {
      expect(bar.querySelector(`[data-testid="svg-sheet-${tool}-${id("berry")}"]`), tool).not.toBeNull();
    }
    await act(async () => { q("svg-sheet-page")!.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })); });
    await flush(500);
    expect(q("svg-sheet-tools")).toBeNull();
  });
  it("✓ approves that icon on disk; ✕ takes it off the sheet, Undo brings it back", async () => {
    await openSheet();
    await hover("berry");
    await click(`svg-sheet-approve-${id("berry")}`);
    await waitUntil(() => cell("berry").getAttribute("data-review") === "approved", "approved");
    expect(await reviewOnDisk("berry")).toBe("approved");
    await click(`svg-sheet-decline-${id("berry")}`);
    await waitUntil(() => !cells().includes("berry"), "gone");
    expect(q("svg-sheet-tools")).toBeNull();
    expect(await reviewOnDisk("berry")).toBe("declined");
    await click("hist-undo");
    await waitUntil(() => cells().includes("berry"), "back");
  });
  it("Code opens its dialog over the sheet; Escape closes the dialog first, then the sheet", async () => {
    await openSheet();
    await hover("apple");
    await click(`svg-sheet-code-${id("apple")}`);
    expect(q("svg-code-dialog")).not.toBeNull();
    await press("Escape");
    expect(q("svg-code-dialog")).toBeNull();
    expect(q("svg-sheet")).not.toBeNull();
    await press("Escape");
    expect(q("svg-sheet")).toBeNull();
  });
  it("a double-click opens the edit mode; Escape there leaves the sheet open", async () => {
    await openSheet();
    await act(async () => { cell("apple").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(getSvgEditorId()).toBe(id("apple"));
    await press("Escape");
    expect(q("svg-sheet")).not.toBeNull();
  });
});

describe("selecting and keys", () => {
  it("Ctrl + click checks an icon, arrows walk the icons, A approves the active one", async () => {
    await openSheet();
    const order = cells() as string[];
    await click(`svg-sheet-cell-${id("elder")}`, { ctrlKey: true });
    expect(getAppState().svg.checked).toEqual([id("elder")]);
    expect(cell("elder").getAttribute("aria-selected")).toBe("true");
    await click(`svg-sheet-cell-${id(order[0])}`);
    expect(getAppState().svg.activeId).toBe(id(order[0]));
    await press("ArrowRight");
    expect(getAppState().svg.activeId).toBe(id(order[1]));
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(getAppState().svg.activeId).toBe(id(order[0]));
  });
  it("what the sheet does not show is never touched: Select all visible, Shift + click and the keys", async () => {
    await act(async () => { patchSvg({ activeId: id("cherry") }); });
    await openSheet();
    await press("a");
    expect(await reviewOnDisk("cherry")).toBe("declined");
    await click("svg-select-visible");
    expect([...getAppState().svg.checked].sort()).toEqual(SHOWN.map(id).sort());
    await click("svg-deselect");
    const order = cells() as string[];
    await click(`svg-sheet-cell-${id(order[0])}`);
    await click(`svg-sheet-cell-${id(order[3])}`, { shiftKey: true });
    expect([...getAppState().svg.checked].sort()).toEqual(SHOWN.map(id).sort());
  });
  it("an icon ticked in the list and not shown here keeps its tick, and the sheet says so", async () => {
    await click(`svg-check-${id("cherry")}`);
    await openSheet();
    expect(q("svg-sheet-hidden")!.textContent).toContain("1 of them selected");
    await click("svg-approve-selected");
    expect(await reviewOnDisk("cherry")).toBe("declined");
  });
  it("closing it gives the list back whole", async () => {
    await openSheet();
    expect(names("svg-row-").filter(Boolean)).toHaveLength(6); // the covered list is not torn down
    await click("svg-sheet-close");
    await click("svg-select-visible");
    expect(getAppState().svg.checked).toHaveLength(6);
  });
});
