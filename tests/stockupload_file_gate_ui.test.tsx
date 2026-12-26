// @vitest-environment happy-dom
// stockupload_file_gate_ui.test.tsx — a package that misses a file for a stock, through the real Upload tab (2026-12-25,
// user: "if something is missing, give an error for this row … uploaded only the full ones"): its row says so, the
// confirmation names it, and only the complete ones are sent. The helper is a stubbed fetch: nothing is uploaded.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { idbClear } from "../src/batch/store";
import { clearKnownRoots } from "../src/lib/knownroots";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { metadataBlock, newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { metadataFingerprint } from "../src/lib/upload/meta";
import type { RasterTarget } from "../src/lib/upload/raster";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import { putStockFactory, resetStockFactories } from "../src/stockupload/factorystore";
import { batchesForStock, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { resetStockHistory } from "../src/stockupload/historystore";
import { resetFtpCredentialsForTests, saveFtpCredentials } from "../src/stockupload/keystore";
import { resetStockPresets, saveStockPresetState } from "../src/stockupload/presetstore";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, EPS_ONLY } from "./helpers/factoryitems";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { minimalJpeg } from "./helpers/minijpeg";
import { settle, waitUntil } from "./helpers/quiet";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { resetLostSheets } from "../src/svgBuilder/lostsheets";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// the canvas is the one thing this page has not: a JPG of the asked size stands in for the drawn one
vi.mock("../src/lib/upload/raster", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/upload/raster")>();
  return { ...real, rasterizeJpeg: (svg: string, target: RasterTarget) => real.rasterizeJpeg(svg, target, { render: async () => ({}) as HTMLCanvasElement, encode: async () => minimalJpeg(target.width, target.height) }) };
});

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null) };
});

const META = { title: "Star icon", description: "A five-point star outline.", tags: ["star", "shape", "outline", "icon", "vector"] };

