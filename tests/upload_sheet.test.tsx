// upload_sheet.test.tsx — SVG to upload has the grid of Generate SVG (2026-12-26, docs/current/sor/upload-small-preview.md;
// user: "in svg to upload and in Upload also add grid preview, same as it works now in Generate SVG"): every row of the
// list as it will be exported, small, side by side, with the row's own buttons beside the one under the pointer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { clearKnownRoots } from "../src/lib/knownroots";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { setLazyPreviews } from "../src/ui/lazypreviews";
import { forgetRestoreNote } from "../src/upload/jobstore";
import { resetRowBadges } from "../src/upload/rowbadgestore";
import { saveUploadSettings } from "../src/upload/settingsstore";
import { UPLOAD_SHEET } from "../src/upload/sheet/uploadsheetstore";
import UploadPanel from "../src/upload/UploadPanel";
import { sheetHarness, wait, type SheetHarness } from "./helpers/previewsheet";
import { waitUntil } from "./helpers/quiet";
import { approvedUploadRoot, uploadPairId } from "./helpers/uploadroot";

vi.mock("../src/lib/library/client", async (real) => ({
  ...(await real<typeof import("../src/lib/library/client")>()), savedPackages: async () => ({ ok: false, reason: "no helper" }),
}));
const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
  loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NAMES = ["arch", "bell", "court", "dome", "elm"];
const id = (name: string) => uploadPairId("architecture", name);
let t: SheetHarness;

beforeEach(async () => {
  localStorage.clear(); stored.clear(); clearKnownRoots(); forgetRestoreNote(); resetAppStore(); resetRowBadges(); UPLOAD_SHEET.reset(); setLazyPreviews(false);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("nothing is sent from a preview"); }));
  vi.stubGlobal("showDirectoryPicker", () => Promise.reject(new Error("picker not needed")));
  saveUploadSettings({ defaults: { ...DEFAULT_UPLOAD_SETTINGS, background: "#fedcba", artboard: { mode: "custom", size: 512, width: 2000, height: 1000 } }, overrides: {}, applied: {} });
  stored.set("__upload__", { source: approvedUploadRoot("architecture", NAMES) });
  t = sheetHarness("upload-sheet");
  await t.render(<UploadPanel />);
  await waitUntil(() => t.q(`upload-row-${id("arch")}`) !== null, "rows");
});
afterEach(async () => { await t.end(); UPLOAD_SHEET.reset(); setLazyPreviews(true); resetRowBadges(); vi.unstubAllGlobals(); });

const open = async () => { await t.click("upload-sheet-toggle"); await wait(60); };
const active = () => getAppState().upload.activeId;
const checked = () => [...getAppState().upload.checked].sort();

describe("SVG to upload as a grid", () => {
  it("is switched in the pinned bar and shows every row of the list once, in its order", async () => {
    expect(t.q("upload-bulkbar-pin")!.contains(t.q("upload-sheet-toggle"))).toBe(true);
    const rows = [...t.host.querySelectorAll('[data-testid^="upload-row-"].up-row')].map((n) => n.getAttribute("data-testid")!.slice("upload-row-".length));
    await open();
    expect(t.cells()).toEqual(rows);
    expect(t.q("upload-sheet-count")!.textContent).toContain("5 icons");
    expect(t.host.hasAttribute("data-small-preview")).toBe(true); // the covered rows cost nothing meanwhile
    await t.click("upload-sheet-close");
    expect(t.q("upload-sheet")).toBeNull();
    expect(t.host.hasAttribute("data-small-preview")).toBe(false);
  });
  it("draws what is exported — background and artboard, in the artboard's shape — never the bare icon", async () => {
    await open();
    await waitUntil(() => t.drawn(id("elm")) !== "", "drawn");
    for (const name of NAMES) {
      expect(t.drawn(id(name))).toContain("#fedcba");
      expect(t.drawn(id(name))).toContain('viewBox="0 0 2000 1000"');
    }
    const box = t.cell(id("arch")).style;
    expect(parseInt(box.width, 10)).toBe(UPLOAD_SHEET.sizes.start);
    expect(parseInt(box.width, 10)).toBe(2 * parseInt(box.height, 10));
  });
  it("keeps its own size, not the one of Generate SVG", async () => {
    await open();
    await t.click("upload-sheet-size-384");
    expect(t.cell(id("arch")).style.width).toBe("384px");
    UPLOAD_SHEET.reset();
    await wait();
    await open();
    expect(t.cell(id("arch")).style.width).toBe("384px");
    expect(localStorage.getItem("iconSplitter.svg.sheet.v1")).toBeNull();
  });
  it("brings the row's own buttons beside an icon; Settings opens over the sheet, which stays", async () => {
    await open();
    await t.hover(id("bell"));
    const tools = t.q("upload-sheet-tools")!;
    expect(tools.textContent).toMatch(/bell.*Discovered/s);
    for (const button of ["meta", "settings-btn", "location", "export", "remove", "show"]) expect(tools.querySelector(`[data-testid="upload-sheet-${button}-${id("bell")}"]`), button).not.toBeNull();
    await t.click(`upload-sheet-settings-btn-${id("bell")}`);
    expect(t.q("upload-dialog-scope")).not.toBeNull();
    expect(t.q("upload-sheet")).not.toBeNull();
  });
  it("☰ Row, a double-click or Enter goes to that row in the list, open", async () => {
    await open();
    await t.hover(id("court"));
    await t.click(`upload-sheet-show-${id("court")}`);
    expect(t.q("upload-sheet")).toBeNull();
    expect(active()).toBe(id("court"));
    expect(t.q(`upload-detail-${id("court")}`)).not.toBeNull();
    await open();
    await t.press("ArrowRight");
    const next = active()!;
    expect(next).not.toBe(id("court"));
    await t.press("Enter");
    expect(t.q("upload-sheet")).toBeNull();
    expect(active()).toBe(next);
  });
  it("selects as the list does: Ctrl + click, Shift + click, the tick; Escape closes", async () => {
    await open();
    const order = t.cells();
    await t.click(`upload-sheet-cell-${order[1]}`, { ctrlKey: true });
    expect(checked()).toEqual([order[1]]);
    expect(t.cell(order[1]).getAttribute("aria-selected")).toBe("true");
    await t.click(`upload-sheet-cell-${order[1]}`); // a plain click: Shift counts from it, as in the list
    await t.click(`upload-sheet-cell-${order[3]}`, { shiftKey: true });
    expect(checked()).toEqual(order.slice(1, 4).sort());
    await t.hover(order[0]);
    await t.click(`upload-sheet-check-${order[0]}`);
    expect(checked()).toEqual(order.slice(0, 4).sort());
    await t.press("Escape");
    expect(t.q("upload-sheet")).toBeNull();
    expect(checked()).toHaveLength(4);
  });
});
