// @vitest-environment happy-dom
// stockupload_database_mode.test.tsx — the Upload tab and the library database
// (2026-12-18, stages 3–4 of docs/current/sor/library-db.md):
//  - on Folders, "🗄 Import packages to database" copies each listed package's
//    record, SVG and EPS — and no JPG;
//  - on Database, the tab lists the database's packages with no folder opened,
//    and a package's JPG is rendered from its stored SVG with the size, quality
//    and accepted metadata its record names — nothing is stored for it.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idbClear } from "../src/batch/store";
import { clearKnownRoots } from "../src/lib/knownroots";
import { newExportRecord, serializeExportRecord, type ExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { renderPackageJpeg } from "../src/library/packagejpeg";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const EPS = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n";

function recordOf(id: string, dir: string, stem: string): ExportRecord {
  const rec = newExportRecord({
    pair: { id, base: stem, suffix: "", dir },
    source: { svgPath: `${dir}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
    epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
  });
  rec.stage = "committed";
  rec.status = "processed";
  rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
  rec.jpeg = { width: 400, height: 300, megapixels: 0.12, quality: 0.9, profile: "baseline" };
  rec.outputs = {
    svg: { path: `${dir}/export/${stem}.svg`, bytes: SVG.length, hash: "sha256:s" },
    jpg: { path: `${dir}/export/${stem}.jpg`, bytes: 4000, hash: "sha256:j" },
    eps: { path: `${dir}/export/${stem}.eps`, bytes: EPS.length, hash: "sha256:e" },
  };
  return rec;
}

/** A real folder with two committed packages (their JPGs on disk, as an export leaves them). */
function workspace(): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const k of [0, 1]) {
    const dir = `pack_${k}`, stem = `icon_${k}`, pack = new FakeDir(dir), exp = new FakeDir("export");
    root.children.set(dir, pack);
    pack.children.set("export", exp);
    const text = serializeExportRecord(recordOf(`item-${k}`, dir, stem));
    exp.children.set("export.json", new FakeFile("export.json", text.length, 2000, text));
    exp.children.set(`${stem}.svg`, new FakeFile(`${stem}.svg`, SVG.length, 2000, SVG));
    exp.children.set(`${stem}.eps`, new FakeFile(`${stem}.eps`, EPS.length, 2000, EPS));
    exp.children.set(`${stem}.jpg`, new FakeFile(`${stem}.jpg`, 4000, 2000, "jpeg-bytes"));
  }
  return root;
}

type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
let dbPackages: unknown[] = [];
function helper(): void {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    if (!at.startsWith("/library/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: at, body });
    const answers: Record<string, unknown> = {
      "/library/status": { ok: true, available: true, path: "C:\\Users\\me\\IconSplitter\\library.sqlite", schema: 4, counts: { icons: 0, templates: 0, artboards: 0, usage: 0, packages: dbPackages.length } },
      "/library/packages/list": { ok: true, packages: dbPackages },
      "/library/packages/files": { ok: true, files: { svg: SVG, epsBase64: btoa(EPS) } },
      "/library/packages/put": { ok: true, saved: Array.isArray(body.items) ? body.items.length : 0 },
    };
    return new Response(JSON.stringify(answers[at] ?? { reason: "not found" }), { status: answers[at] === undefined ? 404 : 200 });
  }));
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

beforeEach(async () => {
  stored.clear();
  clearKnownRoots();
  resetAppStore();
  localStorage.clear();
  await idbClear("scanSnapshots");
  dbPackages = [];
  helper();
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("cancelled"); };
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; vi.unstubAllGlobals(); });

describe("Upload tab — import to the database (on Folders)", () => {
  it("sends each package's record, SVG and EPS, never its JPG, and says what was saved", async () => {
    stored.set("__stock_upload__", { source: workspace() });
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-row-item-1") !== null, "the folder's packages are listed");
    await click("stock-import-library");
    await waitUntil(() => /2 packages saved/.test(text("stock-import-library-note")), "the result is said");
    const sent = calls.filter((c) => c.path === "/library/packages/put").flatMap((c) => c.body.items as Array<Record<string, unknown>>);
    expect(sent.map((p) => [p.id, p.kind, p.exportDir, p.stem])).toEqual([["item-0", "icon", "pack_0/export", "icon_0"], ["item-1", "icon", "pack_1/export", "icon_1"]]);
    expect(sent.every((p) => p.svg === SVG && atob(p.epsBase64 as string) === EPS)).toBe(true);
    expect((sent[0].record as { pair: { id: string } }).pair.id).toBe("item-0");
    expect(JSON.stringify(sent)).not.toContain("jpeg-bytes");
    expect(sent.every((p) => !Object.keys(p).some((k) => /jpe?g|png|image/i.test(k)))).toBe(true);
  });
});

// 2026-12-23: the files to submit wait on Shutterstock's page, not in a folder.
describe("Upload tab — no folder open", () => {
  it("offers 123RF submit as well, and its window can start", async () => {
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-pick-root") !== null, "no folder is open");
    await click("stock-rf123-open");
    expect(text("stock-rf123-dialog")).toMatch(/Upload via FTP/);
    expect((q("stock-rf123-start") as HTMLButtonElement).disabled).toBe(false);
  });

  it("offers Shutterstock submit all the same, and its window can start", async () => {
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-pick-root") !== null, "no folder is open");
    await click("stock-shutter-open");
    expect(text("stock-shutter-dialog")).toMatch(/No folder has to be open/);
    expect(q("stock-shutter-why")).toBeNull();
    expect((q("stock-shutter-start") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Upload tab — on Database", () => {
  it("lists the database's packages with no folder opened; the import button is not offered there", async () => {
    dbPackages = [0, 1].map((k) => ({ id: `item-${k}`, kind: "icon", exportDir: `pack_${k}/export`, stem: `icon_${k}`, record: recordOf(`item-${k}`, `pack_${k}`, `icon_${k}`),
      svgBytes: SVG.length, epsBytes: EPS.length, sheet: null, updatedAt: "2026-12-18T10:00:00.000Z" }));
    setLibraryMode("database");
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-row-item-0") !== null && q("stock-row-item-1") !== null, "the database's packages are listed");
    expect(text("stock-count-items")).toContain("2");
    expect(q("stock-import-library")).toBeNull();
    expect(text("stock-list-from")).toBe("from the library database"); // 2026-12-28: no export folder and no JSON file is named there
    expect(text("stock-row-item-0")).not.toMatch(/export folder|export\.json/);
    expect(calls.filter((c) => c.path === "/library/packages/put")).toEqual([]); // showing the list writes nothing
  });

  it("“Problems first” puts the package without accepted texts above the good one (2026-12-29)", async () => {
    const good = recordOf("item-0", "pack_0", "icon_0"), metadata = { title: "A cup", description: "A cup of tea", tags: ["cup", "tea"], state: "accepted" } as ExportRecord["metadata"];
    dbPackages = [{ ...good, metadata }, recordOf("item-1", "pack_1", "icon_1")].map((record, k) => ({ id: `item-${k}`, kind: "icon", exportDir: `pack_${k}/export`, stem: `Nice_${k}`, record,
      svgBytes: SVG.length, epsBytes: EPS.length, sheet: null, updatedAt: "2026-12-18T10:00:00.000Z" }));
    setLibraryMode("database");
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    const rows = () => [...document.querySelectorAll('[data-testid^="stock-row-item-"]')].map((r) => r.getAttribute("data-testid")!.slice(-1)).join("");
    await waitUntil(() => rows() === "01", "as the folders have them");
    const pick = async (value: string) => { await act(async () => { const s = q("stock-sort") as HTMLSelectElement; s.value = value; s.dispatchEvent(new Event("change", { bubbles: true })); }); };
    await pick("problems");
    await waitUntil(() => rows() === "10", "the one with a problem is on top");
    await pick("path");
    await waitUntil(() => rows() === "01", "back in the usual order");
  });

  // 2026-12-25: every approval or decline in Generate SVG listed all packages again — 27 MB, in a tab nobody looked at
  it("an approved or declined icon lists nothing again; another database or a revert does — in a hidden tab once it is shown", async () => {
    const listed = () => calls.filter((c) => c.path === "/library/packages/list").length;
    const show = async (active: boolean) => { await act(async () => { ui.render(<HistoryProvider><StockUploadPanel active={active} /></HistoryProvider>); }); await settle(100); };
    setLibraryMode("database");
    await show(true);
    await waitUntil(() => q("stock-database-row") !== null, "the database is listed");
    expect(listed()).toBe(1);
    await act(async () => { announceLibraryChanged({ saved: ["item-0"], removed: ["item-1"] }); });
    await settle(100);
    expect(listed()).toBe(1);
    await act(async () => { announceLibraryChanged(); });
    await waitUntil(() => listed() === 2, "a revert is listed at once in the shown tab");
    await show(false);
    await act(async () => { announceLibraryChanged(); announceLibraryChanged(); });
    await settle(100);
    expect(listed()).toBe(2);
    await show(true);
    await waitUntil(() => listed() === 3, "listed once when it is looked at");
  });

  it("says why when the database does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    setLibraryMode("database");
    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => /Database not available/.test(text("stock-toast")), "the reason is said");
  });
});

// 2026-12-28, user: "in DB mode it does not use any folder any more. It uses folders only in folders mode".
describe("Upload tab — folders only on 📁 Folders", () => {
  const start = () => { act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); }); };

  it("the database is named by its file, an empty one says how to go on, and no folder can be opened or added", async () => {
    stored.set("__stock_upload__", { source: workspace() });
    setLibraryMode("database");
    start();
    await waitUntil(() => text("stock-database-row").includes("library.sqlite"), "the database's file is named");
    await settle(300);
    expect(text("stock-database-row")).toMatch(/empty.*📁 Folders/i);
    for (const id of ["stock-folder-path", "stock-open-folder", "stock-open-folder-add", "stock-pick-root-btn", "stock-import-library", "stock-row-item-1"]) expect([id, q(id)]).toEqual([id, null]);
  });

  it("the switch turned to 📁 Folders lists the remembered folder; a database that answers late does not replace it", async () => {
    stored.set("__stock_upload__", { source: workspace() });
    setLibraryMode("database");
    let answer: () => void = () => undefined;
    const late = new Promise<void>((r) => { answer = r; });
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { if (String(url).endsWith("/packages/list")) await late; return quick(url, init); }));
    start();
    await settle(50);
    await act(async () => { setLibraryMode("folder"); });
    await waitUntil(() => q("stock-row-item-1") !== null, "the folder's packages are listed");
    await act(async () => { answer(); });
    await settle(300);
    expect(q("stock-row-item-1")).not.toBeNull();
    expect(text("stock-folder-path")).toContain("stock_ws");
    expect(q("stock-import-library")).not.toBeNull(); // …and can be copied into the database from here
    await act(async () => { setLibraryMode("database"); });
    expect(q("stock-row-item-1")).toBeNull(); // the folder's rows go at once
  });
});

describe("a package's JPG from its stored SVG", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

  it("is drawn at the record's own size, quality and background", async () => {
    const render = vi.fn(async () => fakeCanvas);
    const encode = vi.fn(async () => jpeg);
    const rec = recordOf("item-0", "pack_0", "icon_0");
    await renderPackageJpeg(SVG, rec, { render, encode });
    expect(render).toHaveBeenCalledTimes(1);
    expect((render.mock.calls[0] as unknown as [string, { width: number; height: number; quality: number; background: string }])[1]).toMatchObject({ width: 400, height: 300, quality: 0.9 });
    expect((render.mock.calls[0] as unknown as [string])[0]).toContain("<svg");
  });

  it("is not drawn when the record names no size or there is no SVG", async () => {
    const render = vi.fn(async () => fakeCanvas);
    expect(await renderPackageJpeg(SVG, { metadata: {} }, { render, encode: async () => jpeg })).toBeNull();
    expect(await renderPackageJpeg("", recordOf("a", "d", "s"), { render, encode: async () => jpeg })).toBeNull();
    expect(render).not.toHaveBeenCalled();
  });
});
