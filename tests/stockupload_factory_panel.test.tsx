// @vitest-environment happy-dom
// stockupload_factory_panel.test.tsx — an upload factory through the real Upload tab (2026-12-22): the folder is scanned,
// the window is opened from the bar, the factory is saved, one press uploads its lines, and the same press again takes
// OTHER icons, because the first ones carry the stock's badge now. The helper is a stubbed fetch: nothing is uploaded.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { idbClear } from "../src/batch/store";
import { clearKnownRoots } from "../src/lib/knownroots";
import { metadataBlock, newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { metadataFingerprint } from "../src/lib/upload/meta";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { resetStockFactories } from "../src/stockupload/factorystore";
import { resetStockHistory } from "../src/stockupload/historystore";
import { resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { resetFtpCredentialsForTests, saveFtpCredentials } from "../src/stockupload/keystore";
import { resetStockPresets, saveStockPresetState } from "../src/stockupload/presetstore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { getRowBadgeState, resetRowBadges } from "../src/upload/rowbadgestore";
import { EPS_ONLY } from "./helpers/factoryitems";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pickOnly } from "./helpers/multiselect";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null) };
});

const META = { title: "Star icon", description: "A five-point star outline.", tags: ["star", "shape", "outline", "icon", "vector"] };

function workspace(ids: readonly string[]): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const id of ids) {
    const name = id.replace("~", "_"), pack = new FakeDir(name), exp = new FakeDir("export");
    root.children.set(name, pack);
    pack.children.set("export", exp);
    const rec = newExportRecord({
      pair: { id, base: name, suffix: "", dir: name },
      source: { svgPath: `${name}/${name}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
    });
    rec.workName = `${name}_work`;
    rec.stage = "committed";
    rec.status = "processed";
    rec.metadata = metadataBlock(META, { prompt: "", provider: "local", model: "manual", requestId: null, usage: { input: null, output: null, total: null },
      fingerprint: metadataFingerprint(META), validation: { ok: true, errors: [], warnings: [] } });
    rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
    rec.outputs = { svg: null, jpg: null, eps: { path: `${name}/export/${name}.eps`, bytes: 16, hash: "sha256:e" } };
    const json = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
    exp.children.set(`${name}.eps`, new FakeFile(`${name}.eps`, 16, 1000, "%!PS-Adobe-3.0\n"));
  }
  return root;
}

let host: HTMLDivElement;
let ui: Root;
let sent: string[] = [];
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const click = async (id: string) => { await waitUntil(() => q(id) !== null, id); await act(async () => { q(id)!.click(); }); await settle(0); };
async function type(id: string, value: string): Promise<void> {
  const el = q(id) as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => { el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
}

beforeEach(async () => {
  stored.clear(); localStorage.clear(); clearKnownRoots(); resetAppStore();
  resetStockPresets(); resetStockFactories(); resetStockHistory(); resetStockUploadBatches(); resetRowBadges();
  saveStockPresetState(EPS_ONLY); // the packages below have no JPG
  await idbClear("scanSnapshots");
  await resetFtpCredentialsForTests();
  await saveFtpCredentials("shutterstock", { username: "u", password: "test-only" });
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    if (at === "/ftps/upload") sent.push((JSON.parse(atob((init?.headers as Record<string, string>)["x-ftps-config"])) as { fileName: string }).fileName);
    return new Response(JSON.stringify({ ok: true, bytes: 1, ftps: { ready: true }, sftp: { ready: true }, saved: 1, documents: {}, path: "C:\\db.sqlite" }), { status: 200 });
  }));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("cancelled"); };
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; vi.unstubAllGlobals(); });

it("saves a factory from the bar, uploads its lines by one press, and the next press takes other icons", async () => {
  const line = Array.from({ length: 5 }, (_n, k) => `line${k}`), wiggle = Array.from({ length: 3 }, (_n, k) => `wig${k}~colored_wiggle`);
  stored.set("__stock_upload__", { source: workspace([...line, ...wiggle]) });
  await act(async () => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
  await waitUntil(() => (q("stock-count-items")?.textContent ?? "").startsWith("8"), "the scan");
  await click("stock-factory-open");
  await click("stock-factory-new");
  await type("stock-factory-name", "Morning");
  await pickOnly(document, "factory-line-0-style", "base");
  await type("factory-line-0-count", "2");
  await click("stock-factory-add-line");
  await pickOnly(document, "factory-line-1-style", "colored_wiggle");
  await type("factory-line-1-count", "1");
  await click("stock-factory-save");
  const run = () => (document.querySelector('[data-testid^="stock-factory-run-"]') as HTMLElement).dataset.testid ?? "";

  await click(run());
  await waitUntil(() => /Factory “Morning”: 3 icons uploaded to Shutterstock/.test(q("stock-upload-progress-file")?.textContent ?? ""), "the end of the run");
  expect(q("stock-factory-dialog")).toBeNull(); // the window made room for the progress bar
  expect(sent.map((n) => n.replace(/\d.*$/, ""))).toEqual(["line", "line", "wig"]);
  expect(Object.values(getRowBadgeState().assigned)).toEqual([["shutterstock"], ["shutterstock"], ["shutterstock"]]);
  expect(getAppState().stockUpload.checked).toEqual([]);

  const first = [...sent];
  await click("stock-factory-open");
  expect(document.body.textContent).toMatch(/2 of 3 ready/); // five line icons, two are on the stock now
  await click(run());
  await waitUntil(() => sent.length === 6, "the second run");
  expect(new Set(sent).size).toBe(6);
  expect(sent.slice(3).some((n) => first.includes(n))).toBe(false);
  await waitUntil(() => q("stock-upload-progress-dismiss") !== null, "the end of the second run");
});
