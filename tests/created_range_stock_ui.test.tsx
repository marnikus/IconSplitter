import "fake-indexeddb/auto";
// created_range_stock_ui.test.tsx — Upload (FTPS)'s "Created" From–to filter and created sort (2026-12-29, user:
// "add in tabs new sorting option (date creating - range to sort group of created icons)"). A package's created
// time is its source SVG's (the svg-created rule, read from the pair file the scan already reads); without one
// found — a sheet, an export folder picked on its own — when the package itself was made (`committedAt`).
// The real panel and the real scan over a fake folder; no transport is touched.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearKnownRoots } from "../src/lib/knownroots";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { serializePairMeta } from "../src/lib/pairmeta";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { resetStockHistory } from "../src/stockupload/historystore";
import { resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { resetUploadJournal } from "../src/stockupload/journal";
import { resetFtpCredentialsForTests } from "../src/stockupload/keystore";
import { resetStockPresets } from "../src/stockupload/presetstore";
import { resetRowBadges } from "../src/upload/rowbadgestore";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { settle, waitUntil } from "./helpers/quiet";
import { setDay } from "./helpers/createdrange";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return {
    ...actual,
    saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
    loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
  };
});

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>';

/**
 * Three packages: `old` was exported 28 Dec from an SVG drawn 3 Dec (its pair file says so — the drawing wins);
 * `mid` has no pair file here, so it counts from when it was made, 10 Dec; `new` was made 20 Dec, no pair file.
 */
function makeWorkspace(): FakeDir {
  const root = new FakeDir("stock_ws");
  const pack = (name: string, committedAt: string, drawn?: string) => {
    const dir = new FakeDir(name), exp = new FakeDir("export");
    dir.children.set("export", exp);
    root.children.set(name, dir);
    const rec = newExportRecord({
      pair: { id: `item-${name}`, base: `${name}_icon`, suffix: "", dir: name },
      source: { svgPath: `${name}/${name}_icon_AI.svg`, version: 1, approval: "approved", fingerprint: "sha256:x" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: false, now: committedAt,
    });
    Object.assign(rec, { stage: "committed", status: "processed", timestamps: { preparedAt: committedAt, committedAt } });
    rec.outputs = { svg: { path: `${name}/export/${name}_icon.svg`, bytes: SVG.length, hash: "sha256:s" }, jpg: null, eps: null };
    const json = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
    exp.children.set(`${name}_icon.svg`, new FakeFile(`${name}_icon.svg`, SVG.length, 1000, SVG));
    if (drawn === undefined) return;
    const version = { ...svgVersion(`${name}/${name}_icon_AI.svg`, { version: 1, review: "approved" }), completedAt: drawn, requestedAt: drawn };
    const meta = pairFile(name, `${name}_icon_AI.png`, { id: `item-${name}`, versions: [version] });
    const text = serializePairMeta(meta);
    dir.children.set(`${name}_icon_AI.svg.json`, new FakeFile(`${name}_icon_AI.svg.json`, text.length, 1000, text));
  };
  pack("old", local(2026, 12, 28), local(2026, 12, 3));
  pack("mid", local(2026, 12, 10));
  pack("new", local(2026, 12, 20));
  return root;
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const rows = () => [...document.querySelectorAll("[data-testid^='stock-row-item-']")].map((el) => (el as HTMLElement).dataset.testid!.replace("stock-row-item-", ""));
async function click(id: string): Promise<void> {
  await waitUntil(() => q(id) !== null, id);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
}
async function sort(value: string): Promise<void> {
  await act(async () => { const el = q("stock-sort") as HTMLSelectElement; el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle(0);
}
async function range(from: string, to: string): Promise<void> {
  if (q("stock-created-range-menu") === null) await click("stock-created-range");
  if (!(q("stock-created-range-clear") as HTMLButtonElement).disabled) await click("stock-created-range-clear"); // a fresh range: From after the old To would swap
  await setDay(document, "stock-created-range-from", from);
  await setDay(document, "stock-created-range-to", to);
}
async function mount(): Promise<void> {
  stored.set("__stock_upload__", { source: makeWorkspace() });
  act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
  await waitUntil(() => rows().length === 3, "the packages are listed");
}

describe("Upload (FTPS): Created From–to", () => {
  beforeEach(async () => {
    localStorage.clear();
    stored.clear();
    await (await import("../src/batch/store")).idbClear("scanSnapshots");
    clearKnownRoots();
    resetAppStore();
    resetRowBadges();
    resetStockPresets();
    resetStockHistory();
    resetStockUploadBatches();
    resetUploadJournal();
    await resetFtpCredentialsForTests();
    vi.stubGlobal("showDirectoryPicker", () => Promise.reject(new Error("picker not needed")));
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no transport in this test"); }));
    host = document.createElement("div");
    document.body.appendChild(host);
    ui = createRoot(host);
  });

  afterEach(() => {
    act(() => ui.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("the range hides the packages created outside it; the drawing's own day counts, else when the package was made", async () => {
    await mount();
    expect(text("stock-created-range")).toMatch(/any/);
    await range("2026-12-01", "2026-12-12");
    expect(rows().sort()).toEqual(["mid", "old"]); // old: drawn 3 Dec though exported 28 Dec
    expect(text("stock-count-visible")).toContain("2");
    expect(text("stock-count-items")).toContain("3");
    await range("2026-12-28", "2026-12-28");
    expect(rows()).toEqual([]);
    await click("stock-created-range-clear");
    expect(rows()).toHaveLength(3);
  });

  it("the selection follows the shown rows; Reset filters clears the range and the hidden checks count again", async () => {
    await mount();
    await click("stock-select-visible");
    expect(text("stock-selected-count")).toBe("3 selected");
    await range("2026-12-15", "2026-12-31");
    expect(rows()).toEqual(["new"]);
    expect(text("stock-selected-count")).toBe("1 selected");
    await click("stock-invert-selection");
    expect(text("stock-selected-count")).toBe("0 selected");
    await click("stock-check-all");
    expect(text("stock-selected-count")).toBe("1 selected");
    await click("stock-clear-filters");
    expect(text("stock-created-range")).toMatch(/any/);
    expect(rows()).toHaveLength(3);
    expect(text("stock-selected-count")).toBe("3 selected");
  });

  it("the range and the created sort are remembered across a reload", async () => {
    await mount();
    await range("2026-12-15", "2026-12-31");
    await sort("created-newest");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.stock)!)).toMatchObject({ filter: { created: { from: "2026-12-15", to: "2026-12-31" } }, sort: "created-newest" });
    act(() => ui.unmount());
    resetAppStore();
    ui = createRoot(host);
    stored.set("__stock_upload__", { source: makeWorkspace() });
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => rows().length === 1, "the remembered range");
    expect(rows()).toEqual(["new"]);
    expect((q("stock-sort") as HTMLSelectElement).value).toBe("created-newest");
  });

  it("Sort: newest or oldest created first", async () => {
    await mount();
    await sort("created-newest");
    expect(rows()).toEqual(["new", "mid", "old"]);
    await sort("created-oldest");
    expect(rows()).toEqual(["old", "mid", "new"]);
  });
});