/** `dir/id/export/id.*`, renamed for upload and with accepted metadata. */
function addPackage(root: FakeDir, id: string, { jpg, sheet = false, svg = false }: { jpg: boolean; sheet?: boolean; svg?: boolean }): void {
  const under = sheet ? ((root.children.get("_artboard_sheets") as FakeDir | undefined) ?? new FakeDir("_artboard_sheets")) : root;
  if (sheet) root.children.set("_artboard_sheets", under);
  const dir = sheet ? `_artboard_sheets/${id}` : id, pack = new FakeDir(id), exp = new FakeDir("export");
  under.children.set(id, pack);
  pack.children.set("export", exp);
  const rec = newExportRecord({
    pair: { id, base: id, suffix: "", dir }, source: { svgPath: `${dir}/${id}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
    epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
  });
  Object.assign(rec, { workName: `${id}_work`, stage: "committed", status: "processed" });
  rec.metadata = metadataBlock(META, { prompt: "", provider: "local", model: "manual", requestId: null, usage: { input: null, output: null, total: null },
    fingerprint: metadataFingerprint(META), validation: { ok: true, errors: [], warnings: [] } });
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  const out = (ext: string) => ({ path: `${dir}/export/${id}.${ext}`, bytes: 16, hash: `sha256:${ext}` });
  rec.outputs = { svg: svg ? out("svg") : null, jpg: jpg ? out("jpg") : null, eps: out("eps") };
  const json = serializeExportRecord(rec);
  exp.children.set("export.json", new FakeFile("export.json", json.length, 1000, json));
  if (svg) exp.children.set(`${id}.svg`, new FakeFile(`${id}.svg`, 16, 1000, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 1000"/>'));
  for (const ext of jpg ? ["jpg", "eps"] : ["eps"]) exp.children.set(`${id}.${ext}`, new FakeFile(`${id}.${ext}`, 16, 1000, "%!PS-Adobe-3.0\n "));
}

let host: HTMLDivElement;
let ui: Root;
let sent: string[] = [];
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const click = async (id: string) => { await waitUntil(() => q(id) !== null, id); await act(async () => { q(id)!.click(); }); await settle(0); };

beforeEach(async () => {
  stored.clear(); localStorage.clear(); clearKnownRoots(); resetAppStore();
  resetStockPresets(); resetStockFactories(); resetStockHistory(); resetStockUploadBatches(); resetRowBadges(); resetLostSheets();
  await idbClear("scanSnapshots");
  await resetFtpCredentialsForTests();
  await saveFtpCredentials("123rf", { username: "u", password: "test-only" });
  const both = { raster: true, svg: false, eps: true, zip: false };
  saveStockPresetState({ ...EPS_ONLY, checkedTargets: ["123rf"], targetOptions: { ...DEFAULT_STOCK_STATE.targetOptions, "123rf": { formats: both, combineTitleDescription: false }, "getty-images-web": { formats: both, combineTitleDescription: false } } });
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (new URL(url).pathname === "/ftps/upload") sent.push((JSON.parse(atob((init?.headers as Record<string, string>)["x-ftps-config"])) as { fileName: string }).fileName);
    return new Response(JSON.stringify({ ok: true, bytes: 1, ftps: { ready: true }, sftp: { ready: true }, saved: 1, documents: {}, path: "C:\\db.sqlite" }), { status: 200 });
  }));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("cancelled"); };
  const root = new FakeDir("stock_ws");
  addPackage(root, "star", { jpg: true });
  addPackage(root, "moon", { jpg: false });
  addPackage(root, "board", { jpg: false, sheet: true });
  stored.set("__stock_upload__", { source: root });
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; vi.unstubAllGlobals(); });

async function open(): Promise<void> {
  await act(async () => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
  await waitUntil(() => q("stock-row-board") !== null, "the scan");
}

it("says on the row which file is missing for which stock, and where it comes from", async () => {
  await open();
  expect(q("stock-incomplete-star")).toBeNull();
  expect(q("stock-incomplete-moon")?.textContent).toBe("✗ No JPG — it will not be uploaded to 123RF");
  expect(q("stock-incomplete-moon")?.title).toMatch(/Export SVG switched on — the JPG is made from the SVG/);

  // a stock with an upload factory counts as well, ticked or not; one that wants the EPS alone has nothing to say
  await act(async () => {
    for (const stockId of ["getty-images-web", "adobe-stock"]) putStockFactory({ id: stockId, stockId, name: "F", updatedAt: "", lines: [{ id: "l", count: 1, filter: { ...ALL_STOCK_FILTER } }] });
  });
  expect(q("stock-incomplete-moon")?.textContent).toMatch(/No JPG — it will not be uploaded to Getty Images.*, 123RF$|No JPG — it will not be uploaded to 123RF, Getty Images/);
  // a row that is on the stock already says nothing about it
  await act(async () => { setRowBadgeState(badgesOn({ moon: ["123rf", "getty-images-web"] })); });
  expect(q("stock-incomplete-moon")).toBeNull();
  expect(q("stock-incomplete-board")).not.toBeNull();
});

// 2026-12-26, user: "if icon deleted but was in artboard this artboard … not allowed to … upload on stock until it fixed"
it("a sheet that shows a deleted icon goes to no stock until its files are made again", async () => {
  const template = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "t", "tpl");
  const board: FinalArtboard = { ...newArtboard(template, [], { now: "t", id: "board", placedIds: ["apple", "bread"] }), lost: { apple: { label: "Apple", at: "2026-10-27T11:00:00.000Z" } } };
  saveArtboards([board]);
  await open();
  expect(q("stock-deleted-icon-board")?.textContent).toBe("✗ Shows a deleted icon: “Apple” — it will not be uploaded");
  expect(q("stock-deleted-icon-star")).toBeNull();
  await click("stock-check-board");
  await click("stock-upload-start");
  expect(q("stock-upload-confirm-dialog")).toBeNull();
  expect(host.textContent).toContain("The selected rows show a deleted icon, or one that was declined: nothing is sent.");

  await act(async () => { saveArtboards([{ ...board, placedIds: ["cake", "bread"] }]); }); // another icon is there: the files are still the old ones
  expect(q("stock-deleted-icon-board")).not.toBeNull();
  await click("stock-check-star");
  await click("stock-upload-start");
  await waitUntil(() => q("stock-upload-confirm-dialog") !== null, "the confirmation");
  expect(q("stock-upload-skipped-deleted")?.textContent).toMatch(/1 selected row\(s\) show a deleted or declined icon and will not be uploaded: board$/);
  await click("stock-upload-confirm-go");
  await waitUntil(() => q("stock-upload-progress-dismiss") !== null, "the end of the run");
  expect(sent).toEqual(["star.jpg", "star.eps"]);

  await act(async () => { saveArtboards([{ ...board, lost: undefined }]); }); // approved again
  expect(q("stock-deleted-icon-board")).toBeNull();
});

it("sends the complete one only, and names the others before it starts", async () => {
  await open();
  for (const id of ["moon", "board"]) await click(`stock-check-${id}`);
  await click("stock-upload-start"); // nothing complete is picked: no window, a reason
  expect(q("stock-upload-confirm-dialog")).toBeNull();
  expect(host.textContent).toContain("123RF would miss the JPG of 2 rows");

  await click("stock-check-star");
  await click("stock-upload-start");
  await waitUntil(() => q("stock-upload-confirm-dialog") !== null, "the confirmation");
  expect(q("stock-upload-skipped-incomplete")?.textContent).toMatch(/2 selected row\(s\) will not be uploaded to 123RF, JPG missing: (moon, board|board, moon)$/);
  await click("stock-upload-confirm-go");
  await waitUntil(() => q("stock-upload-progress-dismiss") !== null, "the end of the run");
  expect(sent).toEqual(["star.jpg", "star.eps"]);
  expect(getRowBadgeState().assigned).toEqual({ star: ["123rf"] });
});

it("the factory counts them as not ready and names the file", async () => {
  putStockFactory({ id: "f", stockId: "123rf", name: "Daily", updatedAt: "", lines: [{ id: "l", count: 3, filter: { ...ALL_STOCK_FILTER } }] });
  await open();
  await click("stock-factory-open");
  await waitUntil(() => q("stock-factory-f") !== null, "the factory");
  expect(q("stock-factory-f")?.textContent).toMatch(/only 1 of the 3 are ready · 2 without JPG/);
  await click("stock-factory-run-f");
  await waitUntil(() => q("stock-upload-progress-dismiss") !== null, "the end of the run");
  expect(sent).toEqual(["star.jpg", "star.eps"]);
});

it("an artboard with an SVG and no JPG has no error: the JPG is made for the upload, said before it starts, and not kept", async () => {
  const root = (stored.get("__stock_upload__") as { source: FakeDir }).source;
  addPackage(root, "garden", { jpg: false, sheet: true, svg: true });
  await open();
  await waitUntil(() => q("stock-row-garden") !== null, "the artboard");
  expect(q("stock-incomplete-garden")).toBeNull();
  await click("stock-check-garden");
  await click("stock-upload-start");
  await waitUntil(() => q("stock-upload-confirm-dialog") !== null, "the confirmation");
  expect(q("stock-upload-drawn-jpg")?.textContent).toBe("1 JPG is made from the SVG for this upload, with the metadata in, and not kept.");
  expect(q("stock-upload-skipped-incomplete")).toBeNull();
  await click("stock-upload-confirm-go");
  await waitUntil(() => q("stock-upload-progress-dismiss") !== null, "the end of the run");
  expect(sent).toEqual(["garden.jpg", "garden.eps"]);
  expect(getRowBadgeState().assigned).toEqual({ garden: ["123rf"] });
  // Upload history shows its picture from the SVG it was made from
  expect(batchesForStock("123rf")[0].files[0]).toMatchObject({ fileName: "garden.jpg", relPath: "_artboard_sheets/garden/export/garden.svg" });
  const pack = (root.children.get("_artboard_sheets") as FakeDir).children.get("garden") as FakeDir;
  expect([...(pack.children.get("export") as FakeDir).children.keys()].sort()).toEqual(["export.json", "garden.eps", "garden.svg"]);
});
