// stockupload_icon_count_ui.test.tsx — Upload says how many icons a sheet has, filters and sorts by it (2026-12-27, user:
// "sort in filters by this, in Uploads and SVG builder tabs"; docs/current/sor/stock-upload-styles.md). The number is
// read with the scan from the sheet.json beside the sheet's export folder.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearKnownRoots } from "../src/lib/knownroots";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { resetAppStore } from "../src/state/appstore";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pickOnly } from "./helpers/multiselect";
import { sheetHarness, type SheetHarness } from "./helpers/previewsheet";
import { waitUntil } from "./helpers/quiet";

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
  loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><path d="M2 2h2v2H2z"/></svg>';
const textFile = (name: string, text: string) => new FakeFile(name, text.length, 1000, text);

/** One package: `icons` = a sheet with a sheet.json that lists so many (null = that file is not there); none = a single icon. */
function pack(name: string, icons?: number | null): FakeDir {
  const dir = new FakeDir(name), exp = new FakeDir("export"), sheet = icons !== undefined;
  const rec = newExportRecord({
    pair: { id: name, base: name, suffix: "", dir: name }, source: { svgPath: sheet ? `${name}/export/${name}.svg` : `${name}/${name}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: false, now: "2026-10-27T10:00:00.000Z",
  });
  Object.assign(rec, { workName: `${name}_work`, stage: "committed", status: "processed", outputs: { svg: { path: `${name}/export/${name}.svg`, bytes: SVG.length, hash: "sha256:x" }, jpg: null, eps: null } });
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  exp.children.set("export.json", textFile("export.json", serializeExportRecord(rec)));
  exp.children.set(`${name}.svg`, textFile(`${name}.svg`, SVG));
  dir.children.set("export", exp);
  if (typeof icons === "number") dir.children.set("sheet.json", textFile("sheet.json", JSON.stringify({ iconOrder: "cells", icons: Array.from({ length: icons }, (_n, k) => [{ name: `i${k}`, id: `i${k}` }, null]).flat() })));
  return dir;
}

let t: SheetHarness;
beforeEach(async () => {
  localStorage.clear(); stored.clear(); clearKnownRoots(); resetAppStore();
  await (await import("../src/batch/store")).idbClear("scanSnapshots");
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("nothing is sent") }));
  vi.stubGlobal("showDirectoryPicker", () => Promise.reject(new Error("picker not needed")));
  const root = new FakeDir("stock_ws");
  for (const dir of [pack("apple", 18), pack("berry"), pack("cocoa", 7), pack("dates", null)]) root.children.set(dir.name, dir);
  stored.set("__stock_upload__", { source: root });
  t = sheetHarness("stock-sheet");
  await t.render(<StockUploadPanel active />);
  await waitUntil(() => t.q("stock-row-dates") !== null, "rows");
});
afterEach(async () => { await t.end(); vi.unstubAllGlobals(); });

const rows = () => [...document.querySelectorAll('[role="listitem"][data-testid^="stock-row-"]')].map((el) => (el as HTMLElement).dataset.testid!.replace("stock-row-", ""));
const sort = async (value: string) => {
  const { act } = await import("react");
  await act(async () => { const el = t.q("stock-sort") as HTMLSelectElement; el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); });
};

describe("Upload by the number of icons", () => {
  it("each sheet's row says its number; a single icon and a sheet of unknown number say none", () => {
    expect(t.q("stock-icons-apple")!.textContent).toBe("18 icons");
    expect(t.q("stock-icons-cocoa")!.textContent).toBe("7 icons");
    expect(t.q("stock-icons-berry")).toBeNull();
    expect(t.q("stock-icons-dates")).toBeNull();
  });

  it("filters and sorts by it, remembers both, and Reset filters shows every package again", async () => {
    await sort("icons-most");
    expect(rows()).toEqual(["apple", "cocoa", "berry", "dates"]);
    await sort("icons-fewest");
    expect(rows()).toEqual(["berry", "cocoa", "apple", "dates"]);
    await pickOnly(document, "stock-filter-iconcount", "18");
    expect(rows()).toEqual(["apple"]);
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.stock)!)).toMatchObject({ filter: { iconCount: "18" }, sort: "icons-fewest" });
    await t.click("stock-clear-filters");
    expect(rows()).toEqual(["berry", "cocoa", "apple", "dates"]);
  });
});
