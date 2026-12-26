// stockupload_sheet.test.tsx — the Upload tab has the grid of Generate SVG (2026-12-26, docs/current/sor/upload-small-preview.md):
// every exported package side by side, drawn from its small SVG — not from the 15-megapixel JPG beside it — with the
// stocks it is on, and a mark on one that no stock can get.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearKnownRoots } from "../src/lib/knownroots";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { applyBadgeToIds, ensureHardcodedBadges } from "../src/lib/upload/rowbadge";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { STOCK_SHEET } from "../src/stockupload/sheet/stocksheetstore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { setLazyPreviews } from "../src/ui/lazypreviews";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { sheetHarness, wait, type SheetHarness } from "./helpers/previewsheet";
import { waitUntil } from "./helpers/quiet";

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
  loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The files read, by name. */
const read: string[] = [];
class SeenFile extends FakeFile {
  override async getFile(): Promise<File> { read.push(this.name); return super.getFile(); }
}
const svgOf = (mark: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 1000"><path fill="${mark}" d="M2 2h20v20H2z"/></svg>`;
/** name → its colour, its files, and whether it was renamed for upload. */
const PACKS: Record<string, { mark: string; files: ("svg" | "jpg" | "eps")[]; renamed?: false }> = {
  apple: { mark: "#a00001", files: ["svg", "jpg", "eps"] },
  berry: { mark: "#b00001", files: ["svg", "jpg"], renamed: false },
  cocoa: { mark: "#c00001", files: ["eps"] },
};

function workspace(): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const [name, { mark, files, renamed }] of Object.entries(PACKS)) {
    const pack = new FakeDir(name), exp = new FakeDir("export");
    const rec = newExportRecord({
      pair: { id: name, base: name, suffix: "", dir: name }, source: { svgPath: `${name}/${name}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
    });
    const text = (ext: string) => (ext === "svg" ? svgOf(mark) : `${ext} bytes`);
    const out = (ext: "svg" | "jpg" | "eps") => (files.includes(ext) ? { path: `${name}/export/${name}.${ext}`, bytes: text(ext).length, hash: "sha256:x" } : null);
    Object.assign(rec, { workName: renamed === false ? name : `${name}_work`, stage: "committed", status: "processed", jpeg: { ...rec.jpeg, width: 2000, height: 1000 }, outputs: { svg: out("svg"), jpg: out("jpg"), eps: out("eps") } });
    rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
    const json = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
    for (const ext of files) exp.children.set(`${name}.${ext}`, new SeenFile(`${name}.${ext}`, text(ext).length, 1000, text(ext)));
    pack.children.set("export", exp);
    root.children.set(name, pack);
  }
  return root;
}

let t: SheetHarness;
beforeEach(async () => {
  localStorage.clear(); stored.clear(); read.length = 0; clearKnownRoots(); resetAppStore(); resetRowBadges(); STOCK_SHEET.reset();
  await (await import("../src/batch/store")).idbClear("scanSnapshots");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("nothing is sent from a preview"); }));
  vi.stubGlobal("showDirectoryPicker", () => Promise.reject(new Error("picker not needed")));
  setRowBadgeState(applyBadgeToIds(applyBadgeToIds(ensureHardcodedBadges(getRowBadgeState()), ["apple"], "adobe-stock"), ["apple"], "shutterstock"));
  stored.set("__stock_upload__", { source: workspace() });
  setLazyPreviews(true);
  t = sheetHarness("stock-sheet");
  await t.render(<StockUploadPanel active />);
  await waitUntil(() => t.q("stock-row-cocoa") !== null, "rows");
  await wait(20);
  read.length = 0;
});
afterEach(async () => { await t.end(); STOCK_SHEET.reset(); resetRowBadges(); vi.unstubAllGlobals(); });
const open = async () => { await t.click("stock-sheet-toggle"); await wait(60); };

describe("Upload as a grid", () => {
  it("shows every package of the list from its SVG, in its picture's shape, and reads no JPG for it", async () => {
    expect(t.q("stock-bulkbar-pin")!.contains(t.q("stock-sheet-toggle"))).toBe(true);
    await open();
    expect([...t.cells()].sort()).toEqual(["apple", "berry", "cocoa"]);
    await waitUntil(() => t.drawn("apple").includes("#a00001") && t.drawn("berry").includes("#b00001"), "drawn");
    expect(read.filter((name) => name.endsWith(".jpg"))).toEqual([]);
    const box = t.cell("apple").style;
    expect(parseInt(box.width, 10)).toBe(2 * parseInt(box.height, 10));
    expect(t.cell("cocoa").textContent).toContain("EPS"); // nothing a browser could draw
  });
  it("says on each icon which stocks it is on, and marks one that no stock can get", async () => {
    await open();
    expect(t.cell("apple").querySelectorAll(".svg-sheet-dot")).toHaveLength(2);
    expect(t.cell("berry").querySelectorAll(".svg-sheet-dot")).toHaveLength(0);
    expect(t.cell("apple").querySelector(".svg-sheet-warn")).toBeNull();
    expect(t.cell("berry").querySelector(".svg-sheet-warn")!.getAttribute("title")).toMatch(/not renamed/i);
    await t.click("stock-sheet-marks");
    expect(t.q("stock-sheet-board")!.classList.contains("has-marks")).toBe(false);
  });
  it("brings the row's name, stocks and buttons beside an icon; ☰ Row opens it in the list", async () => {
    await open();
    await t.hover("apple");
    const tools = t.q("stock-sheet-tools")!;
    expect(tools.textContent).toMatch(/apple.*Adobe Stock/s);
    for (const button of ["show", "location", "remove", "check"]) expect(tools.querySelector(`[data-testid="stock-sheet-${button}-apple"]`), button).not.toBeNull();
    await t.click("stock-sheet-show-apple");
    expect(t.q("stock-sheet")).toBeNull();
    expect(getAppState().stockUpload.activeId).toBe("apple");
    expect(t.q("stock-detail-apple")).not.toBeNull();
  });
  it("selects and walks as the list does, and leaves the selection to the Upload button", async () => {
    await open();
    const order = t.cells();
    await t.click(`stock-sheet-cell-${order[0]}`);
    await t.click(`stock-sheet-cell-${order[2]}`, { shiftKey: true });
    expect([...getAppState().stockUpload.checked].sort()).toEqual([...order].sort());
    expect(t.q("stock-upload-start")!.textContent).toContain("(3)");
    await t.click(`stock-sheet-cell-${order[0]}`);
    await t.press("ArrowRight");
    expect(getAppState().stockUpload.activeId).toBe(order[1]);
    await t.press("Escape");
    expect(t.q("stock-sheet")).toBeNull();
  });
});
