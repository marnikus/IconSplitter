// @vitest-environment happy-dom
// The checkbox "Created with AI" in the real Upload tab: one on each row, one for
// the checked rows, and Undo for both.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { idbClear } from "../src/batch/store";
import { clearKnownRoots } from "../src/lib/knownroots";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { getHandmadeMarks, resetHandmadeMarks } from "../src/stockupload/handmadestore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import HistoryBar from "../src/ui/HistoryBar";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null) };
});

function workspace(names: readonly string[]): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const name of names) {
    const pack = new FakeDir(name), exp = new FakeDir("export");
    root.children.set(name, pack);
    pack.children.set("export", exp);
    const rec = newExportRecord({
      pair: { id: name, base: name, suffix: "", dir: name },
      source: { svgPath: `${name}/${name}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
    });
    Object.assign(rec, { stage: "committed", status: "processed", outputs: { svg: null, jpg: null, eps: { path: `${name}/export/${name}.eps`, bytes: 16, hash: "sha256:e" } } });
    rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
    const json = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
    exp.children.set(`${name}.eps`, new FakeFile(`${name}.eps`, 16, 1000, "%!PS-Adobe-3.0\n"));
  }
  return root;
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null;
const click = async (id: string) => { await act(async () => { q(id)!.click(); }); await settle(0); };
const ticks = () => ["apple", "fig", "pear"].map((name) => q(`stock-ai-${name}`)!.checked);

beforeEach(async () => {
  stored.clear(); localStorage.clear(); clearKnownRoots(); resetAppStore(); resetHandmadeMarks();
  await idbClear("scanSnapshots");
  vi.stubGlobal("showDirectoryPicker", () => Promise.reject(new Error("picker not needed")));
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
  stored.set("__stock_upload__", { source: workspace(["apple", "fig", "pear"]) });
  await act(async () => { ui.render(<HistoryProvider><HistoryBar /><StockUploadPanel active /></HistoryProvider>); });
  await waitUntil(() => q("stock-row-pear") !== null, "the scan");
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("is ticked for every file until it is unticked, and does not select or activate the row", async () => {
  expect(ticks()).toEqual([true, true, true]);
  await click("stock-ai-fig");
  expect(ticks()).toEqual([true, false, true]);
  expect(q("stock-meta-cell-fig")!.textContent).toMatch(/made by hand/i);
  expect(getHandmadeMarks()).toEqual({ fig: "fig" });
  expect(getAppState().stockUpload).toMatchObject({ checked: [], activeId: null });
  await click("hist-undo");
  expect(ticks()).toEqual([true, true, true]);
});

it("changes all checked rows by one press and one Undo", async () => {
  expect(q("stock-ai-checked")!.disabled).toBe(true);
  await click("stock-ai-apple");
  await click("stock-check-apple");
  await click("stock-check-pear");
  expect(q("stock-ai-checked")!.indeterminate).toBe(true);
  await click("stock-ai-checked"); // mixed: the first press makes all of them AI, as Adobe's own box does
  expect(ticks()).toEqual([true, true, true]);
  await click("stock-ai-checked");
  expect(ticks()).toEqual([false, true, false]);
  expect(document.body.textContent).toMatch(/2 files are made by hand/);
  await click("hist-undo");
  expect(ticks()).toEqual([true, true, true]);
});
